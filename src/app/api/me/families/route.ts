import { after, NextRequest, NextResponse } from "next/server";
import { regionForCountry } from "@/lib/country-region";
import { getDiscordLinkBySteamId } from "@/lib/discord-links";
import { getSteamUserFromRequest, loadFamilyRecord } from "@/lib/family-access";
import { recordSignIn } from "@/lib/sign-ins";
import { getSteamFamDb } from "@/lib/supabase";
import { isValidThemeId, type ThemeId } from "@/lib/themes";
import {
  STEAM_REGIONS,
  type SavedFamilyData,
  type SteamRegion,
} from "@/lib/types";

export async function GET(req: NextRequest) {
  const discordOAuthConfigured = Boolean(
    process.env.DISCORD_CLIENT_SECRET?.trim()
  );
  const suggestedRegion = regionForCountry(
    req.headers.get("x-vercel-ip-country") ?? req.headers.get("cf-ipcountry")
  );
  const user = getSteamUserFromRequest(req);
  if (!user) {
    return NextResponse.json(
      {
        user: null,
        discordLink: null,
        discordOAuthConfigured,
        preferredRegion: null,
        suggestedRegion,
        preferredTheme: null,
        activeFamily: null,
        waitlistedIn: [],
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }

  const db = getSteamFamDb();
  if (!db) {
    return NextResponse.json(
      { error: "Database is not configured on this server." },
      { status: 503 }
    );
  }
  // Covers everyone who signed in before sign-ins were remembered. Not inside Discord: a session
  // there comes from the account's link, and old links were never checked with Steam.
  if (!/\bdiscordsays\.com/.test(`${req.headers.get("referer")} ${req.headers.get("origin")}`)) {
    after(() => recordSignIn(db, user.steamId64));
  }

  const [
    { data: ownedRows, error: ownedErr },
    { data: memberRows, error: memErr },
    { data: prefRow },
    discordLink,
  ] = await Promise.all([
    db
      .from("families")
      .select("id")
      .eq("owner_steam_id64", user.steamId64),
    db
      .from("family_members")
      .select("family_id, is_waitlist")
      .eq("steam_id64", user.steamId64),
    db
      .from("steam_preferences")
      .select("preferred_region, preferred_theme")
      .eq("steam_id64", user.steamId64)
      .maybeSingle(),
    getDiscordLinkBySteamId(db, user.steamId64),
  ]);

  const preferredRegion: SteamRegion | null =
    typeof prefRow?.preferred_region === "string" &&
    prefRow.preferred_region in STEAM_REGIONS
      ? (prefRow.preferred_region as SteamRegion)
      : null;

  const preferredTheme: ThemeId | null = isValidThemeId(
    prefRow?.preferred_theme
  )
    ? prefRow.preferred_theme
    : null;

  if (ownedErr || memErr) {
    return NextResponse.json(
      { error: ownedErr?.message ?? memErr?.message ?? "Failed to load families." },
      { status: 500 }
    );
  }

  const activeFamilyId: string | undefined =
    ownedRows?.[0]?.id ??
    memberRows?.find((m) => !m.is_waitlist)?.family_id;

  const activeFamily = activeFamilyId
    ? await loadFamilyRecord(db, { id: activeFamilyId }, user.steamId64)
    : null;

  const waitlistFamilyIds = Array.from(
    new Set(
      (memberRows ?? [])
        .filter(
          (m) => Boolean(m.is_waitlist) && m.family_id !== activeFamily?.id
        )
        .map((m) => m.family_id as string)
    )
  );

  const waitlistedResults = await Promise.all(
    waitlistFamilyIds.map((id) => loadFamilyRecord(db, { id }, user.steamId64))
  );
  const waitlistedIn = waitlistedResults.filter(
    (f): f is SavedFamilyData => f !== null
  );

  return NextResponse.json(
    {
      user,
      discordLink,
      discordOAuthConfigured,
      preferredRegion,
      suggestedRegion,
      preferredTheme,
      activeFamily,
      waitlistedIn,
    },
    {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    }
  );
}
