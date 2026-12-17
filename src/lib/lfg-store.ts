import type { SteamFamDb } from "./family-access";
import type { LfgSeeking, OpenSeat } from "./lfg";

export type LfgStatus = "active" | "paused" | "dm_blocked";
export type LfgPausedReason = "user" | "matched" | "private" | null;

export interface LfgProfileRow {
  id: string;
  kind: "solo" | "family";
  steamId64: string | null;
  familyId: string | null;
  discordUserId: string;
  country: string;
  seeking: LfgSeeking | null;
  openSeats: OpenSeat[] | null;
  status: LfgStatus;
  pausedReason: LfgPausedReason;
  welcomeDmAt: string | null;
  /** Family listings only: the members the owner wants to replace. Owner-only; never shown in matches. */
  replaceMemberSteamIds: string[];
}

// Solo reads never select the replace-member column, so solo LFG keeps working even if
// the code is deployed before migration 011 has been applied.
export const SOLO_PROFILE_COLUMNS =
  "id, kind, steam_id64, family_id, discord_user_id, country, seeking, open_seats, status, paused_reason, welcome_dm_at";
export const FAMILY_PROFILE_COLUMNS = `${SOLO_PROFILE_COLUMNS}, replace_member_steam_id64, replace_member_steam_ids`;

/**
 * The members a stored listing replaces: the array column when it is filled, else the
 * single column older rows (and rows written before migration 013) carry.
 */
export function replaceIdsOf(row: { replace_member_steam_ids?: unknown; replace_member_steam_id64?: unknown }): string[] {
  const many = row.replace_member_steam_ids;
  if (Array.isArray(many)) {
    const ids = many.filter((x): x is string => typeof x === "string" && x.length > 0);
    if (ids.length > 0) return Array.from(new Set(ids));
  }
  return typeof row.replace_member_steam_id64 === "string" && row.replace_member_steam_id64.length > 0
    ? [row.replace_member_steam_id64]
    : [];
}

function toRow(r: Record<string, unknown>): LfgProfileRow {
  return {
    id: String(r.id),
    kind: r.kind === "family" ? "family" : "solo",
    steamId64: typeof r.steam_id64 === "string" ? r.steam_id64 : null,
    familyId: typeof r.family_id === "string" ? r.family_id : null,
    discordUserId: String(r.discord_user_id),
    country: String(r.country),
    seeking: (r.seeking as LfgSeeking | null) ?? null,
    openSeats: Array.isArray(r.open_seats) ? (r.open_seats as OpenSeat[]) : null,
    status: (r.status as LfgStatus) ?? "active",
    pausedReason: (r.paused_reason as LfgPausedReason) ?? null,
    welcomeDmAt: typeof r.welcome_dm_at === "string" ? r.welcome_dm_at : null,
    replaceMemberSteamIds: replaceIdsOf(r),
  };
}

function fail(action: string, message: string): never {
  throw new Error(`Failed to ${action}: ${message}`);
}

export async function getSoloProfile(
  db: SteamFamDb,
  steamId64: string
): Promise<LfgProfileRow | null> {
  const { data, error } = await db
    .from("lfg_profiles")
    .select(SOLO_PROFILE_COLUMNS)
    .eq("kind", "solo")
    .eq("steam_id64", steamId64)
    .maybeSingle();
  if (error) fail("load LFG profile", error.message);
  return data ? toRow(data) : null;
}

export async function getFamilyListing(
  db: SteamFamDb,
  familyId: string
): Promise<LfgProfileRow | null> {
  const { data, error } = await db
    .from("lfg_profiles")
    .select(FAMILY_PROFILE_COLUMNS)
    .eq("kind", "family")
    .eq("family_id", familyId)
    .maybeSingle();
  if (error) fail("load family listing", error.message);
  return data ? toRow(data) : null;
}

