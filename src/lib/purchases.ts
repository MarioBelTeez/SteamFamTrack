import type { BatchMember } from "./batch-spin";
import type { LiveSpinState } from "./live-spin";

export type PurchaseStatus = "owed" | "bought";
/** "private": the buyer's Steam library can't be read, so only the owner can tick it off. */
export type PurchaseCheck = "pending" | "ok" | "private";

/** One game someone got in a spin and has to buy. */
export interface Purchase {
  id: string;
  spinId: string;
  appid: number;
  name: string;
  headerImage: string;
  buyerSteamId64: string | null;
  buyerName: string;
  priceCents: number;
  currency: string;
  status: PurchaseStatus;
  /** The owner set the status, so Steam no longer changes it. */
  statusLocked: boolean;
  editedByOwner: boolean;
  /** Who already had it when the receipt was saved; null when unknown. */
  ownedBefore: string[] | null;
  check: PurchaseCheck;
  checkedAt: string | null;
  boughtAt: string | null;
  createdAt: string;
}

export interface PurchaseDraft {
  slot: number;
  appid: number;
  name: string;
  headerImage: string;
  buyerSteamId64: string | null;
  buyerName: string;
  priceCents: number;
  currency: string;
}

export interface PurchaseBuyer {
  steamId64: string | null;
  name: string;
}

export interface PurchasePatch {
  status?: PurchaseStatus;
  priceCents?: number;
  buyerSteamId64?: string;
}

/** Steam isn't asked about the same library more often than this. */
export const PURCHASE_CHECK_EVERY_MS = 5 * 60 * 1000;
const MAX_PRICE_CENTS = 100_000_000;

/** What a finished spin leaves people to buy. Free games are skipped: nobody owes those. */
export function draftsFromSpin(
  spin: Pick<LiveSpinState, "assignments" | "members" | "headerImages">,
  steamIdByMemberId: ReadonlyMap<string, string | null>,
  /** For spins that didn't keep their own currency. */
  fallbackCurrency: string
): PurchaseDraft[] {
  const names = new Map(spin.members.map((m) => [m.memberId, m.name]));
  return spin.assignments.flatMap((a, slot) => {
    if (!a.memberId || a.priceCents <= 0) return [];
    return [
      {
        slot,
        appid: a.appid,
        name: a.name,
        headerImage: spin.headerImages[String(a.appid)] ?? "",
        buyerSteamId64: steamIdByMemberId.get(a.memberId) ?? null,
        buyerName: names.get(a.memberId) ?? "Someone",
        priceCents: a.priceCents,
        currency: a.currency ?? fallbackCurrency,
      },
    ];
  });
}

/** Whether Steam should be asked about this game again. */
export function needsCheck(p: Purchase, now: number): boolean {
  if (p.status !== "owed" || p.statusLocked || !p.buyerSteamId64) return false;
  return !p.checkedAt || now - Date.parse(p.checkedAt) >= PURCHASE_CHECK_EVERY_MS;
}

/** The result of looking in the buyer's library; null means it couldn't be read. */
export function checkResult(
  p: Pick<Purchase, "appid">,
  ownedAppids: ReadonlySet<number> | null
): { status: PurchaseStatus; check: PurchaseCheck } {
  if (!ownedAppids) return { status: "owed", check: "private" };
  return { status: ownedAppids.has(p.appid) ? "bought" : "owed", check: "ok" };
}

/** Reads an owner's correction. Null when nothing in it is usable. */
export function parsePurchasePatch(raw: unknown): PurchasePatch | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const body = raw as Record<string, unknown>;
  const patch: PurchasePatch = {};
  if (body.status !== undefined) {
    if (body.status !== "owed" && body.status !== "bought") return null;
    patch.status = body.status;
  }
  if (body.priceCents !== undefined) {
    const cents = body.priceCents;
    if (
      typeof cents !== "number" ||
      !Number.isInteger(cents) ||
      cents < 0 ||
      cents > MAX_PRICE_CENTS
    ) {
      return null;
    }
    patch.priceCents = cents;
  }
  if (body.buyerSteamId64 !== undefined) {
    if (typeof body.buyerSteamId64 !== "string" || !/^\d{17}$/.test(body.buyerSteamId64)) return null;
    patch.buyerSteamId64 = body.buyerSteamId64;
  }
  return Object.keys(patch).length > 0 ? patch : null;
}

/** "12.49" or "12,49" to 1249; null when it isn't a price. */
export function parsePriceInput(text: string): number | null {
  const clean = text.trim().replace(",", ".");
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(clean)) return null;
  return Math.round(Number(clean) * 100);
}

/** Unbought cents per buyer in one currency. */
export function owedByBuyer(purchases: readonly Purchase[], currency: string): Map<string, number> {
  const owed = new Map<string, number>();
  for (const p of purchases) {
    if (p.status !== "owed" || p.currency !== currency || !p.buyerSteamId64) continue;
    owed.set(p.buyerSteamId64, (owed.get(p.buyerSteamId64) ?? 0) + p.priceCents);
  }
  return owed;
}

/**
 * Games still to buy count as already paid for: they raise a person's share and come off
 * their budget, so nobody is picked again as if they had nothing coming.
 */
export function countOwed<M extends BatchMember>(
  member: M,
  owedCents: number,
  fairness: boolean
): M {
  if (owedCents <= 0) return member;
  return {
    ...member,
    baseDelta: fairness ? member.baseDelta + owedCents / 100 : member.baseDelta,
    budgetCents: Math.max(0, (member.budgetCents ?? 0) - owedCents),
  };
}

export interface PurchaseGroup {
  key: string;
  name: string;
  steamId64: string | null;
  owed: Purchase[];
  bought: Purchase[];
  /** Unbought cents, one entry per currency. */
  totals: Array<{ currency: string; cents: number }>;
}

/** One group per person: whoever still owes the most first. */
export function groupPurchases(purchases: readonly Purchase[]): PurchaseGroup[] {
  const groups = new Map<string, PurchaseGroup>();
  for (const p of purchases) {
    const key = p.buyerSteamId64 ?? `name:${p.buyerName}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        name: p.buyerName,
        steamId64: p.buyerSteamId64,
        owed: [],
        bought: [],
        totals: [],
      };
      groups.set(key, group);
    }
    group[p.status].push(p);
    if (p.status === "owed") {
      const total = group.totals.find((t) => t.currency === p.currency);
      if (total) total.cents += p.priceCents;
      else group.totals.push({ currency: p.currency, cents: p.priceCents });
    }
  }
  const sum = (g: PurchaseGroup) => g.totals.reduce((cents, t) => cents + t.cents, 0);
  return [...groups.values()].sort(
    (a, b) =>
      Number(b.owed.length > 0) - Number(a.owed.length > 0) ||
      sum(b) - sum(a) ||
      a.name.localeCompare(b.name)
  );
}

/** Someone else in the family who got the game after the receipt was saved. */
export function boughtByAnother(
  p: Purchase,
  libraries: ReadonlyArray<{ steamId64: string; name: string; appids: ReadonlySet<number> }>
): string | null {
  if (p.status !== "owed" || !p.ownedBefore) return null;
  const before = new Set(p.ownedBefore);
  const other = libraries.find(
    (l) => l.steamId64 !== p.buyerSteamId64 && !before.has(l.steamId64) && l.appids.has(p.appid)
  );
  return other?.name ?? null;
}
