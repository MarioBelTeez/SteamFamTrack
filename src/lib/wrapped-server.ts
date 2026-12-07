import type { NextRequest } from "next/server";
import { analyzeFamily } from "./analyzer";
import {
  canViewFamily,
  getSteamUserFromRequest,
  loadFamilyRecord,
} from "./family-access";
import {
  fetchMemberLibrariesLive,
  fetchSteamLevel,
  resolveSteamId64,
} from "./steam";
import { getSteamFamDb } from "./supabase";
import type { MemberLibrary, SavedFamilyData, SteamRegion } from "./types";
import {
  computeFamilyWrapped,
  computePlayerWrapped,
  isTouchedInYear,
  summarizeFamilyAchievements,
  summarizePlayerAchievements,
  WRAPPED_YEAR,
  type FamilyWrappedAchievements,
  type FamilyWrappedData,
  type PlayerWrappedAchievements,
  type PlayerWrappedData,
  type PlayerWrappedFamilySpotlight,
  type RawFamilyGameAchievementInput,
  type RawGameAchievementInput,
  verifyWrappedFamilyToken,
} from "./wrapped";

async function lookupPlayerFamilySpotlight(
  steamId64: string
): Promise<PlayerWrappedFamilySpotlight | null> {
  const db = getSteamFamDb();
  if (!db) return null;

  try {
    const { data: memberRows } = await db
      .from("family_members")
      .select("family_id, is_waitlist")
      .eq("steam_id64", steamId64)
      .eq("is_waitlist", false)
      .limit(1);

    const familyId = memberRows?.[0]?.family_id;
    if (!familyId) return null;

    const [{ data: family }, { count: activeCount }, { data: snapshots }] =
      await Promise.all([
        db
          .from("families")
          .select("id, name")
          .eq("id", familyId)
          .maybeSingle(),
        db
          .from("family_members")
          .select("id", { count: "exact", head: true })
          .eq("family_id", familyId)
          .eq("is_waitlist", false),
        db
          .from("monthly_snapshots")
          .select("unique_games_count, unique_catalog_value, member_breakdown")
          .eq("family_id", familyId)
          .order("snapshot_month", { ascending: false })
          .limit(1),
      ]);

    if (!family?.name) return null;

    const latest = snapshots?.[0];
    let playerSharePercent: number | null = null;
    if (Array.isArray(latest?.member_breakdown)) {
      const me = (
        latest.member_breakdown as Array<{
          steamId64?: string;
          sharePercent?: number;
        }>
      ).find((m) => m.steamId64 === steamId64);
      if (me && typeof me.sharePercent === "number") {
        playerSharePercent = Math.round(me.sharePercent * 10) / 10;
      }
    }

    return {
      familyName: String(family.name),
      memberCount: activeCount ?? 1,
      uniqueFamilyGames: Number(latest?.unique_games_count) || 0,
      familyCatalogValue: Number(latest?.unique_catalog_value) || 0,
      playerSharePercent,
    };
  } catch {
    return null;
  }
}

async function fetchGameAchievementsForWrapped(
  steamId64: string,
  appid: number,
  gameName: string,
  apiKey: string
): Promise<RawGameAchievementInput | null> {
  try {
    const playerUrl = `https://api.steampowered.com/ISteamUserStats/GetPlayerAchievements/v1/?key=${encodeURIComponent(
      apiKey
    )}&steamid=${encodeURIComponent(steamId64)}&appid=${appid}&l=english`;
    const globalUrl = `https://api.steampowered.com/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/?gameid=${appid}`;

    const [playerRes, globalRes] = await Promise.all([
      fetch(playerUrl, { signal: AbortSignal.timeout(4500) }),
      fetch(globalUrl, { signal: AbortSignal.timeout(4500) }),
    ]);

    if (!playerRes.ok) return null;
    const playerJson = (await playerRes.json()) as {
      playerstats?: {
        success?: boolean;
        achievements?: Array<{
          apiname?: string;
          achieved?: number;
          unlocktime?: number;
          name?: string;
          description?: string;
        }>;
      };
    };

    const rawList = playerJson?.playerstats?.achievements;
    if (!playerJson?.playerstats?.success || !Array.isArray(rawList) || !rawList.length) {
      return null;
    }

    const globalPercentages: Record<string, number> = {};
    if (globalRes.ok) {
      const globalJson = (await globalRes.json()) as {
        achievementpercentages?: {
          achievements?: Array<{ name?: string; percent?: number | string }>;
        };
      };
      for (const item of globalJson?.achievementpercentages?.achievements ?? []) {
        if (item.name) {
          const pct = Number(item.percent);
          if (Number.isFinite(pct)) {
            globalPercentages[item.name] = pct;
          }
        }
      }
    }

    return {
      appid,
      gameName,
      achievements: rawList
        .filter((a): a is typeof a & { apiname: string } => Boolean(a.apiname))
        .map((a) => ({
          apiname: a.apiname,
          achieved: Number(a.achieved) === 1 ? 1 : 0,
          unlocktime: Number(a.unlocktime) || 0,
          name: a.name,
          description: a.description,
        })),
      globalPercentages,
    };
  } catch {
    return null;
  }
}

