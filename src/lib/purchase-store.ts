import type { SteamFamDb } from "./family-access";
import type { LiveSpinState } from "./live-spin";
import {
  checkResult,
  draftsFromSpin,
  needsCheck,
  type Purchase,
  type PurchaseBuyer,
  type PurchasePatch,
} from "./purchases";
import { fetchOwnedAppids } from "./steam";

const COLUMNS =
  "id, spin_id, appid, name, header_image, buyer_steam_id64, buyer_name, price_cents, currency, status, status_locked, edited_by_owner, owned_before, check_state, checked_at, bought_at, created_at";
/** Enough for years of sale nights; unbought games always come first. */
const LIST_LIMIT = 300;

function fail(action: string, message: string): never {
  throw new Error(`Failed to ${action}: ${message}`);
}

function rowToPurchase(row: Record<string, unknown>): Purchase {
  return {
    id: String(row.id),
    spinId: String(row.spin_id),
    appid: Number(row.appid),
    name: String(row.name),
    headerImage: String(row.header_image ?? ""),
    buyerSteamId64: (row.buyer_steam_id64 as string | null) ?? null,
    buyerName: String(row.buyer_name),
    priceCents: Number(row.price_cents),
    currency: String(row.currency),
    status: row.status === "bought" ? "bought" : "owed",
    statusLocked: Boolean(row.status_locked),
    editedByOwner: Boolean(row.edited_by_owner),
    ownedBefore: Array.isArray(row.owned_before) ? row.owned_before.map(String) : null,
    check: row.check_state === "ok" || row.check_state === "private" ? row.check_state : "pending",
    checkedAt: (row.checked_at as string | null) ?? null,
    boughtAt: (row.bought_at as string | null) ?? null,
    createdAt: String(row.created_at),
  };
}

export async function listPurchases(db: SteamFamDb, familyId: string): Promise<Purchase[]> {
  const { data, error } = await db
    .from("family_purchases")
    .select(COLUMNS)
    .eq("family_id", familyId)
    // "owed" sorts after "bought", so the limit only ever drops old bought games.
    .order("status", { ascending: false })
    .order("created_at", { ascending: false })
    .order("slot", { ascending: true })
    .limit(LIST_LIMIT);
  if (error) fail("load purchases", error.message);
  return (data ?? []).map((row) => rowToPurchase(row as Record<string, unknown>));
}

/** Owned games per person. Null: Steam keeps the library private. Missing: Steam didn't answer. */
async function readLibraries(
  steamIds: readonly string[],
  apiKey: string
): Promise<Map<string, Set<number> | null>> {
  const libraries = new Map<string, Set<number> | null>();
  await Promise.all(
    steamIds.map(async (id) => {
      try {
        const appids = await fetchOwnedAppids(id, apiKey);
        libraries.set(id, appids ? new Set(appids) : null);
      } catch {
        // Steam is having a moment: leave this person for the next check.
      }
    })
  );
  return libraries;
}

/** Writes a finished spin down as games to buy. Saving the same spin again adds nothing. */
export async function savePurchasesFromSpin(
  db: SteamFamDb,
  familyId: string,
  spin: LiveSpinState,
  buyers: ReadonlyMap<string, PurchaseBuyer>,
  fallbackCurrency: string,
  apiKey: string | undefined
): Promise<void> {
  const steamIds = new Map([...buyers].map(([memberId, b]) => [memberId, b.steamId64]));
  const drafts = draftsFromSpin(spin, steamIds, fallbackCurrency);
  if (drafts.length === 0) return;

  const everyone = [...steamIds.values()].filter((id): id is string => Boolean(id));
  const libraries = apiKey ? await readLibraries(everyone, apiKey) : new Map<string, null>();
  // Without everyone's library, "somebody else bought it" could be wrong, so it stays unknown.
  const complete = everyone.length > 0 && everyone.every((id) => libraries.get(id));
  const now = new Date().toISOString();

  const rows = drafts.map((d) => {
    const known = d.buyerSteamId64 !== null && libraries.has(d.buyerSteamId64);
    const checked = known ? checkResult(d, libraries.get(d.buyerSteamId64 as string) ?? null) : null;
    return {
      family_id: familyId,
      spin_id: spin.spinId,
      slot: d.slot,
      appid: d.appid,
      name: d.name,
      header_image: d.headerImage,
      buyer_steam_id64: d.buyerSteamId64,
      buyer_name: d.buyerName,
      price_cents: d.priceCents,
      currency: d.currency,
      status: checked?.status ?? "owed",
      owned_before: complete ? everyone.filter((id) => libraries.get(id)?.has(d.appid)) : null,
      check_state: checked?.check ?? "pending",
      checked_at: checked ? now : null,
      bought_at: checked?.status === "bought" ? now : null,
    };
  });

  const { error } = await db
    .from("family_purchases")
    .upsert(rows, { onConflict: "family_id,spin_id,slot", ignoreDuplicates: true });
  if (error) fail("save purchases", error.message);
}

