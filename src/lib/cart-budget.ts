import type { FamilyCartItem } from "./family-cart";
import type { EnrichedStoreGame } from "./steam-check";

/**
 * Each member may only add games to the wheel up to 50% of their budget
 * contribution (e.g. $20 → $10, $50 → $25, $100 → $50) so picks stay
 * proportional and half the pot stays protected.
 */
export const WHEEL_PICK_CAP_RATIO = 0.5;

/** Upper bound for a single member's budget entry ($10,000 in cents). */
export const MAX_MEMBER_BUDGET_CENTS = 1_000_000;

export type CartBudgetsMap = Record<string, number>;

export interface BudgetMemberRef {
  memberId: string;
  steamId64?: string;
  name: string;
}

export interface MemberBudgetStatus {
  /** Key used in CartBudgetsMap: steamId64 when available, otherwise memberId. */
  key: string;
  memberId: string;
  steamId64?: string;
  name: string;
  budgetCents: number;
  capCents: number;
  usedCents: number;
  remainingCents: number;
  overCapCents: number;
  itemCount: number;
}

export interface CartBudgetSummary {
  /** True once at least one member has a positive budget contribution. */
  active: boolean;
  totalPotCents: number;
  totalCapCents: number;
  totalAddedCents: number;
  protectedPotCents: number;
  members: MemberBudgetStatus[];
}

export type BudgetCheckResult =
  | { allowed: true }
  | {
      allowed: false;
      reason: "no-budget" | "over-budget-cap";
      budgetCents: number;
      capCents: number;
      usedCents: number;
      remainingCents: number;
      gamePriceCents: number;
    };

/** Canonical key for a member in the budget map. */
export function budgetKeyForMember(member: {
  memberId: string;
  steamId64?: string;
}): string {
  const sid = member.steamId64?.trim();
  return sid ? sid : member.memberId;
}

/** 50% of a member's budget contribution, rounded down to whole minor units. */
export function memberPickCapCents(budgetCents: number): number {
  if (!Number.isFinite(budgetCents) || budgetCents <= 0) return 0;
  return Math.floor(Math.trunc(budgetCents) * WHEEL_PICK_CAP_RATIO);
}

/** Price charged against a member's wheel cap (0 for free games). */
export function itemPriceCents(game: Pick<EnrichedStoreGame, "isFree" | "finalPriceCents">): number {
  if (game.isFree) return 0;
  return Number.isFinite(game.finalPriceCents) && game.finalPriceCents > 0
    ? Math.trunc(game.finalPriceCents)
    : 0;
}

/** Keeps only valid non-negative integer budgets within bounds. */
export function parseCartBudgets(raw: unknown): CartBudgetsMap {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const result: CartBudgetsMap = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const cleanKey = key.trim();
    if (!cleanKey || cleanKey.length > 64) continue;
    if (
      typeof value !== "number" ||
      !Number.isInteger(value) ||
      value < 0 ||
      value > MAX_MEMBER_BUDGET_CENTS
    ) {
      continue;
    }
    if (value > 0) result[cleanKey] = value;
  }
  return result;
}

/** Parses a PATCH request body for setting one member's budget. */
export function parseBudgetPatch(
  raw: unknown
): { steamId64?: string; budgetCents: number } | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const body = raw as { steamId64?: unknown; budgetCents?: unknown };
  if (
    typeof body.budgetCents !== "number" ||
    !Number.isInteger(body.budgetCents) ||
    body.budgetCents < 0 ||
    body.budgetCents > MAX_MEMBER_BUDGET_CENTS
  ) {
    return null;
  }
  if (body.steamId64 !== undefined) {
    if (
      typeof body.steamId64 !== "string" ||
      !/^\d{17}$/.test(body.steamId64.trim())
    ) {
      return null;
    }
    return {
      steamId64: body.steamId64.trim(),
      budgetCents: body.budgetCents,
    };
  }
  return { budgetCents: body.budgetCents };
}

