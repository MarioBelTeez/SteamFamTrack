/**
 * Turns a finished cart spin into a picture people can post: what it says and where every
 * box goes. Pure and framework-free so it can be unit tested; the canvas drawing itself is
 * in `src/components/spin/drawSpinShare.ts`.
 *
 * The picture is drawn in the browser rather than by an `/api/og` route like the Wrapped and
 * profile cards: the server renderer (Satori) writes Arabic and Hebrew names back to front,
 * and this way the family's names never leave the device.
 */
import type { BatchAssignment, BatchPersonSummary } from "./batch-spin";
import { isAllowedArtUrl, steamArtCandidates } from "./profile-card.ts";

export type SpinShareFormat = "landscape" | "story";

export const SPIN_SHARE_SIZES: Record<SpinShareFormat, { width: number; height: number }> = {
  landscape: { width: 1200, height: 630 },
  story: { width: 1080, height: 1920 },
};

/** A Steam Family has six seats, so more people than this cannot happen in practice. */
export const SPIN_SHARE_MAX_PEOPLE = 6;

const ART_RATIO = 460 / 215;
/** Art may lose a little off the top and bottom to fill a tile, never more than this. */
const WIDEST_ART = 3;
/** Share of a row the art may take, so the game's name keeps enough room. */
const ROW_ART_SHARE = 0.36;

/* ------------------------------------------------------------------ */
/* What the picture says                                               */
/* ------------------------------------------------------------------ */

export interface SpinShareGame {
  appid: number;
  name: string;
  price: string;
  artUrls: string[];
}

export interface SpinSharePerson {
  name: string;
  initial: string;
  avatarUrl?: string;
  total: string;
  games: SpinShareGame[];
}

export interface SpinShareModel {
  headline: string;
  subline: string;
  total: string;
  /** Winners only, biggest spender first. */
  people: SpinSharePerson[];
  /** Who pays nothing, and anyone who did not fit. Empty when there is nothing to say. */
  footnote: string;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Splits into what a reader sees as single characters, so emoji and accents stay whole. */
export function graphemes(text: string): string[] {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    return Array.from(
      new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text),
      (s) => s.segment
    );
  }
  return Array.from(text);
}

/** Drops line breaks, control characters and direction overrides that could garble the picture. */
export function cleanLabel(text: string, fallback = "?"): string {
  const clean = text
    .replace(/[\u202A-\u202E\u2066-\u2069\u200E\u200F]/g, "")
    .replace(/[\p{Cc}\s]+/gu, " ")
    .trim();
  return clean || fallback;
}

/** The character shown when there is no avatar: the first letter or digit, else the first emoji. */
export function initialOf(name: string): string {
  const chars = graphemes(cleanLabel(name));
  return (chars.find((c) => /[\p{L}\p{N}]/u.test(c)) ?? chars[0] ?? "?").toUpperCase();
}

/** Keeps a name's own direction from reordering the sentence around it. */
const isolate = (name: string) => `\u2068${name}\u2069`;

