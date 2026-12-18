import type { EnrichedStoreGame } from "./steam-check";

/** A family's cart never holds more than this many games. */
export const CART_MAX_ITEMS = 50;

export interface FamilyCartItem {
  game: EnrichedStoreGame;
  addedByName: string;
  addedAt: string;
}

type FamilyRole = "owner" | "active" | "waitlist";

/** Only owners and active members may change the shared cart. */
export function canEditFamilyCart(role: FamilyRole | undefined): boolean {
  return role === "owner" || role === "active";
}

function isCartItem(value: unknown): value is FamilyCartItem {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<FamilyCartItem>;
  const game = item.game as Partial<EnrichedStoreGame> | undefined;
  return (
    !!game &&
    typeof game.appid === "number" &&
    typeof game.name === "string" &&
    typeof item.addedByName === "string" &&
    typeof item.addedAt === "string"
  );
}

/** Keeps valid entries only, one per appid, capped at CART_MAX_ITEMS. */
export function parseCartItems(raw: unknown): FamilyCartItem[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  const items: FamilyCartItem[] = [];
  for (const entry of raw) {
    if (!isCartItem(entry) || seen.has(entry.game.appid)) continue;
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
  now: string = new Date().toISOString()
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
  return {
    items: [...items, { game, addedByName, addedAt: now }],
    added: true,
  };
}
