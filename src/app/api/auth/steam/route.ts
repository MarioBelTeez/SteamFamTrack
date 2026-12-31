import { NextRequest, NextResponse } from "next/server";
import { expiredLinkPage } from "@/lib/discord-link-page";
import {
  buildSteamOpenIdUrl,
  getPublicOrigin,
  sanitizeReturnTo,
  verifyDiscordLinkToken,
} from "@/lib/steam-auth";

export async function GET(req: NextRequest) {
  const origin = getPublicOrigin(req);
  const discordLinkToken = req.nextUrl.searchParams.get("discord_link");
  const returnTo = sanitizeReturnTo(req.nextUrl.searchParams.get("returnTo"));

  if (discordLinkToken) {
    const verified = verifyDiscordLinkToken(discordLinkToken);
    if (!verified) {
      return expiredLinkPage();
    }

    const callbackParams = new URLSearchParams({
      discord_link: discordLinkToken,
    });
    if (returnTo !== "/") callbackParams.set("returnTo", returnTo);

    const returnToPath = `/api/auth/steam/callback?${callbackParams.toString()}`;
    const redirectUrl = buildSteamOpenIdUrl(origin, returnToPath);
    return NextResponse.redirect(redirectUrl, 302);
  }

  const returnToPath =
    returnTo !== "/"
      ? `/api/auth/steam/callback?${new URLSearchParams({ returnTo }).toString()}`
      : "/api/auth/steam/callback";
  const redirectUrl = buildSteamOpenIdUrl(origin, returnToPath);
  return NextResponse.redirect(redirectUrl, 302);
}
