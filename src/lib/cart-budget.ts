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

/** Budgets go up and down in steps of 5 of the region's currency (500 minor units). */
export const BUDGET_STEP_CENTS = 500;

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

/**
 * Rounds a budget to the nearest multiple of 5 (half rounds up: 22.50 -> 25), clamped to
 * 0..MAX_MEMBER_BUDGET_CENTS. Non-numbers become 0.
 */
export function roundBudgetToStep(cents: number): number {
  if (!Number.isFinite(cents) || cents <= 0) return 0;
  const rounded = Math.round(cents / BUDGET_STEP_CENTS) * BUDGET_STEP_CENTS;
  return Math.min(MAX_MEMBER_BUDGET_CENTS, Math.max(0, rounded));
}

/**
 * One arrow press: up goes to the next multiple of 5 above, down to the next one below,
 * so an older off-step value (e.g. 23) snaps onto the grid (28 is never produced).
 */
export function stepBudgetCents(currentCents: number, direction: 1 | -1): number {
  const current = Number.isFinite(currentCents) ? Math.max(0, Math.trunc(currentCents)) : 0;
  const next =
    direction > 0
      ? (Math.floor(current / BUDGET_STEP_CENTS) + 1) * BUDGET_STEP_CENTS
      : (Math.ceil(current / BUDGET_STEP_CENTS) - 1) * BUDGET_STEP_CENTS;
  return Math.min(MAX_MEMBER_BUDGET_CENTS, Math.max(0, next));
}

/**
 * Keeps only valid non-negative integer budgets within bounds. Older values that are not
 * multiples of 5 are still read as-is; only new writes are rounded.
 */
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
      budgetCents: roundBudgetToStep(body.budgetCents),
    };
  }
  return { budgetCents: roundBudgetToStep(body.budgetCents) };
}

/**
 * Reads the optional `pickedForSteamId64` from a cart PUT body. Missing / null / empty means
 * "the signed-in user". Anything else must be a 17-digit SteamID64.
 */
export function parsePickedForSteamId64(
  raw: unknown
): { ok: true; steamId64?: string } | { ok: false } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: true };
  const value = (raw as { pickedForSteamId64?: unknown }).pickedForSteamId64;
  if (value === undefined || value === null) return { ok: true };
  if (typeof value !== "string") return { ok: false };
  const trimmed = value.trim();
  if (!trimmed) return { ok: true };
  return /^\d{17}$/.test(trimmed) ? { ok: true, steamId64: trimmed } : { ok: false };
}

export interface CartPickMember {
  steamId64: string;
  name: string;
}

export type CartPickActor =
  | { ok: true; steamId64: string; name: string; pickedForOther: boolean }
  | { ok: false; status: 400; error: string };

/**
 * Decides whose wheel cap a new cart pick is charged to. Without `pickedForSteamId64` (or
 * when it is the requester) it is the signed-in user, as before. Otherwise the target must
 * be an active member of this family; the pick is then recorded as theirs, so their own 50%
 * cap applies and removing it later frees their allowance, not the requester's.
 * The caller must already have checked that the requester may edit this family's cart.
 */
export function resolveCartPickActor(opts: {
  requesterSteamId64: string;
  requesterName: string;
  pickedForSteamId64?: string;
  members: readonly CartPickMember[];
}): CartPickActor {
  const { requesterSteamId64, requesterName, pickedForSteamId64, members } = opts;
  if (!pickedForSteamId64 || pickedForSteamId64 === requesterSteamId64) {
    return {
      ok: true,
      steamId64: requesterSteamId64,
      name: requesterName,
      pickedForOther: false,
    };
  }
  const member = members.find((m) => m.steamId64 === pickedForSteamId64);
  if (!member) {
    return {
      ok: false,
      // 400, not 403: the client treats 401/403 as "this device cannot use the shared
      // cart" and falls back to a local cart, which must not happen for a bad pick.
      status: 400,
      error:
        "That player is not a member of this family, so you cannot pick games for them.",
    };
  }
  return {
    ok: true,
    steamId64: member.steamId64,
    name: member.name.trim() || "Member",
    pickedForOther: true,
  };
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
