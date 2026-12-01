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
import type { SavedFamilyData, SteamRegion } from "./types";
import {
  computeFamilyWrapped,
  computePlayerWrapped,
  type FamilyWrappedData,
  type PlayerWrappedData,
  type PlayerWrappedFamilySpotlight,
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

  return computePlayerWrapped(lib, region, steamLevel, familySpotlight);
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

  const analysis = analyzeFamily(libraries, region, false);
  return computeFamilyWrapped({
    slug: family.slug,
    familyName: family.name,
    region,
    libraries,
    analysis,
  });
}
