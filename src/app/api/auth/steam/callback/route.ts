import { after, NextRequest, NextResponse } from "next/server";
import {
  DISCORD_LINK_COOKIE,
  connectFailedPage,
  discordLinkPage,
  expiredLinkPage,
} from "@/lib/discord-link-page";
import { upsertDiscordSteamLink } from "@/lib/discord-links";
import {
  STEAM_SESSION_COOKIE,
  buildSteamSessionCookieOptions,
  fetchSteamUserProfile,
  getPublicOrigin,
  sanitizeReturnTo,
  signSteamSession,
  verifyDiscordLinkToken,
  verifySteamOpenIdCallback,
} from "@/lib/steam-auth";
import { recordSignIn } from "@/lib/sign-ins";
import { getSteamFamDb } from "@/lib/supabase";

export async function GET(req: NextRequest) {
  const origin = getPublicOrigin(req);
  const url = new URL(req.url);
  const returnTo = sanitizeReturnTo(url.searchParams.get("returnTo"));

  const steamId64 = await verifySteamOpenIdCallback(url.searchParams, origin);
  if (!steamId64) {
    const sep = returnTo.includes("?") ? "&" : "?";
    return NextResponse.redirect(
      `${origin}${returnTo}${sep}authError=steam_failed`,
      302
    );
  }

  const user = await fetchSteamUserProfile(steamId64);
  const token = signSteamSession(user);
  after(async () => {
    const db = getSteamFamDb();
    if (db) await recordSignIn(db, steamId64);
  });

  const signIn = <T extends NextResponse>(res: T): T => {
    res.cookies.set(STEAM_SESSION_COOKIE, token, buildSteamSessionCookieOptions(origin));
    return res;
  };

  const discordLinkToken = url.searchParams.get("discord_link");
  if (discordLinkToken) {
    const discord = verifyDiscordLinkToken(discordLinkToken);
    if (!discord) return signIn(expiredLinkPage());

    // Anyone can send their own /link address to someone else, so ask whose Discord this is.
    // Not needed in the browser that signed in with Discord a moment ago.
    if (req.cookies.get(DISCORD_LINK_COOKIE)?.value !== discordLinkToken) {
      return signIn(
        discordLinkPage({
          title: "Is this your Discord?",
          text: [
            `Discord account: ${discord.discordUsername ?? discord.discordUserId}`,
            `Steam account: ${user.personaName}`,
            "Only say yes if both are yours. Whoever has that Discord account can use SteamFT as you.",
          ],
          confirmToken: discordLinkToken,
          open: "/",
        })
      );
    }

    const db = getSteamFamDb();
    if (!db) return signIn(connectFailedPage());
    const { error } = await upsertDiscordSteamLink(db, {
      discordUserId: discord.discordUserId,
      discordUsername: discord.discordUsername,
      steamId64,
      steamInput: user.profileUrl,
    });
    if (error) {
      console.error("Connecting Discord failed:", error);
      return signIn(connectFailedPage());
    }
    const sep = returnTo.includes("?") ? "&" : "?";
    const back = signIn(NextResponse.redirect(`${origin}${returnTo}${sep}discordLinked=1`, 302));
    back.cookies.delete(DISCORD_LINK_COOKIE);
    return back;
  }

  return signIn(NextResponse.redirect(`${origin}${returnTo}`, 302));
}