/** True when at least one member has contributed a positive budget. */
export function hasActiveBudgets(budgets: CartBudgetsMap): boolean {
  return Object.values(budgets).some((cents) => cents > 0);
}

/** Total cents of cart items added by the given actor key (steamId64 or memberId). */
export function memberUsedCents(
  items: readonly FamilyCartItem[],
  actorKey: string,
  fallbackName?: string
): { usedCents: number; itemCount: number } {
  let usedCents = 0;
  let itemCount = 0;
  const normalizedFallback = fallbackName?.trim().toLowerCase();
  for (const item of items) {
    const itemKey = item.addedBySteamId64?.trim();
    const matched = itemKey
      ? itemKey === actorKey
      : Boolean(
          normalizedFallback &&
            item.addedByName.trim().toLowerCase() === normalizedFallback
        );
    if (!matched) continue;
    usedCents += itemPriceCents(item.game);
    itemCount += 1;
  }
  return { usedCents, itemCount };
}

/**
 * Checks whether `actorKey` may add `game` to the wheel cart under the 50% cap.
 * When no member has set any budget yet, the cap is inactive and all adds pass.
 */
export function canAddGameUnderBudget(
  items: readonly FamilyCartItem[],
  budgets: CartBudgetsMap,
  actorKey: string,
  game: Pick<EnrichedStoreGame, "appid" | "isFree" | "finalPriceCents">,
  fallbackName?: string
): BudgetCheckResult {
  if (!hasActiveBudgets(budgets)) return { allowed: true };
  // Already in cart -> no additional cost.
  if (items.some((item) => item.game.appid === game.appid)) {
    return { allowed: true };
  }
  const priceCents = itemPriceCents(game);
  // Free games never consume budget.
  if (priceCents === 0) return { allowed: true };

  const budgetCents = budgets[actorKey] ?? 0;
  const capCents = memberPickCapCents(budgetCents);
  const { usedCents } = memberUsedCents(items, actorKey, fallbackName);
  const remainingCents = Math.max(0, capCents - usedCents);

  if (budgetCents <= 0) {
    return {
      allowed: false,
      reason: "no-budget",
      budgetCents: 0,
      capCents: 0,
      usedCents,
      remainingCents: 0,
      gamePriceCents: priceCents,
    };
  }

  if (usedCents + priceCents > capCents) {
    return {
      allowed: false,
      reason: "over-budget-cap",
      budgetCents,
      capCents,
      usedCents,
      remainingCents,
      gamePriceCents: priceCents,
    };
  }

  return { allowed: true };
}

/** Computes pot totals and per-member 50% cap progress. */
export function summarizeCartBudgets(
  items: readonly FamilyCartItem[],
  members: readonly BudgetMemberRef[],
  budgets: CartBudgetsMap
): CartBudgetSummary {
  const statuses: MemberBudgetStatus[] = members.map((member) => {
    const key = budgetKeyForMember(member);
    const budgetCents = budgets[key] ?? 0;
    const capCents = memberPickCapCents(budgetCents);
    const { usedCents, itemCount } = memberUsedCents(items, key, member.name);
    const remainingCents = Math.max(0, capCents - usedCents);
    const overCapCents = Math.max(0, usedCents - capCents);
    return {
      key,
      memberId: member.memberId,
      steamId64: member.steamId64,
      name: member.name,
      budgetCents,
      capCents,
      usedCents,
      remainingCents,
      overCapCents,
      itemCount,
    };
  });

  const totalPotCents = statuses.reduce((sum, m) => sum + m.budgetCents, 0);
  const totalCapCents = statuses.reduce((sum, m) => sum + m.capCents, 0);
  const totalAddedCents = items.reduce(
    (sum, item) => sum + itemPriceCents(item.game),
    0
  );
  const protectedPotCents = Math.max(0, totalPotCents - totalAddedCents);

  return {
    active: totalPotCents > 0,
    totalPotCents,
    totalCapCents,
    totalAddedCents,
    protectedPotCents,
    members: statuses,
  };
}
