import type { SteamFamDb } from "./family-access";
import type { LfgSeeking, OpenSeat } from "./lfg";
import type { MatchProfile, MatchStatus, Response, Side } from "./lfg-match";

export interface ActiveMatchProfile extends MatchProfile {
  contactSteamId64: string;
  discordUserId: string;
}

export interface SideInfo {
  profileId: string;
  kind: "solo" | "family";
  contactSteamId64: string;
  discordUserId: string;
}

function fail(action: string, message: string): never {
  throw new Error(`Failed to ${action}: ${message}`);
}

function toIntArray(v: unknown): number[] {
  if (!Array.isArray(v)) return [];
  return v.filter((n): n is number => typeof n === "number" && Number.isInteger(n));
}

export async function loadActiveProfiles(
  db: SteamFamDb
): Promise<ActiveMatchProfile[]> {
  const { data, error } = await db
    .from("lfg_profiles")
    .select(
      "id, kind, steam_id64, family_id, discord_user_id, country, seeking, open_seats, owned_appids, wishlist_appids, status"
    )
    .eq("status", "active");
  if (error) fail("load active LFG profiles", error.message);

  const rows = (data ?? []) as Array<Record<string, unknown>>;
  const familyIds = rows
    .filter((r) => r.kind === "family" && typeof r.family_id === "string")
    .map((r) => String(r.family_id));

  const ownerByFamilyId = new Map<string, string>();
  if (familyIds.length > 0) {
    const { data: famData, error: famErr } = await db
      .from("families")
      .select("id, owner_steam_id64")
      .in("id", Array.from(new Set(familyIds)));
    if (famErr) fail("load family owners", famErr.message);
    for (const f of famData ?? []) {
      if (typeof f.owner_steam_id64 === "string") {
        ownerByFamilyId.set(String(f.id), f.owner_steam_id64);
      }
    }
  }

  const out: ActiveMatchProfile[] = [];
  for (const r of rows) {
    const kind = r.kind === "family" ? "family" : "solo";
    const contactSteamId64 =
      kind === "solo"
        ? typeof r.steam_id64 === "string"
          ? r.steam_id64
          : null
        : typeof r.family_id === "string"
          ? ownerByFamilyId.get(r.family_id) ?? null
          : null;
    if (!contactSteamId64) continue;

    out.push({
      id: String(r.id),
      kind,
      country: String(r.country),
      status: "active",
      seeking: (r.seeking as LfgSeeking | null) ?? null,
      openSeats: Array.isArray(r.open_seats) ? (r.open_seats as OpenSeat[]) : null,
      ownedAppids: toIntArray(r.owned_appids),
      wishlistAppids: toIntArray(r.wishlist_appids),
      contactSteamId64,
      discordUserId: String(r.discord_user_id),
    });
  }
  return out;
}

export async function loadPairKeys(db: SteamFamDb): Promise<Set<string>> {
  const { data, error } = await db
    .from("lfg_matches")
    .select("a_profile_id, b_profile_id");
  if (error) fail("load match pairs", error.message);

  const keys = new Set<string>();
  for (const r of data ?? []) {
    keys.add(`${String(r.a_profile_id)}:${String(r.b_profile_id)}`);
  }
  return keys;
}

function bump(map: Map<string, number>, key: string): void {
  map.set(key, (map.get(key) ?? 0) + 1);
}

export async function loadMatchLoad(db: SteamFamDb): Promise<{
  openCount: Map<string, number>;
  createdToday: Map<string, number>;
}> {
  const todayUtc = new Date().toISOString().slice(0, 10);
  const startOfDayIso = `${todayUtc}T00:00:00.000Z`;

  const [openRes, todayRes] = await Promise.all([
    db
      .from("lfg_matches")
      .select("a_profile_id, b_profile_id")
      .eq("status", "notified"),
    db
      .from("lfg_matches")
      .select("a_profile_id, b_profile_id")
      .gte("created_at", startOfDayIso),
  ]);

  if (openRes.error) fail("load open matches", openRes.error.message);
  if (todayRes.error) fail("load today matches", todayRes.error.message);

  const openCount = new Map<string, number>();
  for (const r of openRes.data ?? []) {
    bump(openCount, String(r.a_profile_id));
    bump(openCount, String(r.b_profile_id));
  }

  const createdToday = new Map<string, number>();
  for (const r of todayRes.data ?? []) {
    bump(createdToday, String(r.a_profile_id));
    bump(createdToday, String(r.b_profile_id));
  }

  return { openCount, createdToday };
}

