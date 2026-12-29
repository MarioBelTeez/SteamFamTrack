/**
 * Batch "Spin all" for the Game Checker cart: assigns several games to family
 * members in one go, balancing by money. Each win charges the winner the
 * game's price, which lowers their odds for the games that follow.
 *
 * Pure and framework-free so it can be unit tested.
 */

export interface BatchGame {
  appid: number;
  name: string;
  /** Current (sale) price in the region's minor units. 0 for free games. */
  priceCents: number;
  /** Member IDs that already own the game. */
  ownerIds: string[];
  /** Who put this copy in the cart; the same game can be in there once per member. */
  addedBy?: string;
}

export interface BatchMember {
  memberId: string;
  name: string;
  /**
   * Starting offset in major currency units: positive means this member has
   * already contributed more than average (fairness mode), 0 for everyone in
   * equal mode.
   */
  baseDelta: number;
  /**
   * What this member put in, in minor units. Once anyone has a budget, budgets
   * decide the spin together with baseDelta, and nobody is charged past theirs.
   */
  budgetCents?: number;
}

export type BatchSkipReason = "everyone-owns" | "no-members" | "over-budget";

export interface BatchAssignment {
  appid: number;
  name: string;
  priceCents: number;
  /** Winner, or null when the game could not be assigned. */
  memberId: string | null;
  /** Odds (0..1) each eligible member had for this game, by member ID. */
  odds: Record<string, number>;
  skipReason?: BatchSkipReason;
  addedBy?: string;
  /** What priceCents is in. Missing on spins from before it was kept. */
  currency?: string;
}

export interface BatchPersonSummary {
  memberId: string;
  name: string;
  totalCents: number;
  games: Array<{ appid: number; name: string; priceCents: number }>;
}

/** Lowest relative weight anyone can fall to, so nobody is ever at 0%. */
const MIN_WEIGHT = 0.05;
/** Fallback price scale (major units) when every game in the batch is free. */
const DEFAULT_SCALE = 20;

/**
 * Odds for each member given their running deltas. Weight decays
 * exponentially with how far a member is above the lowest contributor, in
 * units of `scale` (the batch's average game price), so the result does not
 * depend on the currency.
 */
export function batchOdds(
  members: BatchMember[],
  deltas: Record<string, number>,
  scale: number
): Record<string, number> {
  if (members.length === 0) return {};
  const safeScale = scale > 0 ? scale : DEFAULT_SCALE;
  const minDelta = Math.min(...members.map((m) => deltas[m.memberId] ?? 0));
  const weights = members.map((m) =>
    Math.max(
      MIN_WEIGHT,
      Math.exp(-((deltas[m.memberId] ?? 0) - minDelta) / safeScale)
    )
  );
  const total = weights.reduce((sum, w) => sum + w, 0);
  const odds: Record<string, number> = {};
  members.forEach((m, i) => {
    odds[m.memberId] = weights[i] / total;
  });
  return odds;
}

/** How much of their pull whoever contributed most keeps in a budget spin. */
const TOP_CONTRIBUTOR_FACTOR = 0.25;

/**
 * How much each member's budget counts: 1 for whoever has contributed least, falling
 * evenly to TOP_CONTRIBUTOR_FACTOR for whoever has contributed most.
 */
export function contributionFactors(members: BatchMember[]): Record<string, number> {
  const deltas = members.map((m) => m.baseDelta);
  const lowest = Math.min(...deltas);
  const range = Math.max(...deltas) - lowest;
  const factors: Record<string, number> = {};
  for (const m of members) {
    factors[m.memberId] =
      range > 0 ? 1 - (1 - TOP_CONTRIBUTOR_FACTOR) * ((m.baseDelta - lowest) / range) : 1;
  }
  return factors;
}

/** Chance in proportion to the money each member has left, times their contribution factor. */
function budgetOdds(
  members: BatchMember[],
  left: Record<string, number>,
  factors: Record<string, number>
): Record<string, number> {
  const weights = members.map((m) => left[m.memberId] * factors[m.memberId]);
  const total = weights.reduce((sum, w) => sum + w, 0);
  const odds: Record<string, number> = {};
  // A free game can reach here with nobody holding money: then everyone is equal.
  members.forEach((m, i) => {
    odds[m.memberId] = total > 0 ? weights[i] / total : 1 / members.length;
  });
  return odds;
}