export function buildSpinShareModel(input: {
  assignments: readonly BatchAssignment[];
  summary: readonly BatchPersonSummary[];
  people: ReadonlyMap<string, { name: string; avatarUrl?: string }>;
  headerImages: ReadonlyMap<number, string>;
  formatPrice: (cents: number) => string;
}): SpinShareModel | null {
  const { assignments, summary, people, headerImages, formatPrice } = input;
  const price = (cents: number) => (cents > 0 ? formatPrice(cents) : "Free");
  const winners = summary.filter((p) => p.games.length > 0);
  if (winners.length === 0) return null;

  const idle = summary.filter((p) => p.games.length === 0);
  const shown = winners.slice(0, SPIN_SHARE_MAX_PEOPLE);
  const gameCount = winners.reduce((n, p) => n + p.games.length, 0);
  const skipped = assignments.filter((a) => !a.memberId).length;
  const totalCents = winners.reduce((n, p) => n + p.totalCents, 0);

  const nameOf = (p: BatchPersonSummary) => cleanLabel(people.get(p.memberId)?.name ?? p.name);
  const footnote: string[] = [];
  if (winners.length > shown.length) {
    footnote.push(`And ${plural(winners.length - shown.length, "more person", "more people")}`);
  }
  if (idle.length > 0) {
    footnote.push(`Pays nothing: ${idle.map((p) => isolate(nameOf(p))).join(", ")}`);
  }

  return {
    headline:
      winners.length === 1 && summary.length > 1 && gameCount > 1
        ? "One person buys it all"
        : gameCount === 1
          ? "Who buys it"
          : "Who buys what",
    subline:
      `The wheel picked for ${plural(gameCount, "game", "games")}` +
      (skipped > 0 ? `, ${skipped} skipped` : ""),
    total: price(totalCents),
    people: shown.map((p) => {
      const name = nameOf(p);
      return {
        name,
        initial: initialOf(name),
        avatarUrl: people.get(p.memberId)?.avatarUrl,
        total: price(p.totalCents),
        games: p.games.map((g) => ({
          appid: g.appid,
          name: cleanLabel(g.name, "Unknown game"),
          price: price(g.priceCents),
          artUrls: steamArtCandidates(g.appid, headerImages.get(g.appid)),
        })),
      };
    }),
    footnote: footnote.join(". "),
  };
}

/* ------------------------------------------------------------------ */
/* Where everything goes                                               */
/* ------------------------------------------------------------------ */

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface GamesLayout {
  /** `tiles`: big art with the name below. `rows`: small art with the name beside it. */
  kind: "tiles" | "rows";
  slots: Box[];
  /** Games that got a slot, always the most expensive ones. */
  shown: number;
  /** Games left over; when above 0 there is one extra slot for "+12 more". */
  hidden: number;
  /** Art size inside a slot. Rows centre it on the slot's height. */
  art: { w: number; h: number };
}

export interface CardLayout {
  box: Box;
  /** `bar`: avatar, name and total in one line. `side`/`top`: a big poster for one winner. */
  head: { kind: "bar" | "side" | "top"; box: Box };
  games: GamesLayout;
}

export interface SpinShareLayout {
  width: number;
  height: number;
  pad: number;
  header: Box;
  footer: Box;
  cards: CardLayout[];
}

interface Metrics {
  /** Between lines. */
  gap: number;
  /** Between columns, so one game's price keeps clear of the next game's name. */
  colGap: number;
  minTileArt: number;
  tileCaption: number;
  minRow: number;
  maxRow: number;
  minRowWidth: number;
}

const METRICS: Record<SpinShareFormat, Metrics> = {
  landscape: { gap: 8, colGap: 20, minTileArt: 92, tileCaption: 54, minRow: 35, maxRow: 110, minRowWidth: 300 },
  story: { gap: 12, colGap: 28, minTileArt: 130, tileCaption: 82, minRow: 56, maxRow: 190, minRowWidth: 400 },
};

