import type { SteamFamDb } from "./family-access";
import {
  filterRelevantItems,
  type InboxItemType,
  type InboxItemView,
  type InboxState,
} from "./inbox";

// Database access for the inbox. Items are always scoped to one recipient Steam
// account; callers pass the signed-in user's id, never an id from the request.

function fail(action: string, message: string): never {
  throw new Error(`Failed to ${action}: ${message}`);
}

/**
 * Items the person already saw or closed no longer need the DM pointer, so stop them
 * waiting for the bot. Best effort: never fails the action that called it.
 */
async function retireUndeliveredDms(db: SteamFamDb, steamId64: string): Promise<void> {
  const { error } = await db
    .from("inbox_items")
    .update({ dm_status: "skipped" })
    .eq("recipient_steam_id64", steamId64)
    .eq("dm_status", "pending")
    .neq("state", "new");
  if (error) console.error("[inbox] retire DMs failed:", error.message);
}

/** One open item per person and family; an already-open item is left as it is. */
export async function createWaitlistAddedItems(
  db: SteamFamDb,
  familyId: string,
  steamIds: string[]
): Promise<void> {
  for (const steamId64 of steamIds) {
    const { error } = await db.from("inbox_items").insert({
      recipient_steam_id64: steamId64,
      type: "waitlist_added",
      ref_type: "family",
      ref_id: familyId,
    });
    // 23505 = unique violation: an open item for this person and family exists.
    if (error && error.code !== "23505") fail("create inbox items", error.message);
  }
}

/** One open notice per member and family. Informational: it has no action except Dismiss. */
export async function createReplacementNotice(
  db: SteamFamDb,
  familyId: string,
  memberSteamId64: string
): Promise<void> {
  const { error } = await db.from("inbox_items").insert({
    recipient_steam_id64: memberSteamId64,
    type: "replacement_notice",
    ref_type: "family",
    ref_id: familyId,
  });
  // 23505 = unique violation: an open notice for this member and family exists.
  if (error && error.code !== "23505") fail("create replacement notice", error.message);
}

/**
 * Open items for the recipient, newest first. A waitlist item is closed and left out
 * when the family is gone or the owner removed the person; a replacement notice is
 * closed when the family stops listing to replace this member. Either way the bell
 * never shows a message that is no longer true.
 */
export async function listInboxItems(
  db: SteamFamDb,
  steamId64: string
): Promise<InboxItemView[]> {
  const { data, error } = await db
    .from("inbox_items")
    .select("id, type, state, created_at, ref_id")
    .eq("recipient_steam_id64", steamId64)
    .neq("state", "done")
    .order("created_at", { ascending: false });
  if (error) fail("load inbox", error.message);

  const rows = (data ?? []).map(
    (r: { id: unknown; type: unknown; state: unknown; created_at: unknown; ref_id: unknown }) => ({
      id: String(r.id),
      type: r.type as InboxItemType,
      state: r.state as InboxState,
      createdAt: String(r.created_at),
      familyId: String(r.ref_id),
    })
  );
  if (rows.length === 0) return [];

  const familyIds = Array.from(new Set(rows.map((r) => r.familyId)));
  const noticeFamilyIds = Array.from(
    new Set(rows.filter((r) => r.type === "replacement_notice").map((r) => r.familyId))
  );
  const [familiesRes, membersRes, replacingRes] = await Promise.all([
    db.from("families").select("id, name").in("id", familyIds),
    db
      .from("family_members")
      .select("family_id")
      .eq("steam_id64", steamId64)
      .eq("is_waitlist", true)
      .in("family_id", familyIds),
    noticeFamilyIds.length > 0
      ? db
          .from("lfg_profiles")
          .select("family_id")
          .eq("kind", "family")
          .eq("replace_member_steam_id64", steamId64)
          .in("family_id", noticeFamilyIds)
      : Promise.resolve({ data: [] as Array<{ family_id: unknown }>, error: null }),
  ]);
  if (familiesRes.error) fail("load inbox families", familiesRes.error.message);
  if (membersRes.error) fail("load inbox waitlists", membersRes.error.message);
  if (replacingRes.error) fail("load inbox listings", replacingRes.error.message);

  const names = new Map<string, string>(
    (familiesRes.data ?? []).map((f: { id: unknown; name: unknown }) => [
      String(f.id),
      String(f.name ?? ""),
    ])
  );
  const waitlisted = new Set<string>(
    (membersRes.data ?? []).map((m: { family_id: unknown }) => String(m.family_id))
  );

  const replacing = new Set<string>(
    (replacingRes.data ?? []).map((m: { family_id: unknown }) => String(m.family_id))
  );

  // Each type has its own "still true" rule: waitlisted on that family, or still the
  // member the family is listing to replace.
  const waitlistRows = rows.filter((r) => r.type !== "replacement_notice");
  const noticeRows = rows.filter((r) => r.type === "replacement_notice");
  const fromWaitlist = filterRelevantItems(waitlistRows, waitlisted);
  const fromNotices = filterRelevantItems(noticeRows, replacing);
  const keep = [...fromWaitlist.keep, ...fromNotices.keep].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
  const stale = [...fromWaitlist.stale, ...fromNotices.stale];

  if (stale.length > 0) {
    const { error: closeErr } = await db
      .from("inbox_items")
      .update({ state: "done", done_at: new Date().toISOString() })
      .eq("recipient_steam_id64", steamId64)
      .in("id", stale.map((s) => s.id));
    if (closeErr) fail("close stale inbox items", closeErr.message);
    await retireUndeliveredDms(db, steamId64);
  }

  return keep
    .filter((item) => names.has(item.familyId))
    .map((item) => ({
      id: item.id,
      type: item.type,
      state: item.state,
      createdAt: item.createdAt,
      family: { id: item.familyId, name: names.get(item.familyId) ?? "" },
    }));
}

/** Marks the caller's unread items as seen: all of them, or only the given ids. */
export async function markInboxSeen(
  db: SteamFamDb,
  steamId64: string,
  ids?: string[]
): Promise<void> {
  if (ids && ids.length === 0) return;
  let query = db
    .from("inbox_items")
    .update({ state: "seen", seen_at: new Date().toISOString() })
    .eq("recipient_steam_id64", steamId64)
    .eq("state", "new");
  if (ids) query = query.in("id", ids);
  const { error } = await query;
  if (error) fail("mark inbox items seen", error.message);
  await retireUndeliveredDms(db, steamId64);
}

/** Closes one of the caller's own open items (Dismiss). Scoped to the caller; a foreign id changes nothing. */
export async function dismissInboxItem(
  db: SteamFamDb,
  steamId64: string,
  id: string
): Promise<void> {
  const { error } = await db
    .from("inbox_items")
    .update({ state: "done", done_at: new Date().toISOString() })
    .eq("id", id)
    .eq("recipient_steam_id64", steamId64)
    .neq("state", "done");
  if (error) fail("dismiss inbox item", error.message);
  await retireUndeliveredDms(db, steamId64);
}

/** Closes the caller's open waitlist items for one family (after they leave it). */
export async function completeWaitlistItems(
  db: SteamFamDb,
  steamId64: string,
  familyId: string
): Promise<void> {
  const { error } = await db
    .from("inbox_items")
    .update({ state: "done", done_at: new Date().toISOString() })
    .eq("recipient_steam_id64", steamId64)
    .eq("type", "waitlist_added")
    .eq("ref_id", familyId)
    .neq("state", "done");
  if (error) fail("complete inbox items", error.message);
  await retireUndeliveredDms(db, steamId64);
}