export async function insertMatch(
  db: SteamFamDb,
  m: {
    aId: string;
    bId: string;
    score: number;
    aGains: { count: number; appids: number[] };
    bGains: { count: number; appids: number[] };
  }
): Promise<string | null> {
  const now = new Date().toISOString();
  const { data, error } = await db
    .from("lfg_matches")
    .insert({
      a_profile_id: m.aId,
      b_profile_id: m.bId,
      score: m.score,
      a_gains: m.aGains,
      b_gains: m.bGains,
      status: "notified",
      a_notified_at: now,
      b_notified_at: now,
    })
    .select("id")
    .single();

  if (error) {
    if (error.code === "23505") return null;
    fail("insert match", error.message);
  }
  return data ? String(data.id) : null;
}

async function resolveSideInfo(
  db: SteamFamDb,
  profile: Record<string, unknown> | undefined
): Promise<SideInfo | null> {
  if (!profile) return null;
  const kind = profile.kind === "family" ? "family" : "solo";
  let contactSteamId64: string | null = null;
  if (kind === "solo") {
    contactSteamId64 =
      typeof profile.steam_id64 === "string" ? profile.steam_id64 : null;
  } else if (typeof profile.family_id === "string") {
    const { data, error } = await db
      .from("families")
      .select("owner_steam_id64")
      .eq("id", profile.family_id)
      .maybeSingle();
    if (error) fail("load match family owner", error.message);
    contactSteamId64 =
      typeof data?.owner_steam_id64 === "string" ? data.owner_steam_id64 : null;
  }
  if (!contactSteamId64) return null;
  return {
    profileId: String(profile.id),
    kind,
    contactSteamId64,
    discordUserId: String(profile.discord_user_id),
  };
}

export async function loadMatchForResponse(
  db: SteamFamDb,
  matchId: string
): Promise<{
  id: string;
  status: MatchStatus;
  aResponse: Response | null;
  bResponse: Response | null;
  a: SideInfo;
  b: SideInfo;
} | null> {
  const { data: match, error } = await db
    .from("lfg_matches")
    .select("id, a_profile_id, b_profile_id, status, a_response, b_response")
    .eq("id", matchId)
    .maybeSingle();
  if (error) fail("load match", error.message);
  if (!match) return null;

  const { data: profiles, error: pErr } = await db
    .from("lfg_profiles")
    .select("id, kind, steam_id64, family_id, discord_user_id")
    .in("id", [String(match.a_profile_id), String(match.b_profile_id)]);
  if (pErr) fail("load match profiles", pErr.message);

  const byId = new Map<string, Record<string, unknown>>();
  for (const p of profiles ?? []) {
    byId.set(String(p.id), p as Record<string, unknown>);
  }

  const [a, b] = await Promise.all([
    resolveSideInfo(db, byId.get(String(match.a_profile_id))),
    resolveSideInfo(db, byId.get(String(match.b_profile_id))),
  ]);
  if (!a || !b) return null;

  return {
    id: String(match.id),
    status: match.status as MatchStatus,
    aResponse: (match.a_response as Response | null) ?? null,
    bResponse: (match.b_response as Response | null) ?? null,
    a,
    b,
  };
}

export async function recordResponse(
  db: SteamFamDb,
  matchId: string,
  side: Side,
  response: Response
): Promise<boolean> {
  const col = side === "a" ? "a_response" : "b_response";
  const { data, error } = await db
    .from("lfg_matches")
    .update({ [col]: response, updated_at: new Date().toISOString() })
    .eq("id", matchId)
    .eq("status", "notified")
    .is(col, null)
    .select("id");
  if (error) fail("record match response", error.message);
  return (data?.length ?? 0) > 0;
}

export async function finalizeMatch(
  db: SteamFamDb,
  matchId: string,
  next: "matched" | "passed"
): Promise<boolean> {
  const { data, error } = await db
    .from("lfg_matches")
    .update({ status: next, updated_at: new Date().toISOString() })
    .eq("id", matchId)
    .eq("status", "notified")
    .select("id");
  if (error) fail("finalize match", error.message);
  return (data?.length ?? 0) > 0;
}

export async function expireOldMatches(
  db: SteamFamDb,
  olderThanIso: string
): Promise<string[]> {
  const { data, error } = await db
    .from("lfg_matches")
    .update({ status: "expired", updated_at: new Date().toISOString() })
    .eq("status", "notified")
    .lt("created_at", olderThanIso)
    .select("id");
  if (error) fail("expire old matches", error.message);
  return (data ?? []).map((r) => String(r.id));
}
