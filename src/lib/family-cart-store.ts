import type { SteamFamDb } from "./family-access";
import {
  CART_MAX_ITEMS,
  parseCartItems,
  type FamilyCartItem,
} from "./family-cart";
import type { EnrichedStoreGame } from "./steam-check";

// Database access for the shared family cart. Callers check that the signed-in user may
// edit the family before calling; nothing here trusts an id from the request body.

function fail(action: string, message: string): never {
  throw new Error(`Failed to ${action}: ${message}`);
}

export async function listCartItems(
  db: SteamFamDb,
  familyId: string
): Promise<FamilyCartItem[]> {
  const { data, error } = await db
    .from("family_cart_items")
    .select("game, added_by_name, added_at")
    .eq("family_id", familyId)
    .order("added_at", { ascending: true });
  if (error) fail("load the cart", error.message);

  return parseCartItems(
    (data ?? []).map((row) => ({
      game: row.game,
      addedByName: row.added_by_name,
      addedAt: row.added_at,
    }))
  );
}

/** Removes the game if it is in the cart, otherwise adds it (unless the cart is full). */
export async function toggleCartRow(
  db: SteamFamDb,
  familyId: string,
  game: EnrichedStoreGame,
  steamId64: string,
  addedByName: string
): Promise<{ added: boolean; rejected?: "full" }> {
  const { data: existing, error: lookupError } = await db
    .from("family_cart_items")
    .select("appid")
    .eq("family_id", familyId)
    .eq("appid", game.appid)
    .maybeSingle();
  if (lookupError) fail("update the cart", lookupError.message);

  if (existing) {
    const { error } = await db
      .from("family_cart_items")
      .delete()
      .eq("family_id", familyId)
      .eq("appid", game.appid);
    if (error) fail("remove from the cart", error.message);
    return { added: false };
  }

  const { count, error: countError } = await db
    .from("family_cart_items")
    .select("appid", { count: "exact", head: true })
    .eq("family_id", familyId);
  if (countError) fail("update the cart", countError.message);
  if ((count ?? 0) >= CART_MAX_ITEMS) return { added: false, rejected: "full" };

  // Upsert on the primary key, so two people adding the same game at once leave one row.
  const { error } = await db.from("family_cart_items").upsert(
    {
      family_id: familyId,
      appid: game.appid,
      game,
      added_by_steam_id64: steamId64,
      added_by_name: addedByName,
    },
    { onConflict: "family_id,appid", ignoreDuplicates: true }
  );
  if (error) fail("add to the cart", error.message);
  return { added: true };
}

export async function clearCartRows(
  db: SteamFamDb,
  familyId: string
): Promise<void> {
  const { error } = await db
    .from("family_cart_items")
    .delete()
    .eq("family_id", familyId);
  if (error) fail("clear the cart", error.message);
}
