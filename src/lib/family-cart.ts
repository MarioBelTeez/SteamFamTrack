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

/** One copy of a game in the cart. Without an adder it means every copy of that game. */
export interface CartCopy {
  appid: number;
  addedBySteamId64?: string;
}

/** Several members can each have a copy of the same game, so a copy is the game plus its adder. */
export function cartItemKey(item: FamilyCartItem): string {
  return `${item.game.appid}:${item.addedBySteamId64 ?? ""}`;
}

/**
 * Whether the item is this person's own copy. Items saved without an account match by name,
 * or always when the person has no account either (a signed-out cart has a single user).
 */
export function isAddedBy(
  item: Pick<FamilyCartItem, "addedBySteamId64" | "addedByName">,
  actorKey?: string,
  actorName?: string
): boolean {
  const itemKey = item.addedBySteamId64?.trim();
  if (itemKey) return itemKey === actorKey;
  if (!actorKey) return true;
  const name = actorName?.trim().toLowerCase();
  return Boolean(name) && item.addedByName.trim().toLowerCase() === name;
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

/** Drops only the listed copies, so ones added by someone else meanwhile stay. */
export function removeCartCopies(
  items: FamilyCartItem[],
  copies: readonly CartCopy[]
): FamilyCartItem[] {
  return items.filter(
    (item) =>
      !copies.some(
        (copy) =>
          copy.appid === item.game.appid &&
          (!copy.addedBySteamId64 || copy.addedBySteamId64 === item.addedBySteamId64)
      )
  );
}

function isAppid(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

/**
 * Reads which copies to remove: `copies` (game plus adder), or a plain `appids` list, which
 * means every copy of those games. Null when the request is malformed.
 */
export function parseCartCopies(raw: unknown): CartCopy[] | null {
  if (!raw || typeof raw !== "object") return null;
  const body = raw as { copies?: unknown; appids?: unknown };
  const list = body.copies ?? body.appids;
  if (!Array.isArray(list) || list.length > CART_MAX_ITEMS) return null;
  const copies: CartCopy[] = [];
  for (const value of list) {
    if (body.copies === undefined) {
      if (!isAppid(value)) return null;
      copies.push({ appid: value });
      continue;
    }
    if (!value || typeof value !== "object") return null;
    const { appid, addedBySteamId64 } = value as Record<string, unknown>;
    if (!isAppid(appid)) return null;
    if (addedBySteamId64 === undefined) {
      copies.push({ appid });
    } else if (typeof addedBySteamId64 === "string" && /^\d{17}$/.test(addedBySteamId64)) {
      copies.push({ appid, addedBySteamId64 });
    } else {
      return null;
    }
  }
  return copies;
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

/** Keeps valid entries only, one copy of a game per adder, capped at CART_MAX_ITEMS. */
export function parseCartItems(raw: unknown): FamilyCartItem[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const items: FamilyCartItem[] = [];
  for (const value of raw) {
    const entry = toCartItem(value);
    if (!entry || seen.has(cartItemKey(entry))) continue;
    seen.add(cartItemKey(entry));
    items.push(entry);
    if (items.length === CART_MAX_ITEMS) break;
  }
  return items;
}

/** Adds this person's copy of the game, or takes it out. Other people's copies never change. */
export function toggleCartItem(
  items: FamilyCartItem[],
  game: EnrichedStoreGame,
  addedByName: string,
  now: string = new Date().toISOString(),
  addedBySteamId64?: string
): { items: FamilyCartItem[]; added: boolean; rejected?: "full" } {
  const own = items.find(
    (item) =>
      item.game.appid === game.appid && isAddedBy(item, addedBySteamId64, addedByName)
  );
  if (own) return { items: items.filter((item) => item !== own), added: false };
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