async function fetchPlayerAchievementSummary(
  steamId64: string,
  games: Array<{
    appid: number;
    name: string;
    playtimeMinutes?: number;
    lastPlayedUnix?: number;
  }>,
  apiKey: string,
  year: number = WRAPPED_YEAR
): Promise<PlayerWrappedAchievements | null> {
  const touched = games
    .filter((g) => isTouchedInYear(g.lastPlayedUnix, year))
    .sort((a, b) => (b.playtimeMinutes ?? 0) - (a.playtimeMinutes ?? 0));
  const fallback = games
    .filter((g) => !isTouchedInYear(g.lastPlayedUnix, year) && (g.playtimeMinutes ?? 0) > 0)
    .sort((a, b) => (b.playtimeMinutes ?? 0) - (a.playtimeMinutes ?? 0));

  const targets = [...touched, ...fallback].slice(0, 8);
  if (!targets.length) return null;

  const settled = await Promise.allSettled(
    targets.map((g) =>
      fetchGameAchievementsForWrapped(steamId64, g.appid, g.name, apiKey)
    )
  );

  const inputs: RawGameAchievementInput[] = [];
  for (const res of settled) {
    if (res.status === "fulfilled" && res.value) {
      inputs.push(res.value);
    }
  }

  return summarizePlayerAchievements(inputs, year);
}

export async function fetchPlayerWrappedData(
  input: string,
  region: SteamRegion,
  apiKey: string
): Promise<PlayerWrappedData> {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new Error("Steam profile URL, vanity name, or SteamID64 is required.");
  }

  const steamId64 = await resolveSteamId64(trimmed, apiKey);

  const [steamLevel, { libraries, warnings }, familySpotlight] =
    await Promise.all([
      fetchSteamLevel(steamId64, apiKey),
      fetchMemberLibrariesLive(
        [{ id: "wrapped", name: trimmed, steamUrlOrId: steamId64 }],
        region,
        apiKey
      ),
      lookupPlayerFamilySpotlight(steamId64),
    ]);

  const lib = libraries[0];
  if (!lib) {
    throw new Error(
      warnings[0]?.reason ||
        `Could not load Steam library for ${steamId64}. Ensure Game details are Public.`
    );
  }

  const achievements = await fetchPlayerAchievementSummary(
    steamId64,
    lib.games,
    apiKey,
    WRAPPED_YEAR
  );

  return computePlayerWrapped(
    lib,
    region,
    steamLevel,
    familySpotlight,
    WRAPPED_YEAR,
    achievements
  );
}

export function canAccessWrappedFamily(
  req: NextRequest,
  family: SavedFamilyData
): boolean {
  const token = req.nextUrl.searchParams.get("token");
  if (verifyWrappedFamilyToken(token, family.slug)) {
    return true;
  }
  const user = getSteamUserFromRequest(req);
  if (!user) return false;
  return canViewFamily(family, user.steamId64);
}

export async function loadAuthorizedWrappedFamily(
  req: NextRequest,
  slug: string
): Promise<
  | { ok: true; family: SavedFamilyData }
  | { ok: false; status: number; message: string }
> {
  const db = getSteamFamDb();
  if (!db) {
    return {
      ok: false,
      status: 503,
      message: "Database is not configured on this server.",
    };
  }

  const user = getSteamUserFromRequest(req);
  const family = await loadFamilyRecord(
    db,
    { slug: slug.trim() },
    user?.steamId64
  );
  if (!family) {
    return { ok: false, status: 404, message: "Family group not found." };
  }

  if (!canAccessWrappedFamily(req, family)) {
    return {
      ok: false,
      status: 403,
      message:
        "Private family: sign in with a member's Steam account to generate Family Wrapped.",
    };
  }

  return { ok: true, family };
}

