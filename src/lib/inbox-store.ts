import type { SteamFamDb } from "./family-access";
import {
  filterRelevantItems,
  orientCard,
  type InboxItemType,
  type InboxItemView,
  type InboxState,
  type MatchGainSummary,
} from "./inbox";
import type { OpenSeat } from "./lfg";
import { familyPageState, type FamilyPageChoice } from "./family-page";
import { lookupAppInfo, type AppInfo } from "./lfg-games";
import type { Side } from "./lfg-match";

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

async function createMatchPairItems(
  db: SteamFamDb,
  type: "match_offer" | "match_revealed",
  matchId: string,
  recipients: [string, string]
): Promise<void> {
  for (const steamId64 of Array.from(new Set(recipients))) {
    const { error } = await db.from("inbox_items").insert({
      recipient_steam_id64: steamId64,
      type,
      ref_type: "match",
      ref_id: matchId,
    });
    if (error && error.code !== "23505") fail(`create ${type} items`, error.message);
  }
}

export async function createMatchItems(
  db: SteamFamDb,
  matchId: string,
  recipients: [string, string]
): Promise<void> {
  await createMatchPairItems(db, "match_offer", matchId, recipients);
}

export async function createRevealItems(
  db: SteamFamDb,
  matchId: string,
  recipients: [string, string]
): Promise<void> {
  await createMatchPairItems(db, "match_revealed", matchId, recipients);
}

export async function closeMatchItems(
  db: SteamFamDb,
  matchId: string
): Promise<void> {
  const now = new Date().toISOString();
  const { error } = await db
    .from("inbox_items")
    .update({ state: "done", done_at: now })
    .eq("ref_type", "match")
    .eq("ref_id", matchId)
    .eq("type", "match_offer")
    .neq("state", "done");
  if (error) fail("close match inbox items", error.message);

  const { error: dmErr } = await db
    .from("inbox_items")
    .update({ dm_status: "skipped" })
    .eq("ref_type", "match")
    .eq("ref_id", matchId)
    .eq("type", "match_offer")
    .eq("dm_status", "pending");
  if (dmErr) console.error("[inbox] retire match DMs failed:", dmErr.message);
}

export async function closeCallerMatchOffer(
  db: SteamFamDb,
  steamId64: string,
  matchId: string
): Promise<void> {
  const { error } = await db
    .from("inbox_items")
    .update({ state: "done", done_at: new Date().toISOString() })
    .eq("recipient_steam_id64", steamId64)
    .eq("ref_type", "match")
    .eq("ref_id", matchId)
    .eq("type", "match_offer")
    .neq("state", "done");
  if (error) fail("close caller match offer", error.message);
  await retireUndeliveredDms(db, steamId64);
}

export async function closeCallerStaleMatchItems(
  db: SteamFamDb,
  steamId64: string,
  matchId: string
): Promise<void> {
  const { error } = await db
    .from("inbox_items")
    .update({ state: "done", done_at: new Date().toISOString() })
    .eq("recipient_steam_id64", steamId64)
    .eq("ref_type", "match")
    .eq("ref_id", matchId)
    .neq("state", "done");
  if (error) fail("close stale caller match items", error.message);
  await retireUndeliveredDms(db, steamId64);
}

interface RawInboxRow {
  id: string;
  type: InboxItemType;
  state: InboxState;
  createdAt: string;
  refId: string;
}

interface RawGain {
  count: number;
  appids: number[];
}

function parseGain(v: unknown): RawGain {
  if (!v || typeof v !== "object") return { count: 0, appids: [] };
  const obj = v as { count?: unknown; appids?: unknown };
  const appids = Array.isArray(obj.appids)
    ? obj.appids.filter((n): n is number => typeof n === "number" && Number.isInteger(n))
    : [];
  const count = typeof obj.count === "number" ? obj.count : appids.length;
  return { count, appids };
}

