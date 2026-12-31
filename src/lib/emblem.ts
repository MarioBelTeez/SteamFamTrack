// The emblem a family's owner puts together from the art of a game the family has. Pure rules and
// shapes; it is drawn by components/Emblem.tsx.

export const EMBLEM_SHAPES = [
  "Shield",
  "Crest",
  "Flag",
  "Torn",
  "Slash",
  "Hex",
  "Diamond",
  "Coffin",
  "Fang",
  "Saw",
] as const;
export const EMBLEM_FRAMES = ["Clean", "Heavy", "Double", "Drop", "Spiked"] as const;
export const EMBLEM_STYLES = ["Full colour", "Two-tone", "Black and white", "Comic dots"] as const;
export const EMBLEM_TOPS = ["None", "Crown", "Horns", "Wings", "Swords", "Ears"] as const;
export const EMBLEM_COLORS = [
  { name: "Red", hex: "#E50000" },
  { name: "Orange", hex: "#FF7A00" },
  { name: "Yellow", hex: "#FFC400" },
  { name: "Green", hex: "#3DDC5B" },
  { name: "Teal", hex: "#00C2B8" },
  { name: "Blue", hex: "#2E8BFF" },
  { name: "Purple", hex: "#8B4DFF" },
  { name: "Pink", hex: "#FF4FA3" },
  { name: "White", hex: "#F4F0EA" },
  { name: "Grey", hex: "#8C8790" },
] as const;

export const TAG_LENGTH = 5;
/** How much of the picture's width shows: 1 is all of it. */
export const ZOOM = { min: 0.25, max: 1 };

export interface Emblem {
  shape: (typeof EMBLEM_SHAPES)[number];
  frame: (typeof EMBLEM_FRAMES)[number];
  style: (typeof EMBLEM_STYLES)[number];
  top: (typeof EMBLEM_TOPS)[number];
  color: (typeof EMBLEM_COLORS)[number]["hex"];
  tag: string;
  appid: number;
  /** The game's box picture. The server fills it in, never the browser. */
  cover: string;
  /** The point of the picture in the middle of the emblem, 0 to 1. */
  x: number;
  y: number;
  zoom: number;
}

const COVER_ROOT = "https://shared.fastly.steamstatic.com/store_item_assets/";

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Letters and numbers of any alphabet, in capitals. */
export const cleanTag = (text: string): string =>
  [...text.toUpperCase().replace(/[^\p{L}\p{N}]/gu, "")].slice(0, TAG_LENGTH).join("");

/** An emblem from the database or a request. Null when any part of it isn't one of ours. */
export function parseEmblem(raw: unknown): Emblem | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const oneOf = <T extends string>(list: readonly T[], value: unknown) => list.find((v) => v === value);
  const shape = oneOf(EMBLEM_SHAPES, r.shape);
  const frame = oneOf(EMBLEM_FRAMES, r.frame);
  const style = oneOf(EMBLEM_STYLES, r.style);
  const top = oneOf(EMBLEM_TOPS, r.top);
  const color = oneOf(
    EMBLEM_COLORS.map((c) => c.hex),
    r.color
  );
  const { appid, cover, x, y, zoom, tag } = r;
  if (!shape || !frame || !style || !top || !color) return null;
  if (typeof appid !== "number" || !Number.isSafeInteger(appid) || appid <= 0) return null;
  if (typeof cover !== "string" || !cover.startsWith(COVER_ROOT)) return null;
  if (![x, y, zoom].every((n) => typeof n === "number" && Number.isFinite(n))) return null;
  const place = keepInPicture({ x: x as number, y: y as number, zoom: zoom as number });
  return { shape, frame, style, top, color, tag: typeof tag === "string" ? cleanTag(tag) : "", appid, cover, ...place };
}

/** Where the 2:3 picture lies on the 200 by 240 emblem, always covering all of it. */
export function pictureBox({ x, y, zoom }: Pick<Emblem, "x" | "y" | "zoom">) {
  const width = 180 / zoom;
  const height = width * 1.5;
  return {
    x: clamp(100 - x * width, 190 - width, 10),
    y: clamp(130 - y * height, 236 - height, 34),
    width,
    height,
  };
}

/** Stops the picture at its edges, so dragging back answers at once. */
export function keepInPicture({ x, y, zoom }: Pick<Emblem, "x" | "y" | "zoom">) {
  const kept = clamp(zoom, ZOOM.min, ZOOM.max);
  const width = 180 / kept;
  const height = width * 1.5;
  const round = (n: number) => Math.round(n * 10_000) / 10_000;
  return {
    x: round(clamp(x, 90 / width, 1 - 90 / width)),
    y: round(clamp(y, 96 / height, 1 - 106 / height)),
    zoom: round(kept),
  };
}

/** Dark letters on light colours, white on the rest. */
export function tagInk(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return r * 0.3 + g * 0.59 + b * 0.11 > 0.5 ? "#08060a" : "#ffffff";
}

/** Good starting points for pictures whose best part isn't in the middle. */
const PLACES: Record<number, [number, number, number]> = {
  3241660: [0.51, 0.465, 0.62],
  1245620: [0.505, 0.4, 0.72],
  367520: [0.57, 0.3, 0.74],
  40800: [0.505, 0.6, 0.94],
  945360: [0.505, 0.49, 0.62],
  1172620: [0.505, 0.2, 0.84],
  4704690: [0.61, 0.2, 0.46],
  1966720: [0.75, 0.43, 0.5],
  359550: [0.3, 0.66, 0.42],
  219150: [0.5, 0.2, 0.55],
};

export function startPlace(appid: number) {
  const [x, y, zoom] = PLACES[appid] ?? [0.5, 0.42, 0.8];
  return keepInPicture({ x, y, zoom });
}

const any = <T>(list: readonly T[], random: () => number): T => list[Math.floor(random() * list.length)];

export function randomEmblem(
  games: ReadonlyArray<{ appid: number; cover: string }>,
  tag: string,
  random: () => number = Math.random
): Emblem {
  const game = any(games, random);
  return {
    shape: any(EMBLEM_SHAPES, random),
    frame: any(EMBLEM_FRAMES, random),
    style: any(EMBLEM_STYLES, random),
    top: any(EMBLEM_TOPS, random),
    color: any(EMBLEM_COLORS, random).hex,
    tag,
    appid: game.appid,
    cover: game.cover,
    ...startPlace(game.appid),
  };
}

/** What someone sees when they open the maker for the first time. */
export const firstEmblem = (game: { appid: number; cover: string }, familyName: string): Emblem => ({
  shape: "Fang",
  frame: "Drop",
  style: "Full colour",
  top: "Horns",
  color: "#E50000",
  tag: cleanTag(familyName.trim().split(/\s+/)[0] ?? ""),
  appid: game.appid,
  cover: game.cover,
  ...startPlace(game.appid),
});