export function spinBatch(
  games: BatchGame[],
  members: BatchMember[],
  options: { excludeOwners: boolean; rng?: () => number }
): BatchAssignment[] {
  const rng = options.rng ?? Math.random;
  const deltas: Record<string, number> = {};
  for (const m of members) deltas[m.memberId] = m.baseDelta;

  const paid = games.filter((g) => g.priceCents > 0);
  const scale =
    paid.length > 0
      ? paid.reduce((sum, g) => sum + g.priceCents, 0) / paid.length / 100
      : DEFAULT_SCALE;

  // Most expensive first: the big purchases set the balance, cheap ones even it out.
  const ordered = games
    .map((g, i) => ({ g, i }))
    .sort((x, y) => y.g.priceCents - x.g.priceCents || x.i - y.i)
    .map(({ g }) => g);

  const budgeted = members.some((m) => (m.budgetCents ?? 0) > 0);
  const left: Record<string, number> = {};
  for (const m of members) left[m.memberId] = m.budgetCents ?? 0;
  const factors = contributionFactors(members);

  // Nobody can own a game twice, so each further copy goes to someone who hasn't won one.
  const winnersByAppid = new Map<number, Set<string>>();

  return ordered.map((g) => {
    const base = {
      appid: g.appid,
      name: g.name,
      priceCents: g.priceCents,
      ...(g.addedBy ? { addedBy: g.addedBy } : {}),
    };
    if (members.length === 0) {
      return { ...base, memberId: null, odds: {}, skipReason: "no-members" as const };
    }
    const owners = new Set(g.ownerIds);
    const winners = winnersByAppid.get(g.appid) ?? new Set<string>();
    winnersByAppid.set(g.appid, winners);
    const eligible = members.filter(
      (m) =>
        !winners.has(m.memberId) && !(options.excludeOwners && owners.has(m.memberId))
    );
    if (eligible.length === 0) {
      return { ...base, memberId: null, odds: {}, skipReason: "everyone-owns" as const };
    }

    const able = budgeted ? eligible.filter((m) => left[m.memberId] >= g.priceCents) : eligible;
    if (able.length === 0) {
      return { ...base, memberId: null, odds: {}, skipReason: "over-budget" as const };
    }

    const chances = budgeted ? budgetOdds(able, left, factors) : batchOdds(able, deltas, scale);
    // A free game while others still have money: no slice, so no chance either.
    const onWheel = able.filter((m) => chances[m.memberId] > 0);
    const odds = Object.fromEntries(onWheel.map((m) => [m.memberId, chances[m.memberId]]));
    let roll = rng();
    let winner = onWheel[onWheel.length - 1];
    for (const m of onWheel) {
      roll -= odds[m.memberId];
      if (roll < 0) {
        winner = m;
        break;
      }
    }
    deltas[winner.memberId] += g.priceCents / 100;
    left[winner.memberId] -= g.priceCents;
    winners.add(winner.memberId);
    return { ...base, memberId: winner.memberId, odds };
  });
}

/** Who buys what: one entry per member (including those with nothing), biggest spender first. */
export function summarizeBatch(
  assignments: BatchAssignment[],
  members: BatchMember[]
): BatchPersonSummary[] {
  const people = members.map((m) => ({
    memberId: m.memberId,
    name: m.name,
    totalCents: 0,
    games: [] as BatchPersonSummary["games"],
  }));
  const byId = new Map(people.map((p) => [p.memberId, p]));
  for (const a of assignments) {
    if (!a.memberId) continue;
    const person = byId.get(a.memberId);
    if (!person) continue;
    person.totalCents += a.priceCents;
    person.games.push({ appid: a.appid, name: a.name, priceCents: a.priceCents });
  }
  return people
    .map((p, i) => ({ p, i }))
    .sort((x, y) => y.p.totalCents - x.p.totalCents || x.i - y.i)
    .map(({ p }) => p);
}
