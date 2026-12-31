import type { NextRequest } from "next/server";
import { connectFailedPage, connectedPage, expiredLinkPage } from "@/lib/discord-link-page";
import { upsertDiscordSteamLink } from "@/lib/discord-links";
import { getSteamUserFromRequest } from "@/lib/family-access";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { getPublicOrigin, verifyDiscordLinkToken } from "@/lib/steam-auth";
import { getSteamFamDb } from "@/lib/supabase";

/**
 * Someone signed in with Steam said "yes" to the Discord account they were shown. Without that
 * question, sending your own /link address to a friend would tie their Steam to your Discord.
 */
export async function POST(req: NextRequest) {
  // Only from our own page: another site can't press the button for them.
  if (req.headers.get("origin") !== getPublicOrigin(req)) return expiredLinkPage();
  if (!checkRateLimit(`discord-connect:${getClientIp(req.headers)}`, 20, 60_000).allowed) {
    return connectFailedPage();
  }
  const token = (await req.formData().catch(() => null))?.get("token");
  const discord = typeof token === "string" ? verifyDiscordLinkToken(token) : null;
  const user = getSteamUserFromRequest(req);
  if (!discord || !user) return expiredLinkPage();

  const db = getSteamFamDb();
  if (!db) return connectFailedPage();
  const { error } = await upsertDiscordSteamLink(db, {
    discordUserId: discord.discordUserId,
    discordUsername: discord.discordUsername,
    steamId64: user.steamId64,
    steamInput: user.profileUrl,
  });
  if (error) {
    console.error("Connecting Discord failed:", error);
    return connectFailedPage();
  }
  return connectedPage(user.personaName, discord.discordUsername);
}