async function fetchFamilyAchievementSummary(
  libraries: MemberLibrary[],
  apiKey: string,
  year: number = WRAPPED_YEAR
): Promise<FamilyWrappedAchievements | null> {
  const tasks: Array<{
    steamId64: string;
    memberName: string;
    appid: number;
    gameName: string;
  }> = [];

  for (const lib of libraries) {
    const memberName = lib.member.name || lib.personaName;
    const touched = lib.games
      .filter((g) => isTouchedInYear(g.lastPlayedUnix, year))
      .sort((a, b) => (b.playtimeMinutes ?? 0) - (a.playtimeMinutes ?? 0));
    const fallback = lib.games
      .filter(
        (g) =>
          !isTouchedInYear(g.lastPlayedUnix, year) &&
          (g.playtimeMinutes ?? 0) > 0
      )
      .sort((a, b) => (b.playtimeMinutes ?? 0) - (a.playtimeMinutes ?? 0));

    for (const g of [...touched, ...fallback].slice(0, 2)) {
      tasks.push({
        steamId64: lib.steamId64,
        memberName,
        appid: g.appid,
        gameName: g.name,
      });
    }
  }

  const capped = tasks.slice(0, 10);
  if (!capped.length) return null;

  const settled = await Promise.allSettled(
    capped.map(async (t) => {
      const raw = await fetchGameAchievementsForWrapped(
        t.steamId64,
        t.appid,
        t.gameName,
        apiKey
      );
      if (!raw) return null;
      return { ...raw, memberName: t.memberName } satisfies RawFamilyGameAchievementInput;
    })
  );

  const inputs: RawFamilyGameAchievementInput[] = [];
  for (const res of settled) {
    if (res.status === "fulfilled" && res.value) {
      inputs.push(res.value);
    }
  }

  return summarizeFamilyAchievements(inputs, year);
}

export async function buildFamilyWrappedFromRecord(
  family: SavedFamilyData,
  regionOverride: SteamRegion | null,
  apiKey: string
): Promise<FamilyWrappedData> {
  const region = regionOverride ?? family.region;
  if (family.members.length === 0) {
    throw new Error("This family has no active members yet.");
  }

  const { libraries, warnings } = await fetchMemberLibrariesLive(
    family.members,
    region,
    apiKey
  );

  if (libraries.length === 0) {
    throw new Error(
      warnings[0]?.reason ||
        "Could not load any public Steam libraries for this family."
    );
  }

  const [analysis, achievements] = await Promise.all([
    Promise.resolve(analyzeFamily(libraries, region, false)),
    fetchFamilyAchievementSummary(libraries, apiKey, WRAPPED_YEAR),
  ]);

  return computeFamilyWrapped({
    slug: family.slug,
    familyName: family.name,
    region,
    libraries,
    analysis,
    achievements,
  });
}

export async function fetchAdHocFamilyWrappedData(params: {
  memberInputs: string[];
  familyName?: string | null;
  region: SteamRegion;
  apiKey: string;
}): Promise<{
  wrapped: FamilyWrappedData;
  warnings: Array<{ steamInput: string; reason: string }>;
}> {
  const cleaned = Array.from(
    new Set(
      params.memberInputs
        .map((m) => m.trim())
        .filter((m) => m.length > 0)
    )
  ).slice(0, 6);

  if (cleaned.length < 2) {
    throw new Error(
      "Add at least 2 Steam profiles (up to 6) to generate a Steam Family Wrapped."
    );
  }

  const memberRecords = cleaned.map((steamUrlOrId, idx) => ({
    id: `adhoc-${idx}`,
    name: "",
    steamUrlOrId,
  }));

  const { libraries, warnings } = await fetchMemberLibrariesLive(
    memberRecords,
    params.region,
    params.apiKey
  );

  // Deduplicate by resolved SteamID64 (in case someone pasted both vanity URL and SteamID64)
  const seenSteam = new Set<string>();
  const uniqueLibs: MemberLibrary[] = [];
  for (const lib of libraries) {
    if (seenSteam.has(lib.steamId64)) continue;
    seenSteam.add(lib.steamId64);
    uniqueLibs.push({
      ...lib,
      member: {
        ...lib.member,
        name: lib.member.name || lib.personaName,
      },
    });
  }

  if (uniqueLibs.length < 2) {
    const firstWarn = warnings[0]?.reason;
    throw new Error(
      firstWarn
        ? `Need at least 2 public Steam libraries (${uniqueLibs.length} loaded). ${firstWarn}`
        : "Need at least 2 distinct public Steam profiles (ensure Game details are set to Public)."
    );
  }

  const [analysis, achievements] = await Promise.all([
    Promise.resolve(analyzeFamily(uniqueLibs, params.region, false)),
    fetchFamilyAchievementSummary(uniqueLibs, params.apiKey, WRAPPED_YEAR),
  ]);

  const customName = (params.familyName || "").trim().slice(0, 42);
  const resolvedName =
    customName || `${uniqueLibs[0].personaName}'s Family`;

  const wrapped = computeFamilyWrapped({
    slug: "adhoc",
    adHocSteamIds: uniqueLibs.map((l) => l.steamId64),
    familyName: resolvedName,
    region: params.region,
    libraries: uniqueLibs,
    analysis,
    achievements,
  });

  return {
    wrapped,
    warnings: warnings.map((w) => ({
      steamInput: w.steamInput,
      reason: w.reason,
    })),
  };
}