export async function upsertSoloProfile(
  db: SteamFamDb,
  p: {
    steamId64: string;
    discordUserId: string;
    country: string;
    seeking: LfgSeeking;
    ownedAppids: number[];
    wishlistAppids: number[];
  }
): Promise<LfgProfileRow> {
  const now = new Date().toISOString();
  const existing = await getSoloProfile(db, p.steamId64);
  const values = {
    discord_user_id: p.discordUserId,
    country: p.country,
    seeking: p.seeking,
    owned_appids: p.ownedAppids,
    wishlist_appids: p.wishlistAppids,
    status: "active",
    paused_reason: null,
    data_refreshed_at: now,
    updated_at: now,
  };
  const query = existing
    ? db.from("lfg_profiles").update(values).eq("id", existing.id)
    : db.from("lfg_profiles").insert({ kind: "solo", steam_id64: p.steamId64, ...values });
  const { data, error } = await query.select(SOLO_PROFILE_COLUMNS).single();
  if (error || !data) fail("save LFG profile", error?.message ?? "no row");
  return toRow(data);
}

export async function upsertFamilyListing(
  db: SteamFamDb,
  p: {
    familyId: string;
    discordUserId: string;
    country: string;
    openSeats: OpenSeat[];
    ownedAppids: number[];
    wishlistAppids: number[];
    /** Set for a "replace members" listing; omitted or empty for a plain open-seats one. */
    replaceMemberSteamIds?: string[];
  }
): Promise<LfgProfileRow> {
  const now = new Date().toISOString();
  const existing = await getFamilyListing(db, p.familyId);
  const values = {
    discord_user_id: p.discordUserId,
    country: p.country,
    open_seats: p.openSeats,
    // The single column keeps the first pick so readers from before migration 013 still work.
    replace_member_steam_id64: p.replaceMemberSteamIds?.[0] ?? null,
    replace_member_steam_ids: p.replaceMemberSteamIds && p.replaceMemberSteamIds.length > 0 ? p.replaceMemberSteamIds : null,
    owned_appids: p.ownedAppids,
    wishlist_appids: p.wishlistAppids,
    status: "active",
    paused_reason: null,
    data_refreshed_at: now,
    updated_at: now,
  };
  const query = existing
    ? db.from("lfg_profiles").update(values).eq("id", existing.id)
    : db.from("lfg_profiles").insert({ kind: "family", family_id: p.familyId, ...values });
  const { data, error } = await query.select(FAMILY_PROFILE_COLUMNS).single();
  if (error || !data) fail("save family listing", error?.message ?? "no row");
  return toRow(data);
}

