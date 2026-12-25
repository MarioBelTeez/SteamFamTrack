import type { SteamFamDb } from "./family-access";
import {
  parseCartBudgets,
  type CartBudgetsMap,
  type CartPickMember,
} from "./cart-budget";
import {
  CART_MAX_ITEMS,
  parseCartItems,
  type CartCopy,
  type FamilyCartItem,
} from "./family-cart";
import { parseSteamIdentifier } from "./steam";
import type { EnrichedStoreGame } from "./steam-check";

// Database access for the shared family cart. Callers check that the signed-in user may
// edit the family before calling; nothing here trusts an id from the request body.

const UNIQUE_VIOLATION = "23505";

function fail(action: string, message: string): never {
  throw new Error(`Failed to ${action}: ${message}`);
}

export async function listCartItems(
  db: SteamFamDb,
  familyId: string
): Promise<FamilyCartItem[]> {
  const { data, error } = await db
    .from("family_cart_items")
    .select("game, added_by_steam_id64, added_by_name, added_at")
    .eq("family_id", familyId)
    .order("added_at", { ascending: true });
  if (error) fail("load the cart", error.message);

  return parseCartItems(
    (data ?? []).map((row) => ({
      game: row.game,
      addedBySteamId64: row.added_by_steam_id64,
      addedByName: row.added_by_name,
      addedAt: row.added_at,
    }))
  );
}

/**
 * Active (non-waitlist) members of the family that have a Steam account, read from the
 * database, so "pick for" targets are never taken on trust from the request.
 */
export async function listCartPickMembers(
  db: SteamFamDb,
  familyId: string
): Promise<CartPickMember[]> {
  const { data, error } = await db
    .from("family_members")
    .select("display_name, steam_input, steam_id64, is_waitlist")
    .eq("family_id", familyId);
  if (error) fail("load family members", error.message);

  const members: CartPickMember[] = [];
  for (const row of data ?? []) {
    if (row.is_waitlist) continue;
    let steamId64 =
      typeof row.steam_id64 === "string" && /^\d{17}$/.test(row.steam_id64)
        ? row.steam_id64
        : undefined;
    if (!steamId64 && typeof row.steam_input === "string" && row.steam_input.trim()) {
      const parsed = parseSteamIdentifier(row.steam_input);
      if (parsed.type === "steamid64") steamId64 = parsed.value;
    }
    if (!steamId64) continue;
    members.push({
      steamId64,
      name: typeof row.display_name === "string" ? row.display_name : "",
    });
  }
  return members;
}

function isMissingBudgetTable(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    Boolean(error.message?.includes("family_cart_budgets"))
  );
}

export async function listCartBudgets(
  db: SteamFamDb,
  familyId: string
): Promise<CartBudgetsMap> {
  const { data, error } = await db
    .from("family_cart_budgets")
    .select("steam_id64, budget_cents")
    .eq("family_id", familyId);
  if (error) {
    if (isMissingBudgetTable(error)) return {};
    fail("load cart budgets", error.message);
  }
  const raw: Record<string, number> = {};
  for (const row of data ?? []) {
    if (typeof row.steam_id64 === "string" && typeof row.budget_cents === "number") {
      raw[row.steam_id64] = row.budget_cents;
    }
  }
  return parseCartBudgets(raw);
}

export async function setCartBudget(
  db: SteamFamDb,
  familyId: string,
  steamId64: string,
  budgetCents: number
): Promise<void> {
  if (budgetCents <= 0) {
    const { error } = await db
      .from("family_cart_budgets")
      .delete()
      .eq("family_id", familyId)
      .eq("steam_id64", steamId64);
    if (error && !isMissingBudgetTable(error)) {
      fail("clear member budget", error.message);
    }
    return;
  }

  const { error } = await db.from("family_cart_budgets").upsert(
    {
      family_id: familyId,
      steam_id64: steamId64,
      budget_cents: budgetCents,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "family_id,steam_id64" }
  );
  if (error) fail("save member budget", error.message);
}

export async function clearCartBudgets(
  db: SteamFamDb,
  familyId: string
): Promise<void> {
  const { error } = await db
    .from("family_cart_budgets")
    .delete()
    .eq("family_id", familyId);
  if (error && !isMissingBudgetTable(error)) {
    fail("clear cart budgets", error.message);
  }
}

/**
 * Puts this account's copy of the game in the cart or takes it out, as the caller asked.
 * Other members' copies of the same game are left alone. Asking twice gives the
 * same result, so a stale screen can never flip someone else's change back.
 */
export async function setCartRow(
  db: SteamFamDb,
  familyId: string,
  game: EnrichedStoreGame,
  inCart: boolean,
  steamId64: string,
  addedByName: string
): Promise<{ rejected?: "full" }> {
  if (!inCart) {
    await removeCartRows(db, familyId, {
      copies: [{ appid: game.appid, addedBySteamId64: steamId64 }],
    });
    return {};
  }

  const { data: existing, error: lookupError } = await db
    .from("family_cart_items")
    .select("appid")
    .eq("family_id", familyId)
    .eq("appid", game.appid)
    .eq("added_by_steam_id64", steamId64)
    .maybeSingle();
  if (lookupError) fail("update the cart", lookupError.message);
  if (existing) return {};

  const { count, error: countError } = await db
    .from("family_cart_items")
    .select("appid", { count: "exact", head: true })
    .eq("family_id", familyId);
  if (countError) fail("update the cart", countError.message);
  if ((count ?? 0) >= CART_MAX_ITEMS) return { rejected: "full" };

  const { error } = await db.from("family_cart_items").insert({
    family_id: familyId,
    appid: game.appid,
    game,
    added_by_steam_id64: steamId64,
    added_by_name: addedByName,
  });
  // The same add sent twice at once: the copy is already there, which is what was asked for.
  if (error && error.code !== UNIQUE_VIOLATION) fail("add to the cart", error.message);
  return {};
}

/**
 * Removes the listed copies, or every game when no list is given. `onlyAddedBy` leaves games
 * someone else added alone, whatever the list says.
 */
export async function removeCartRows(
  db: SteamFamDb,
  familyId: string,
  { copies, onlyAddedBy }: { copies?: readonly CartCopy[]; onlyAddedBy?: string } = {}
): Promise<void> {
  const remove = async (appids?: number[], addedBy?: string) => {
    let query = db.from("family_cart_items").delete().eq("family_id", familyId);
    if (appids) query = query.in("appid", appids);
    if (addedBy) query = query.eq("added_by_steam_id64", addedBy);
    if (onlyAddedBy) query = query.eq("added_by_steam_id64", onlyAddedBy);
    const { error } = await query;
    if (error) fail("remove from the cart", error.message);
  };
  if (!copies) return remove();

  // One delete per adder: a copy is a game plus who added it.
  const appidsByAdder = new Map<string | undefined, number[]>();
  for (const { appid, addedBySteamId64 } of copies) {
    const appids = appidsByAdder.get(addedBySteamId64);
    if (appids) appids.push(appid);
    else appidsByAdder.set(addedBySteamId64, [appid]);
  }
  await Promise.all(
    [...appidsByAdder].map(([addedBy, appids]) => remove(appids, addedBy))
  );
}
