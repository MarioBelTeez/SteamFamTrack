import type { EnrichedStoreGame } from "./steam-check";

/** A family's cart never holds more than this many games. */
export const CART_MAX_ITEMS = 50;

export interface FamilyCartItem {
  game: EnrichedStoreGame;
  addedBySteamId64?: string;
  addedByName: string;
  addedAt: string;
}

type FamilyRole = "owner" | "active" | "waitlist";

/** Only owners and active members may change the shared cart. */
export function canEditFamilyCart(role: FamilyRole | undefined): boolean {
  return role === "owner" || role === "active";
}

/**
 * Members take out only the games they added; the family owner can take out any. A game with
 * no recorded account belongs to nobody, so only the owner can remove it.
 */
export function canRemoveCartItem(
  item: Pick<FamilyCartItem, "addedBySteamId64">,
  viewer: { steamId64?: string; isOwner: boolean }
): boolean {
  if (viewer.isOwner) return true;
  return Boolean(viewer.steamId64) && item.addedBySteamId64 === viewer.steamId64;
}

const STEAM_IMAGE_HOSTS = ["steamstatic.com", "steampowered.com", "akamaihd.net"];

function hostOf(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.hostname : null;
  } catch {
    return null;
  }
}

function isSteamImage(value: string): boolean {
  if (value === "") return true;
  const host = hostOf(value);
  return (
    host !== null &&
    STEAM_IMAGE_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))
  );
}

function isShortText(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length <= max;
}

/**
 * Rebuilds a game from untrusted JSON, keeping only the known fields and only if each has
 * the right type. The cart is shared and its games are drawn on screen and used as spin
 * prices, so one malformed or hand-made game must never reach other members' browsers.
 */
export function normalizeGame(raw: unknown): EnrichedStoreGame | null {
  if (!raw || typeof raw !== "object") return null;
  const g = raw as Record<string, unknown>;
  if (
    typeof g.appid !== "number" ||
    !Number.isInteger(g.appid) ||
    g.appid <= 0 ||
    !isShortText(g.name, 200) ||
    !isShortText(g.headerImage, 500) ||
    !isSteamImage(g.headerImage) ||
    !isShortText(g.storeUrl, 500) ||
    hostOf(g.storeUrl) !== "store.steampowered.com" ||
    typeof g.isFree !== "boolean" ||
    typeof g.familySharingSupported !== "boolean" ||
    typeof g.discountPercent !== "number" ||
    !Number.isFinite(g.discountPercent) ||
    !isShortText(g.initialFormatted, 40) ||
    !isShortText(g.finalFormatted, 40) ||
    typeof g.finalPriceCents !== "number" ||
    !Number.isInteger(g.finalPriceCents) ||
    g.finalPriceCents < 0
  ) {
    return null;
  }
  return {
    appid: g.appid,
    name: g.name,
    headerImage: g.headerImage,
    storeUrl: g.storeUrl,
    isFree: g.isFree,
    familySharingSupported: g.familySharingSupported,
    discountPercent: g.discountPercent,
    initialFormatted: g.initialFormatted,
    finalFormatted: g.finalFormatted,
    finalPriceCents: g.finalPriceCents,
  };
}

/** A request to put a game in the cart (`inCart: true`) or take it out (`false`). */
export function parseCartMutation(
  raw: unknown
): { game: EnrichedStoreGame; inCart: boolean } | null {
  if (!raw || typeof raw !== "object") return null;
  const body = raw as { game?: unknown; inCart?: unknown };
  if (typeof body.inCart !== "boolean") return null;
  const game = normalizeGame(body.game);
  return game ? { game, inCart: body.inCart } : null;
}

/** Drops only the listed games, so ones added by someone else meanwhile stay. */
export function removeCartAppids(
  items: FamilyCartItem[],
  appids: number[]
): FamilyCartItem[] {
  const drop = new Set(appids);
  return items.filter((item) => !drop.has(item.game.appid));
}

function toCartItem(value: unknown): FamilyCartItem | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Partial<FamilyCartItem>;
  const game = normalizeGame(item.game);
  if (
    !game ||
    typeof item.addedByName !== "string" ||
    typeof item.addedAt !== "string"
  ) {
    return null;
  }
  const addedBySteamId64 =
    typeof item.addedBySteamId64 === "string" && item.addedBySteamId64.trim()
      ? item.addedBySteamId64.trim()
      : undefined;
  return addedBySteamId64
    ? {
        game,
        addedBySteamId64,
        addedByName: item.addedByName,
        addedAt: item.addedAt,
      }
    : { game, addedByName: item.addedByName, addedAt: item.addedAt };
}

/** Keeps valid entries only, one per appid, capped at CART_MAX_ITEMS. */
export function parseCartItems(raw: unknown): FamilyCartItem[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  const items: FamilyCartItem[] = [];
  for (const value of raw) {
    const entry = toCartItem(value);
    if (!entry || seen.has(entry.game.appid)) continue;
    seen.add(entry.game.appid);
    items.push(entry);
    if (items.length === CART_MAX_ITEMS) break;
  }
  return items;
}

export function toggleCartItem(
  items: FamilyCartItem[],
  game: EnrichedStoreGame,
  addedByName: string,
  now: string = new Date().toISOString(),
  addedBySteamId64?: string
): { items: FamilyCartItem[]; added: boolean; rejected?: "full" } {
  if (items.some((item) => item.game.appid === game.appid)) {
    return {
      items: items.filter((item) => item.game.appid !== game.appid),
      added: false,
    };
  }
  if (items.length >= CART_MAX_ITEMS) {
    return { items, added: false, rejected: "full" };
  }
  const entry: FamilyCartItem = addedBySteamId64
    ? { game, addedBySteamId64, addedByName, addedAt: now }
    : { game, addedByName, addedAt: now };
  return {
    items: [...items, entry],
    added: true,
  };
}