/** Fits as many games as stay readable into a box: big art when there are few, rows when not. */
export function layoutGames(area: Box, count: number, format: SpinShareFormat): GamesLayout {
  const m = METRICS[format];

  let best: { cols: number; art: number } | null = null;
  for (let cols = 1; cols <= Math.min(count, 4); cols++) {
    const rows = Math.ceil(count / cols);
    const w = (area.w - m.colGap * (cols - 1)) / cols;
    const h = (area.h - m.gap * (rows - 1)) / rows;
    const art = Math.min(w / ART_RATIO, h - m.tileCaption);
    if (art >= m.minTileArt && w / art <= WIDEST_ART && art > (best?.art ?? 0)) {
      best = { cols, art };
    }
  }
  if (best) {
    const { cols, art } = best;
    const w = (area.w - m.colGap * (cols - 1)) / cols;
    const h = art + m.tileCaption;
    const rows = Math.ceil(count / cols);
    const slots = Array.from({ length: count }, (_, i) => {
      const row = Math.floor(i / cols);
      const inRow = row === rows - 1 ? count - row * cols : cols;
      const left = area.x + (area.w - (inRow * w + (inRow - 1) * m.colGap)) / 2;
      return { x: left + (i % cols) * (w + m.colGap), y: area.y + row * (h + m.gap), w, h };
    });
    return { kind: "tiles", slots, shown: count, hidden: 0, art: { w, h: art } };
  }

  const maxCols = Math.max(1, Math.floor((area.w + m.colGap) / (m.minRowWidth + m.colGap)));
  const rowsPerCol = Math.max(1, Math.floor((area.h + m.gap) / (m.minRow + m.gap)));
  let cols = 1;
  while (cols < maxCols && cols * rowsPerCol < count) cols++;
  const capacity = cols * rowsPerCol;
  const shown = count <= capacity ? count : Math.max(0, capacity - 1);
  const used = Math.min(count, capacity);
  const rows = Math.ceil(used / cols);
  const w = (area.w - m.colGap * (cols - 1)) / cols;
  const widestArt = w * ROW_ART_SHARE;
  // Never taller than the art needs, or the list looks full of holes.
  const h = Math.min(
    m.maxRow,
    Math.max(m.minRow, widestArt / ART_RATIO + m.gap),
    (area.h - m.gap * (rows - 1)) / rows
  );
  const artW = Math.min(h * ART_RATIO, widestArt);
  const slots = Array.from({ length: used }, (_, i) => ({
    // Down the first column, then the next, so the priciest games lead.
    x: area.x + Math.floor(i / rows) * (w + m.colGap),
    y: area.y + (i % rows) * (h + m.gap),
    w,
    h,
  }));
  return { kind: "rows", slots, shown, hidden: count - shown, art: { w: artW, h: artW / ART_RATIO } };
}

/** How many cards go on each line. Shorter lines come first, so top spenders get more room. */
export function cardRows(people: number, format: SpinShareFormat): number[] {
  const byCount: Record<SpinShareFormat, number[][]> = {
    landscape: [[1], [2], [3], [2, 2], [2, 3], [3, 3]],
    story: [[1], [1, 1], [1, 1, 1], [2, 2], [1, 2, 2], [2, 2, 2]],
  };
  return byCount[format][Math.min(Math.max(people, 1), SPIN_SHARE_MAX_PEOPLE) - 1];
}

const inset = (b: Box, by: number): Box => ({
  x: b.x + by,
  y: b.y + by,
  w: b.w - by * 2,
  h: b.h - by * 2,
});

export function layoutSpinShare(
  gamesPerPerson: readonly number[],
  format: SpinShareFormat
): SpinShareLayout {
  const { width, height } = SPIN_SHARE_SIZES[format];
  const story = format === "story";
  const pad = story ? 56 : 40;
  const gap = story ? 20 : 14;
  // Phones cover the top and bottom of a full-screen story with their own buttons.
  const header: Box = story
    ? { x: pad, y: 130, w: width - pad * 2, h: 276 }
    : { x: pad, y: 32, w: width - pad * 2, h: 88 };
  const footer: Box = story
    ? { x: pad, y: 1706, w: width - pad * 2, h: 64 }
    : { x: pad, y: 578, w: width - pad * 2, h: 32 };
  const area: Box = {
    x: pad,
    y: header.y + header.h + gap,
    w: width - pad * 2,
    h: footer.y - gap - (header.y + header.h + gap),
  };

  const rows = cardRows(gamesPerPerson.length, format);
  const rowH = (area.h - gap * (rows.length - 1)) / rows.length;
  const cards: CardLayout[] = [];
  rows.forEach((perRow, r) => {
    const w = (area.w - gap * (perRow - 1)) / perRow;
    for (let c = 0; c < perRow; c++) {
      const count = gamesPerPerson[cards.length] ?? 0;
      const box = { x: area.x + c * (w + gap), y: area.y + r * (rowH + gap), w, h: rowH };
      const inner = inset(box, story ? 20 : 14);
      const split = story ? 16 : 10;
      let head: CardLayout["head"];
      let games: Box;
      if (gamesPerPerson.length === 1 && !story) {
        const headW = 300;
        head = { kind: "side", box: { ...inner, w: headW } };
        games = { ...inner, x: inner.x + headW + 24, w: inner.w - headW - 24 };
      } else {
        const headH = story ? (gamesPerPerson.length === 1 ? 250 : 80) : 48;
        head = {
          kind: gamesPerPerson.length === 1 ? "top" : "bar",
          box: { ...inner, h: headH },
        };
        games = { ...inner, y: inner.y + headH + split, h: inner.h - headH - split };
      }
      cards.push({ box, head, games: layoutGames(games, count, format) });
    }
  });

  return { width, height, pad, header, footer, cards };
}