/**
 * Looks in the buyers' Steam libraries and ticks off what they bought since. `askNow` is someone who
 * says they just bought theirs: they are looked up again even if that was a moment ago.
 */
export async function checkPurchases(
  db: SteamFamDb,
  familyId: string,
  purchases: readonly Purchase[],
  apiKey: string,
  askNow?: string
): Promise<boolean> {
  const due = purchases.filter((p) =>
    needsCheck(askNow && p.buyerSteamId64 === askNow ? { ...p, checkedAt: null } : p, Date.now())
  );
  if (due.length === 0) return false;
  const libraries = await readLibraries(
    [...new Set(due.map((p) => p.buyerSteamId64 as string))],
    apiKey
  );
  const now = new Date().toISOString();

  // Same result, same update: at most three writes however long the list is.
  const byResult = new Map<string, { ids: string[]; result: ReturnType<typeof checkResult> }>();
  for (const p of due) {
    const buyer = p.buyerSteamId64 as string;
    if (!libraries.has(buyer)) continue;
    const result = checkResult(p, libraries.get(buyer) ?? null);
    const key = `${result.status}:${result.check}`;
    const entry = byResult.get(key) ?? { ids: [], result };
    entry.ids.push(p.id);
    byResult.set(key, entry);
  }

  await Promise.all(
    [...byResult.values()].map(async ({ ids, result }) => {
      const { error } = await db
        .from("family_purchases")
        .update({
          status: result.status,
          check_state: result.check,
          checked_at: now,
          ...(result.status === "bought" ? { bought_at: now } : {}),
        })
        .eq("family_id", familyId)
        .in("id", ids)
        // The owner may have corrected it while Steam was answering.
        .eq("status", "owed")
        .eq("status_locked", false);
      if (error) fail("update purchases", error.message);
    })
  );
  return byResult.size > 0;
}

/** An owner's correction. False when the game isn't on this family's receipt. */
export async function correctPurchase(
  db: SteamFamDb,
  familyId: string,
  id: string,
  patch: PurchasePatch,
  buyer: PurchaseBuyer | null
): Promise<boolean> {
  const update: Record<string, unknown> = { edited_by_owner: true };
  if (patch.priceCents !== undefined) update.price_cents = patch.priceCents;
  if (buyer) {
    // A new buyer starts over: Steam is asked about their library instead.
    Object.assign(update, {
      buyer_steam_id64: buyer.steamId64,
      buyer_name: buyer.name,
      status: "owed",
      status_locked: false,
      check_state: "pending",
      checked_at: null,
      bought_at: null,
    });
  }
  if (patch.status) {
    Object.assign(update, {
      status: patch.status,
      status_locked: true,
      bought_at: patch.status === "bought" ? new Date().toISOString() : null,
    });
  }
  const { data, error } = await db
    .from("family_purchases")
    .update(update)
    .eq("family_id", familyId)
    .eq("id", id)
    .select("id");
  if (error) fail("correct purchase", error.message);
  return (data ?? []).length > 0;
}

export async function removePurchase(
  db: SteamFamDb,
  familyId: string,
  id: string
): Promise<boolean> {
  const { data, error } = await db
    .from("family_purchases")
    .delete()
    .eq("family_id", familyId)
    .eq("id", id)
    .select("id");
  if (error) fail("remove purchase", error.message);
  return (data ?? []).length > 0;
}
