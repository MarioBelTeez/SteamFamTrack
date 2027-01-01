// The public leaderboards of every player and every family on SteamFT. Pure ranking rules; the
// database side is in universal-board-store.ts.

import type { Emblem } from "./emblem";

export type BoardKind = "player" | "family";
export type BoardMetric = "value" | "games" | "hours";

export const BOARD_METRICS: readonly BoardMetric[] = ["value", "games", "hours"];

/** How many of each ranking are sent to the page. */
const TOP = 100;

/** The game someone has played the most, with Steam's wide picture of it. */
export interface TopGame {
  name: string;
  image: string;
  hours: number;
}

/** One player's or family's numbers for one week. Value is in US dollars. */
export interface BoardRow {
  subjectId: string;
  week: string;
  name: string;
  avatarUrl: string;
  games: number;
  value: number;
  hours: number;
  topGame: TopGame | null;
  /** The Steam profile of a player, or the page of a family this visitor may open. */
  profileUrl: string | null;
  /** The people in a family this visitor may open. Empty for players and closed families. */
  faces: BoardFace[];
  /** The family of a player, when this visitor may open it. */
  family: BoardFamily | null;
  /** The title a player chose to wear. */
  title?: string | null;
  /** A family's own emblem. */
  emblem: Emblem | null;
  /** This player has signed in with Steam themselves. */
  signedIn: boolean;
}

export interface BoardFamily {
  name: string;
  url: string;
  emblem: Emblem | null;
}

export interface BoardFace {
  name: string;
  avatarUrl: string;
}

export interface BoardEntry {
  /** Only tells rows apart on the page. Family ids stay on the server. */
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
  topGame: TopGame | null;
  profileUrl: string | null;
  faces: BoardFace[];
  family: BoardFamily | null;
  title: string | null;
  emblem: Emblem | null;
  signedIn: boolean;
}

export interface Board {
  total: number;
  entries: BoardEntry[];
}

/** What /api/leaderboards answers. */
export interface LeaderboardsPayload {
  /** False until the first weekly count is in. */
  ready: boolean;
  /** Some families are still in their week of notice before visitors can open them. */
  moreOpenSoon: boolean;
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
        topGame: row.topGame,
        profileUrl: row.profileUrl,
        faces: row.faces,
        family: row.family,
        title: row.title ?? null,
        emblem: row.emblem,
        signedIn: row.signedIn,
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

/** What second place is missing, for the title. */
export function gapText(first: BoardEntry, second: BoardEntry | undefined, metric: BoardMetric): string {
  if (!second) return `${first.name} is on top`;
  const gap = Math.ceil(first[metric] - second[metric]);
  if (gap <= 0) return `${first.name} and ${second.name} share the top spot`;
  const unit = metric === "value" ? "" : ` more ${gap === 1 ? metric.slice(0, -1) : metric}`;
  return `${second.name} needs ${boardNumber(gap, metric)}${unit} to take the top spot`;
}

/** Nothing for newcomers: in the first weeks that would be everyone. */
export function climbText(places: number | null): string {
  if (!places) return "";
  return places > 0 ? `up ${places}` : `down ${-places}`;
}

/** Everyone's most played games, most hours first, free ones too. */
export function mostPlayed(
  libraries: ReadonlyArray<{
    games: ReadonlyArray<{ appid: number; playtimeMinutes?: number }>;
    freeGamesPlayed?: ReadonlyArray<{ appid: number; playtimeMinutes?: number }>;
  }>,
  limit: number
): Array<{ appid: number; hours: number }> {
  const minutes = new Map<number, number>();
  for (const lib of libraries) {
    for (const g of [...lib.games, ...(lib.freeGamesPlayed ?? [])]) {
      if (g.playtimeMinutes) minutes.set(g.appid, (minutes.get(g.appid) ?? 0) + g.playtimeMinutes);
    }
  }
  return [...minutes]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([appid, m]) => ({ appid, hours: Math.round(m / 6) / 10 }));
}

export interface StoreArtItem {
  appid?: number;
  id?: number;
  success?: number;
  name?: string;
  /** 0 is a game. Tools and software have other numbers. */
  type?: number;
  content_descriptorids?: number[];
  assets?: { asset_url_format?: string; library_hero?: string; library_capsule?: string };
}

const ART_ROOT = "https://shared.fastly.steamstatic.com/store_item_assets/";
/** Steam's marks for adult-only games and for frequent nudity: not on a public page. */
const NOT_SHOWN = [3, 4];

/** The games that may stand behind someone on the board, with their picture. */
export function showableGames(items: readonly StoreArtItem[]): Map<number, { name: string; image: string }> {
  return new Map(
    items.flatMap((item) => {
      const appid = item.appid ?? item.id;
      const { asset_url_format: format, library_hero: file } = item.assets ?? {};
      if (!appid || !item.name || !format || !file || item.type !== 0) return [];
      if ((item.success ?? 1) !== 1 || item.content_descriptorids?.some((d) => NOT_SHOWN.includes(d))) return [];
      return [[appid, { name: item.name, image: ART_ROOT + format.replace("${FILENAME}", file) }] as const];
    })
  );
}
