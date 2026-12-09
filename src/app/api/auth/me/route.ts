import { NextRequest, NextResponse } from "next/server";
import { getDiscordLinkBySteamId } from "@/lib/discord-links";
import { STEAM_SESSION_COOKIE, verifySteamSession } from "@/lib/steam-auth";
import { getSteamFamDb } from "@/lib/supabase";

export async function GET(req: NextRequest) {
  const token = req.cookies.get(STEAM_SESSION_COOKIE)?.value;
  const user = verifySteamSession(token);
  const discordOAuthConfigured = Boolean(
    process.env.DISCORD_CLIENT_SECRET?.trim()
  );

  let discordLink = null;
  if (user) {
    const db = getSteamFamDb();
    if (db) {
      discordLink = await getDiscordLinkBySteamId(db, user.steamId64);
    }
  }

  return NextResponse.json(
    { user, discordLink, discordOAuthConfigured },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