/* ------------------------------------------------------------------ */
/* Text                                                                */
/* ------------------------------------------------------------------ */

type Measure = (text: string) => number;

/** Direction of the first letter that has one, as browsers do for `dir="auto"`. */
export function textDirection(text: string): "ltr" | "rtl" {
  const first = text.match(/\p{L}/u)?.[0];
  return first && /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u.test(first)
    ? "rtl"
    : "ltr";
}

/** Shortens with "…" until it fits, without ever cutting an emoji or accented letter in half. */
export function fitText(text: string, maxWidth: number, measure: Measure): string {
  if (measure(text) <= maxWidth) return text;
  const chars = graphemes(text);
  let low = 0;
  let high = chars.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (measure(`${chars.slice(0, mid).join("").trimEnd()}…`) <= maxWidth) low = mid;
    else high = mid - 1;
  }
  return low > 0 ? `${chars.slice(0, low).join("").trimEnd()}…` : "…";
}

/** Breaks at spaces into at most `maxLines`; whatever is left over is shortened on the last one. */
export function wrapText(
  text: string,
  maxWidth: number,
  maxLines: number,
  measure: Measure
): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  while (words.length > 0 && lines.length < maxLines - 1) {
    let line = words[0];
    let used = 1;
    while (used < words.length && measure(`${line} ${words[used]}`) <= maxWidth) {
      line += ` ${words[used]}`;
      used++;
    }
    // One word wider than the line: leave it for the shortened last line.
    if (measure(line) > maxWidth) break;
    lines.push(line);
    words.splice(0, used);
  }
  if (words.length > 0) lines.push(fitText(words.join(" "), maxWidth, measure));
  return lines;
}

/* ------------------------------------------------------------------ */
/* Pictures                                                            */
/* ------------------------------------------------------------------ */

/**
 * The address to load an avatar or game art from. Only our own files and Steam's CDNs are
 * allowed. Inside a Discord Activity other hosts are blocked, so Steam addresses go through
 * the app's URL mappings, and a host without a mapping is skipped.
 */
export function shareImageUrl(
  raw: string | undefined,
  discordMappings?: ReadonlyArray<{ prefix: string; target: string }>
): string | null {
  if (!raw) return null;
  if (/^\/(?![/\\])/.test(raw)) return raw;
  if (!isAllowedArtUrl(raw)) return null;
  if (!discordMappings) return raw;
  const url = new URL(raw);
  const mapping = discordMappings.find((m) => m.target === url.hostname);
  return mapping ? `${mapping.prefix}${url.pathname}${url.search}` : null;
}

export function spinShareFilename(format: SpinShareFormat, now: Date = new Date()): string {
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((n) => String(n).padStart(2, "0"))
    .join("-");
  return `steamft-spin-${day}${format === "story" ? "-story" : ""}.png`;
}