export async function setProfileStatus(
  db: SteamFamDb,
  id: string,
  status: LfgStatus,
  pausedReason: LfgPausedReason
): Promise<void> {
  const { error } = await db
    .from("lfg_profiles")
    .update({
      status,
      paused_reason: status === "paused" ? pausedReason : null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) fail("update LFG status", error.message);
}

export async function resetWelcomeDm(db: SteamFamDb, id: string): Promise<void> {
  const { error } = await db
    .from("lfg_profiles")
    .update({
      status: "active",
      paused_reason: null,
      welcome_dm_at: null,
      welcome_dm_attempts: 0,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) fail("reset welcome DM", error.message);
}

export async function deleteProfile(db: SteamFamDb, id: string): Promise<void> {
  // Close open inbox items & skip pending DMs for any matches on this profile before
  // ON DELETE CASCADE removes the lfg_matches rows.
  const [asA, asB] = await Promise.all([
    db.from("lfg_matches").select("id").eq("a_profile_id", id),
    db.from("lfg_matches").select("id").eq("b_profile_id", id),
  ]);
  if (asA.error) fail("load profile matches", asA.error.message);
  if (asB.error) fail("load profile matches", asB.error.message);

  const matchIds = Array.from(
    new Set([...(asA.data ?? []), ...(asB.data ?? [])].map((r) => String(r.id)))
  );
  if (matchIds.length > 0) {
    const now = new Date().toISOString();
    const { error: closeErr } = await db
      .from("inbox_items")
      .update({ state: "done", done_at: now })
      .eq("ref_type", "match")
      .in("ref_id", matchIds)
      .neq("state", "done");
    if (closeErr) fail("close profile match inbox items", closeErr.message);

    const { error: dmErr } = await db
      .from("inbox_items")
      .update({ dm_status: "skipped" })
      .eq("ref_type", "match")
      .in("ref_id", matchIds)
      .eq("dm_status", "pending");
    if (dmErr) console.error("[lfg-store] retire match DMs failed:", dmErr.message);
  }

  const { error } = await db.from("lfg_profiles").delete().eq("id", id);
  if (error) fail("delete LFG profile", error.message);
}

/** "owner" when the account owns a family, "member" for a confirmed active (non-waitlist) member, else null. */
export async function getFamilyRole(
  db: SteamFamDb,
  steamId64: string
): Promise<"owner" | "member" | null> {
  const { data, error } = await db
    .from("families")
    .select("id")
    .eq("owner_steam_id64", steamId64)
    .limit(1);
  if (error) fail("check family ownership", error.message);
  if ((data?.length ?? 0) > 0) return "owner";
  return (await isConfirmedFamilyMember(db, steamId64)) ? "member" : null;
}

interface MembershipRows {
  ownedIds: Set<string>;
  activeFamilyIds: string[];
  confirmedFamilyIds: Set<string>;
}

async function loadMembershipRows(db: SteamFamDb, steamId64: string): Promise<MembershipRows> {
  const [owned, member, confirmations] = await Promise.all([
    db.from("families").select("id").eq("owner_steam_id64", steamId64),
    db
      .from("family_members")
      .select("family_id")
      .eq("steam_id64", steamId64)
      .eq("is_waitlist", false),
    db.from("family_member_confirmations").select("family_id").eq("steam_id64", steamId64),
  ]);
  if (owned.error) fail("check family ownership", owned.error.message);
  if (member.error) fail("check family membership", member.error.message);
  if (confirmations.error) fail("check member confirmations", confirmations.error.message);
  return {
    ownedIds: new Set((owned.data ?? []).map((r: { id: unknown }) => String(r.id))),
    activeFamilyIds: [
      ...new Set((member.data ?? []).map((r: { family_id: unknown }) => String(r.family_id))),
    ],
    confirmedFamilyIds: new Set(
      (confirmations.data ?? []).map((r: { family_id: unknown }) => String(r.family_id))
    ),
  };
}

/**
 * True when the account owns a family, or holds an active (non-waitlist) seat it
 * confirmed through the invite link. Unconfirmed seats added by someone else never count.
 */
export async function isConfirmedFamilyMember(
  db: SteamFamDb,
  steamId64: string
): Promise<boolean> {
  const rows = await loadMembershipRows(db, steamId64);
  if (rows.ownedIds.size > 0) return true;
  return rows.activeFamilyIds.some((id) => rows.confirmedFamilyIds.has(id));
}

/** Active seats in families the account does not own and has not confirmed. */
export async function listUnconfirmedMemberships(
  db: SteamFamDb,
  steamId64: string
): Promise<Array<{ familyId: string; familyName: string }>> {
  const rows = await loadMembershipRows(db, steamId64);
  const ids = rows.activeFamilyIds.filter(
    (id) => !rows.ownedIds.has(id) && !rows.confirmedFamilyIds.has(id)
  );
  if (ids.length === 0) return [];
  const { data, error } = await db.from("families").select("id, name").in("id", ids);
  if (error) fail("load family names", error.message);
  return (data ?? []).map((r: { id: unknown; name: unknown }) => ({
    familyId: String(r.id),
    familyName: String(r.name ?? ""),
  }));
}

export async function setBelteezMembership(
  db: SteamFamDb,
  discordUserId: string,
  member: boolean
): Promise<void> {
  const { error } = await db
    .from("discord_links")
    .update({ belteez_member: member, belteez_checked_at: new Date().toISOString() })
    .eq("discord_user_id", discordUserId);
  if (error) fail("save BelTeez Studio membership", error.message);
}

export async function getDiscordLinkWithMembership(
  db: SteamFamDb,
  steamId64: string
): Promise<{
  discordUserId: string;
  discordUsername: string | null;
  belteezMember: boolean | null;
} | null> {
  const { data, error } = await db
    .from("discord_links")
    .select("discord_user_id, discord_username, belteez_member, updated_at")
    .eq("steam_id64", steamId64)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) fail("load Discord link", error.message);
  if (!data?.discord_user_id) return null;
  return {
    discordUserId: String(data.discord_user_id),
    discordUsername:
      typeof data.discord_username === "string" && data.discord_username.trim()
        ? data.discord_username.trim()
        : null,
    belteezMember:
      typeof data.belteez_member === "boolean" ? data.belteez_member : null,
  };
}
