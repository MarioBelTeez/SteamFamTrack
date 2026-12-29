// The public leaderboards of every player and every family on SteamFT. Pure ranking rules; the
// database side is in universal-board-store.ts.

export type BoardKind = "player" | "family";
export type BoardMetric = "value" | "games" | "hours";

export const BOARD_METRICS: readonly BoardMetric[] = ["value", "games", "hours"];

/** How many of each ranking are sent to the page. */
const TOP = 100;

/** One player's or family's numbers for one week. Value is in US dollars. */
export interface BoardRow {
  subjectId: string;
  week: string;
  name: string;
  avatarUrl: string;
  games: number;
  value: number;
  hours: number;
}

export interface BoardEntry {
  /** Only tells rows apart on the page. Steam and family ids stay on the server. */
  key: string;
  name: string;
  avatarUrl: string;
  games: number;
  value: number;
  hours: number;
  rank: Record<BoardMetric, number>;
  /** Places climbed since the count before (minus means dropped). Null when new. */
  climbed: Record<BoardMetric, number | null>;
  mine: boolean;
}

export interface Board {
  total: number;
  entries: BoardEntry[];
}

/** What /api/leaderboards answers. */
export interface LeaderboardsPayload {
  /** False until the first weekly count is in. */
  ready: boolean;
  players: Board;
  families: Board;
  me: {
    signedIn: boolean;
    hidden: boolean;
    /** Families this visitor owns, which only they can hide. */
    families: Array<{ id: string; name: string; hidden: boolean }>;
  };
}

/** 1, 2, 2, 4: equal numbers share a place. */
function ranks(rows: readonly BoardRow[], metric: BoardMetric): Map<string, number> {
  const sorted = [...rows].sort((a, b) => b[metric] - a[metric]);
  const result = new Map<string, number>();
  let place = 0;
  sorted.forEach((row, i) => {
    if (i === 0 || row[metric] !== sorted[i - 1][metric]) place = i + 1;
    result.set(row.subjectId, place);
  });
  return result;
}

/**
 * Ranks the newest count of everyone who may be shown. `known` holds those still on SteamFT, so
 * someone who was removed from their family drops off at once.
 */
export function buildBoard(
  rows: readonly BoardRow[],
  {
    known,
    hidden,
    mine,
  }: { known: ReadonlySet<string>; hidden: ReadonlySet<string>; mine: ReadonlySet<string> }
): Board {
  const newest = new Map<string, BoardRow>();
  const before = new Map<string, BoardRow>();
  const ordered = rows
    .filter((r) => known.has(r.subjectId) && !hidden.has(r.subjectId))
    .sort((a, b) => b.week.localeCompare(a.week));
  for (const row of ordered) {
    if (!newest.has(row.subjectId)) newest.set(row.subjectId, row);
    else if (!before.has(row.subjectId)) before.set(row.subjectId, row);
  }

  const now = [...newest.values()];
  // Newcomers don't push anyone down: climbing is measured among those counted both times.
  const both = now.filter((r) => before.has(r.subjectId));
  const perMetric = Object.fromEntries(
    BOARD_METRICS.map((m) => [
      m,
      { rank: ranks(now, m), then: ranks([...before.values()], m), since: ranks(both, m) },
    ])
  ) as Record<BoardMetric, Record<"rank" | "then" | "since", Map<string, number>>>;

  const forEachMetric = <T>(of: (m: BoardMetric) => T) =>
    Object.fromEntries(BOARD_METRICS.map((m) => [m, of(m)])) as Record<BoardMetric, T>;

  const entries = now
    .map((row) => {
      const id = row.subjectId;
      return {
        name: row.name,
        avatarUrl: row.avatarUrl,
        games: row.games,
        value: row.value,
        hours: row.hours,
        rank: forEachMetric((m) => perMetric[m].rank.get(id) ?? now.length),
        climbed: forEachMetric((m) => {
          const then = perMetric[m].then.get(id);
          const since = perMetric[m].since.get(id);
          return then === undefined || since === undefined ? null : then - since;
        }),
        mine: mine.has(id),
      };
    })
    .filter((e) => e.mine || BOARD_METRICS.some((m) => e.rank[m] <= TOP))
    .sort((a, b) => a.rank.value - b.rank.value || a.name.localeCompare(b.name))
    .map((e, i) => ({ key: String(i), ...e }));

  return { total: now.length, entries };
}

/**
 * Families that hold exactly the same people as another one, so nobody is on the board twice.
 * The one that someone owns stays.
 */
export function copiedFamilies(
  families: ReadonlyArray<{ id: string; owned: boolean }>,
  members: ReadonlyArray<{ familyId: string; steamId: string | null }>
): Set<string> {
  const people = new Map<string, Array<string | null>>();
  for (const m of members) people.set(m.familyId, [...(people.get(m.familyId) ?? []), m.steamId]);

  const taken = new Set<string>();
  const copies = new Set<string>();
  for (const { id } of [...families].sort((a, b) => Number(b.owned) - Number(a.owned))) {
    const ids = people.get(id) ?? [];
    // Someone we can't identify could be anyone, so that family is never called a copy.
    if (ids.length === 0 || ids.includes(null)) continue;
    const roster = [...new Set(ids)].sort().join();
    if (taken.has(roster)) copies.add(id);
    else taken.add(roster);
  }
  return copies;
}

/** The entries of a board from first to last by one number. */
export function sortBoard(entries: readonly BoardEntry[], metric: BoardMetric): BoardEntry[] {
  return [...entries].sort(
    (a, b) => a.rank[metric] - b.rank[metric] || a.name.localeCompare(b.name)
  );
}

/** 1st, 2nd, 3rd, 11th, 21st. */
export function ordinal(n: number): string {
  const tens = n % 100;
  const suffix =
    tens >= 11 && tens <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n.toLocaleString("en-US")}${suffix}`;
}

/** A board number the way the page shows it. */
export function boardNumber(value: number, metric: BoardMetric): string {
  const whole = Math.round(value).toLocaleString("en-US");
  return metric === "value" ? `$${whole}` : whole;
}