function toGainSummary(gain: RawGain, info: Map<number, AppInfo>): MatchGainSummary {
  const examples: string[] = [];
  for (const appid of gain.appids) {
    const name = info.get(appid)?.name;
    if (name) examples.push(name);
    if (examples.length >= 5) break;
  }
  return { count: gain.count, examples };
}

async function closeStaleIds(
  db: SteamFamDb,
  steamId64: string,
  ids: string[]
): Promise<void> {
  if (ids.length === 0) return;
  const { error } = await db
    .from("inbox_items")
    .update({ state: "done", done_at: new Date().toISOString() })
    .eq("recipient_steam_id64", steamId64)
    .in("id", ids);
  if (error) fail("close stale inbox items", error.message);
  await retireUndeliveredDms(db, steamId64);
}

/**
 * Open items for the recipient, newest first. Stale items (waitlist removed,
 * replacement stopped, or match no longer open) are closed and left out.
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

  const rows: RawInboxRow[] = (data ?? []).map(
    (r: { id: unknown; type: unknown; state: unknown; created_at: unknown; ref_id: unknown }) => ({
      id: String(r.id),
      type: r.type as InboxItemType,
      state: r.state as InboxState,
      createdAt: String(r.created_at),
      refId: String(r.ref_id),
    })
  );
  if (rows.length === 0) return [];

  const familyItems = rows.filter(
    (r) => r.type === "waitlist_added" || r.type === "replacement_notice"
  );
  const matchItems = rows.filter(
    (r) => r.type === "match_offer" || r.type === "match_revealed"
  );

  const staleIds: string[] = [];
  const views: InboxItemView[] = [];

  if (familyItems.length > 0) {
    const famRows = familyItems.map((r) => ({ ...r, familyId: r.refId }));
    const familyIds = Array.from(new Set(famRows.map((r) => r.familyId)));
    const noticeFamilyIds = Array.from(
      new Set(famRows.filter((r) => r.type === "replacement_notice").map((r) => r.familyId))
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
            // Older rows carry one member in the single column; newer ones list all in the array.
            .or(`replace_member_steam_id64.eq.${steamId64},replace_member_steam_ids.cs.{${steamId64}}`)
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

    const waitlistRows = famRows.filter((r) => r.type === "waitlist_added");
    const noticeRows = famRows.filter((r) => r.type === "replacement_notice");
    const fromWaitlist = filterRelevantItems(waitlistRows, waitlisted);
    const fromNotices = filterRelevantItems(noticeRows, replacing);

    for (const s of [...fromWaitlist.stale, ...fromNotices.stale]) {
      staleIds.push(s.id);
    }
    for (const item of [...fromWaitlist.keep, ...fromNotices.keep]) {
      if (!names.has(item.familyId)) {
        staleIds.push(item.id);
        continue;
      }
      views.push({
        id: item.id,
        type: item.type as "waitlist_added" | "replacement_notice",
        state: item.state,
        createdAt: item.createdAt,
        family: { id: item.familyId, name: names.get(item.familyId) ?? "" },
      });
    }
  }

  const pageItems = rows.filter((r) => r.type === "family_public");
  if (pageItems.length > 0) {
    const ids = pageItems.map((r) => r.refId);
    const [familiesRes, hiddenRes] = await Promise.all([
      db.from("families").select("id, name, slug, owner_steam_id64, page").in("id", ids),
      db.from("leaderboard_hidden").select("subject_id").eq("kind", "family").in("subject_id", ids),
    ]);
    if (familiesRes.error) fail("load inbox family pages", familiesRes.error.message);
    if (hiddenRes.error) fail("load inbox hidden families", hiddenRes.error.message);
    const hidden = new Set((hiddenRes.data ?? []).map((h) => String(h.subject_id)));
    const byId = new Map((familiesRes.data ?? []).map((f) => [String(f.id), f]));
    for (const item of pageItems) {
      const family = byId.get(item.refId);
      const page = family
        ? familyPageState({
            owned: Boolean(family.owner_steam_id64),
            choice: family.page as FamilyPageChoice,
            hidden: hidden.has(item.refId),
          })
        : "private";
      // Deleted, or its owner already keeps it private: nothing left to tell.
      if (!family || page === "private") {
        staleIds.push(item.id);
        continue;
      }
      views.push({
        id: item.id,
        type: "family_public",
        state: item.state,
        createdAt: item.createdAt,
        family: {
          id: item.refId,
          name: String(family.name ?? ""),
          slug: String(family.slug),
          isOwner: family.owner_steam_id64 === steamId64,
          isOpen: page === "open",
        },
      });
    }
  }

  if (matchItems.length > 0) {
    const matchIds = Array.from(new Set(matchItems.map((r) => r.refId)));
    const { data: matchData, error: mErr } = await db
      .from("lfg_matches")
      .select("id, a_profile_id, b_profile_id, a_gains, b_gains, status, a_response, b_response")
      .in("id", matchIds);
    if (mErr) fail("load inbox matches", mErr.message);

    const matchById = new Map<string, Record<string, unknown>>();
    const profileIds = new Set<string>();
    for (const m of matchData ?? []) {
      const id = String(m.id);
      matchById.set(id, m as Record<string, unknown>);
      profileIds.add(String(m.a_profile_id));
      profileIds.add(String(m.b_profile_id));
    }

    const profileById = new Map<string, Record<string, unknown>>();
    const familyIds = new Set<string>();
    if (profileIds.size > 0) {
      const { data: pData, error: pErr } = await db
        .from("lfg_profiles")
        .select("id, kind, steam_id64, family_id, discord_user_id, country, open_seats, status")
        .in("id", Array.from(profileIds));
      if (pErr) fail("load inbox match profiles", pErr.message);
      for (const p of pData ?? []) {
        profileById.set(String(p.id), p as Record<string, unknown>);
        if (typeof p.family_id === "string") familyIds.add(p.family_id);
      }
    }

    const ownerByFamilyId = new Map<string, string>();
    if (familyIds.size > 0) {
      const { data: famData, error: famErr } = await db
        .from("families")
        .select("id, owner_steam_id64")
        .in("id", Array.from(familyIds));
      if (famErr) fail("load inbox match owners", famErr.message);
      for (const f of famData ?? []) {
        if (typeof f.owner_steam_id64 === "string") {
          ownerByFamilyId.set(String(f.id), f.owner_steam_id64);
        }
      }
    }

    const contactOf = (p: Record<string, unknown> | undefined): string | null => {
      if (!p) return null;
      if (p.kind === "solo") return typeof p.steam_id64 === "string" ? p.steam_id64 : null;
      return typeof p.family_id === "string" ? ownerByFamilyId.get(p.family_id) ?? null : null;
    };

    // Collect appids for match_offer examples + discord user ids for match_revealed
    const exampleAppids: number[] = [];
    const revealDiscordIds: string[] = [];
    interface ResolvedMatchItem {
      row: RawInboxRow;
      match: Record<string, unknown>;
      viewerSide: Side;
      viewerProfile: Record<string, unknown>;
      otherProfile: Record<string, unknown>;
      otherContact: string;
    }
    const resolved: ResolvedMatchItem[] = [];

    for (const row of matchItems) {
      const match = matchById.get(row.refId);
      if (!match) {
        staleIds.push(row.id);
        continue;
      }
      const aProf = profileById.get(String(match.a_profile_id));
      const bProf = profileById.get(String(match.b_profile_id));
      const aContact = contactOf(aProf);
      const bContact = contactOf(bProf);
      if (!aProf || !bProf || !aContact || !bContact) {
        staleIds.push(row.id);
        continue;
      }
      const viewerSide: Side | null =
        aContact === steamId64 ? "a" : bContact === steamId64 ? "b" : null;
      if (!viewerSide) {
        staleIds.push(row.id);
        continue;
      }

      if (row.type === "match_offer") {
        if (match.status !== "notified") {
          staleIds.push(row.id);
          continue;
        }
        const ownResp = viewerSide === "a" ? match.a_response : match.b_response;
        if (ownResp !== null) {
          // Viewer already answered; close any lingering offer item and skip pending DM.
          staleIds.push(row.id);
          continue;
        }
        const ownGain = parseGain(viewerSide === "a" ? match.a_gains : match.b_gains);
        exampleAppids.push(...ownGain.appids.slice(0, 10));
      } else if (row.type === "match_revealed") {
        if (match.status !== "matched") {
          staleIds.push(row.id);
          continue;
        }
        const otherProf = viewerSide === "a" ? bProf : aProf;
        if (typeof otherProf.discord_user_id === "string") {
          revealDiscordIds.push(otherProf.discord_user_id);
        }
      }

      resolved.push({
        row,
        match,
        viewerSide,
        viewerProfile: viewerSide === "a" ? aProf : bProf,
        otherProfile: viewerSide === "a" ? bProf : aProf,
        otherContact: viewerSide === "a" ? bContact : aContact,
      });
    }

    const [appInfo, discordRes] = await Promise.all([
      exampleAppids.length > 0
        ? lookupAppInfo(db, exampleAppids, { requireName: true })
        : Promise.resolve(new Map<number, AppInfo>()),
      revealDiscordIds.length > 0
        ? db
            .from("discord_links")
            .select("discord_user_id, discord_username")
            .in("discord_user_id", Array.from(new Set(revealDiscordIds)))
        : Promise.resolve({
            data: [] as Array<{ discord_user_id: unknown; discord_username: unknown }>,
            error: null,
          }),
    ]);
    if (discordRes.error) fail("load match Discord usernames", discordRes.error.message);

    const discordByUserId = new Map<string, string | null>();
    for (const d of discordRes.data ?? []) {
      const uid = String(d.discord_user_id);
      const uname =
        typeof d.discord_username === "string" && d.discord_username.trim().length > 0
          ? d.discord_username.trim()
          : null;
      if (!discordByUserId.has(uid) || uname) discordByUserId.set(uid, uname);
    }

    for (const item of resolved) {
      if (item.row.type === "match_offer") {
        const aSummary = toGainSummary(parseGain(item.match.a_gains), appInfo);
        const bSummary = toGainSummary(parseGain(item.match.b_gains), appInfo);
        const oriented = orientCard(item.viewerSide, aSummary, bSummary);
        const otherKind = item.otherProfile.kind === "family" ? "family" : "solo";
        const seats =
          otherKind === "family" && Array.isArray(item.otherProfile.open_seats)
            ? (item.otherProfile.open_seats as OpenSeat[])
            : null;
        views.push({
          id: item.row.id,
          type: "match_offer",
          state: item.row.state,
          createdAt: item.row.createdAt,
          match: {
            id: String(item.match.id),
            country: String(item.otherProfile.country ?? ""),
            otherKind,
            seats,
            youGain: oriented.youGain,
            theyGain: oriented.theyGain,
          },
        });
      } else {
        const otherDiscordId = String(item.otherProfile.discord_user_id ?? "");
        views.push({
          id: item.row.id,
          type: "match_revealed",
          state: item.row.state,
          createdAt: item.row.createdAt,
          match: {
            id: String(item.match.id),
            country: String(item.otherProfile.country ?? ""),
            contactDiscord: discordByUserId.get(otherDiscordId) ?? null,
            steamProfileUrl: `https://steamcommunity.com/profiles/${item.otherContact}`,
            canResume:
              item.viewerProfile.kind === "solo" &&
              item.viewerProfile.status === "paused",
          },
        });
      }
    }
  }

  await closeStaleIds(db, steamId64, staleIds);
  views.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return views;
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
