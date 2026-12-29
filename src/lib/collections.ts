/**
 * Groups a family's games the way people think of them: studio, then series, then the games
 * in order. Steam knows the studio of nearly every game but the series of only about half,
 * so names fill the gaps. Pure, so it can be unit tested.
 */

/** What Steam's store says about a game. */
export interface StoreFacts {
  appid: number;
  developers: string[];
  publishers: string[];
  franchises: string[];
  /** Unix seconds; 0 when unknown. */
  released: number;
  /** Tall box cover; empty when Steam has none. */
  cover: string;
}

export interface CollectionGame {
  appid: number;
  name: string;
}

export interface Series<G> {
  /** Null for a game that stands alone. */
  name: string | null;
  games: Array<{ game: G; label: string }>;
}

export interface Studio<G> {
  /** Null for the last group: studios the family has one game from. */
  name: string | null;
  series: Series<G>[];
}

const EDITION =
  /(?:[\s:,-]+|^)(?:the\s+)?(?:remastered|remake|redux|reloaded|hd|vr|classic|legacy|goty|game of the year|director'?s cut|(?:definitive|enhanced|complete|special|ultimate|anniversary|deluxe|gold|goty|legacy|standard|premium|prepare to die|game of the year)?\s*edition)$/i;
const ROMAN: Record<string, number> = {
  ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10,
  xi: 11, xii: 12, xiii: 13, xiv: 14, xv: 15, xvi: 16,
};

/** A name without trademark signs, and with one kind of apostrophe and space. */
export function cleanName(name: string): string {
  return name
    .replace(/[™®©]/g, "")
    .replace(/[’‘`]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function numberOf(word: string | undefined): number | null {
  if (!word) return null;
  if (/^\d{1,4}$/.test(word)) return Number(word);
  return ROMAN[word.toLowerCase()] ?? null;
}

function withoutEdition(name: string): string {
  let out = name;
  for (let next = out.replace(EDITION, ""); next && next !== out; next = out.replace(EDITION, "")) {
    out = next.trim();
  }
  return out;
}

/** "DARK SOULS™ II: Scholar of the First Sin" to "DARK SOULS". */
export function seriesTitle(name: string): string {
  const head = cleanName(name)
    .replace(/\([^)]*\)/g, "")
    .split(/:\s|\s[-–—]\s/)[0]
    .trim();
  const words = withoutEdition(head).split(" ");
  if (words.length > 1 && numberOf(words[words.length - 1]) !== null) words.pop();
  return words.join(" ");
}

/** "FromSoftware, Inc. (Japan)" to "FromSoftware". Null for companies that only did a port. */
export function cleanCompany(name: string): string | null {
  if (/\((?:mac|linux|macos)[^)]*\)/i.test(name)) return null;
  let out = cleanName(name).replace(/\([^)]*\)/g, "").trim();
  const legal = /[\s,]+(?:inc|llc|ltd|limited|co|corp|corporation|gmbh|ab|s\.?a|s\.?r\.?l|oy|plc)\.?$/i;
  for (let next = out.replace(legal, ""); next !== out; next = out.replace(legal, "")) out = next;
  return out.replace(/[\s,]+$/, "") || null;
}

const keyOf = (text: string) => cleanName(text).toLowerCase();

interface Item<G> {
  game: G;
  key: string;
  /** How Steam spells the series, when it knows it. */
  franchise: string | null;
  developers: string[];
  publishers: string[];
  companies: Set<string>;
  released: number;
}

/** The series that opens the title, or else the first one Steam lists. */
function pickFranchise(name: string, franchises: readonly string[]): string | null {
  const title = keyOf(name);
  const placed = franchises
    .map((f) => ({ f: cleanName(f), at: title.indexOf(keyOf(f)) }))
    .filter((x) => x.f && x.at >= 0)
    .sort((a, b) => a.at - b.at || a.f.length - b.f.length);
  return placed[0]?.f ?? (franchises[0] ? cleanName(franchises[0]) : null);
}

function toItem<G extends CollectionGame>(game: G, facts: StoreFacts | undefined): Item<G> {
  const clean = (names: readonly string[] = []) => [
    ...new Set(names.map(cleanCompany).filter((c): c is string => c !== null)),
  ];
  const publishers = clean(facts?.publishers);
  const developers = clean(facts?.developers);
  const franchise = pickFranchise(game.name, facts?.franchises ?? []);
  return {
    game,
    key: keyOf(franchise ?? seriesTitle(game.name)),
    franchise,
    // A long list of studios means the publisher is the name people know.
    developers: developers.length > 3 && publishers.length > 0 ? publishers : developers,
    publishers,
    companies: new Set([...developers, ...publishers].map(keyOf)),
    released: facts?.released ?? 0,
  };
}

const sharesCompany = <G>(a: Item<G>, b: Item<G>) => [...a.companies].some((c) => b.companies.has(c));

/** Same series name and a company in common, so two unrelated "Prey"s stay apart. */
function cluster<G>(items: Item<G>[]): Item<G>[][] {
  // "DOOM Eternal" joins "DOOM" when that is a series or game here from the same company.
  const byKey = new Map<string, Item<G>[]>();
  for (const item of items) byKey.set(item.key, [...(byKey.get(item.key) ?? []), item]);
  for (const item of items) {
    if (item.franchise) continue;
    const words = item.key.split(" ");
    for (let n = 1; n < words.length; n += 1) {
      const head = words.slice(0, n).join(" ");
      if (head.length < 4) continue;
      if (byKey.get(head)?.some((other) => sharesCompany(item, other))) {
        item.key = head;
        break;
      }
    }
  }

  const clusters = new Map<string, Item<G>[][]>();
  for (const item of items) {
    const same = clusters.get(item.key) ?? [];
    const related = same.filter((c) => c.some((other) => sharesCompany(item, other)));
    clusters.set(item.key, [
      ...same.filter((c) => !related.includes(c)),
      [...related.flat(), item],
    ]);
  }
  return [...clusters.values()].flat();
}

/** The studio a series belongs under: it made most of it, and the family has most from it. */
function studioOf<G>(series: Item<G>[], owned: ReadonlyMap<string, number>): string | null {
  const scores = new Map<string, { name: string; made: number }>();
  for (const item of series) {
    const firstWords = new Set(item.developers.map((d) => keyOf(d).split(" ")[0]));
    // Rockstar North's games belong under Rockstar Games.
    const family = item.publishers.filter((p) => firstWords.has(keyOf(p).split(" ")[0]));
    for (const name of new Set([...item.developers, ...family])) {
      const score = scores.get(keyOf(name)) ?? { name, made: 0 };
      score.made += 1;
      scores.set(keyOf(name), score);
    }
  }
  const best = [...scores].sort(
    ([a, x], [b, y]) => y.made - x.made || (owned.get(b) ?? 0) - (owned.get(a) ?? 0)
  )[0];
  return best?.[1].name ?? series[0].publishers[0] ?? null;
}

/** The title without the series name, for under a cover that already has the series above it. */
export function labelInSeries(name: string, series: string): string {
  const title = cleanName(name);
  if (!title.toLowerCase().startsWith(series.toLowerCase())) return title;
  const rest = title.slice(series.length);
  // "Doomsday" doesn't start with the word "Doom", and "DOOM + DOOM II" is a name by itself.
  if (/^[\p{L}\p{N}]|^\s*[+&/]/u.test(rest)) return title;
  return rest.replace(/^[\s:,–—-]+/, "") || title;
}

/** 1, 2, 3 by the number in the title; the rest go where their release date puts them. */
function inOrder<G extends CollectionGame>(series: Item<G>[], name: string): Item<G>[] {
  const place = (item: Item<G>): number | null => {
    const title = cleanName(item.game.name);
    if (title.toLowerCase() === name.toLowerCase()) return 1;
    const label = labelInSeries(title, name);
    if (label === title) return null;
    if (withoutEdition(`${name} ${label}`).toLowerCase() === name.toLowerCase()) return 1;
    return numberOf(label.split(/[\s:]/)[0]);
  };
  const byDate = (a: Item<G>, b: Item<G>) => a.released - b.released;
  const numbered = series
    .map((item) => ({ item, at: place(item) }))
    .filter((x): x is { item: Item<G>; at: number } => x.at !== null)
    .sort((a, b) => a.at - b.at || byDate(a.item, b.item))
    .map((x) => x.item);
  const placed = new Set(numbered);
  const out = [...numbered];
  for (const item of series.filter((i) => !placed.has(i)).sort(byDate)) {
    const next = out.findIndex((other) => other.released > item.released);
    if (next === -1) out.push(item);
    else out.splice(next, 0, item);
  }
  return out;
}

/** Studios with the most games first, then everyone the family has one game from. */
export function buildCollections<G extends CollectionGame>(
  games: readonly G[],
  facts: ReadonlyMap<number, StoreFacts>
): Studio<G>[] {
  const items = games.map((g) => toItem(g, facts.get(g.appid)));
  const owned = new Map<string, number>();
  for (const item of items) {
    for (const c of item.companies) owned.set(c, (owned.get(c) ?? 0) + 1);
  }

  const studios = new Map<string, { name: string | null; clusters: Item<G>[][] }>();
  for (const c of cluster(items)) {
    const name = studioOf(c, owned);
    const key = name ? keyOf(name) : "";
    const studio = studios.get(key) ?? { name, clusters: [] };
    studio.clusters.push(c);
    studios.set(key, studio);
  }

  const count = (clusters: Item<G>[][]) => clusters.reduce((n, c) => n + c.length, 0);
  const newest = (c: Item<G>[]) => Math.max(...c.map((i) => i.released));
  const toSeries = (c: Item<G>[]): Series<G> => {
    if (c.length === 1) {
      return { name: null, games: [{ game: c[0].game, label: cleanName(c[0].game.name) }] };
    }
    const name =
      c.find((i) => i.franchise)?.franchise ??
      c.map((i) => seriesTitle(i.game.name)).sort((a, b) => a.length - b.length)[0];
    return {
      name,
      games: inOrder(c, name).map((i) => ({
        game: i.game,
        label: labelInSeries(i.game.name, name),
      })),
    };
  };

  const shelves: Studio<G>[] = [];
  const loose: Item<G>[][] = [];
  const bySize = [...studios.values()].sort(
    (a, b) => count(b.clusters) - count(a.clusters) || (a.name ?? "").localeCompare(b.name ?? "")
  );
  for (const studio of bySize) {
    if (!studio.name || count(studio.clusters) < 2) {
      loose.push(...studio.clusters);
      continue;
    }
    shelves.push({
      name: studio.name,
      series: studio.clusters
        .sort(
          (a, b) =>
            Number(b.length > 1) - Number(a.length > 1) ||
            (a.length > 1 ? b.length - a.length : 0) ||
            newest(a) - newest(b)
        )
        .map(toSeries),
    });
  }
  if (loose.length > 0) {
    shelves.push({
      name: null,
      series: loose
        .sort((a, b) => b.length - a.length || a[0].game.name.localeCompare(b[0].game.name))
        .map(toSeries),
    });
  }
  return shelves;
}

/** The same shelves with only some games on them. A series cut down to one game keeps its name. */
export function filterCollections<G>(
  studios: readonly Studio<G>[],
  keep: (game: G) => boolean
): Studio<G>[] {
  return studios
    .map((studio) => ({
      ...studio,
      series: studio.series
        .map((s) => ({ ...s, games: s.games.filter((x) => keep(x.game)) }))
        .filter((s) => s.games.length > 0),
    }))
    .filter((studio) => studio.series.length > 0);
}

/**
 * The most valuable studio first, and inside it the most valuable series, then single games.
 * Games in a series keep their order, and the studios with one game each stay last.
 */
export function sortByWorth<G>(
  studios: readonly Studio<G>[],
  priceOf: (game: G) => number
): Studio<G>[] {
  const worth = (series: readonly Series<G>[]) =>
    series.reduce((sum, s) => sum + s.games.reduce((n, x) => n + priceOf(x.game), 0), 0);
  return studios
    .map((studio) => ({
      ...studio,
      series: [...studio.series].sort(
        (a, b) => Number(b.name !== null) - Number(a.name !== null) || worth([b]) - worth([a])
      ),
    }))
    .sort(
      (a, b) =>
        Number(a.name === null) - Number(b.name === null) || worth(b.series) - worth(a.series)
    );
}
