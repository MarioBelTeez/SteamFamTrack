import { NextRequest, NextResponse } from "next/server";
import { getSteamUserFromRequest } from "@/lib/family-access";
import { unlinkDiscordBySteamId } from "@/lib/discord-links";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  DISCORD_OAUTH_STATE_COOKIE,
  DISCORD_OAUTH_STATE_TTL_SECONDS,
  buildDiscordAuthorizeUrl,
  getDiscordOAuthClientId,
  getPublicOrigin,
  sanitizeReturnTo,
  signDiscordOAuthState,
} from "@/lib/steam-auth";
import { getSteamFamDb } from "@/lib/supabase";

export async function GET(req: NextRequest) {
  const origin = getPublicOrigin(req);
  const returnTo = sanitizeReturnTo(req.nextUrl.searchParams.get("returnTo"));

  const clientSecret = process.env.DISCORD_CLIENT_SECRET?.trim();
  if (!clientSecret) {
    const sep = returnTo.includes("?") ? "&" : "?";
    return NextResponse.redirect(
      `${origin}${returnTo}${sep}authError=discord_not_configured`,
      302
    );
  }

  const clientId = getDiscordOAuthClientId();
  const redirectUri = `${origin}/api/auth/discord/callback`;
  const state = signDiscordOAuthState(returnTo);
  const authorizeUrl = buildDiscordAuthorizeUrl({
    clientId,
    redirectUri,
    state,
  });

  const isHttps = origin.startsWith("https://");
  const response = NextResponse.redirect(authorizeUrl, 302);
  response.cookies.set(DISCORD_OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: DISCORD_OAUTH_STATE_TTL_SECONDS,
  });

  return response;
}

export async function DELETE(req: NextRequest) {
  const ip = getClientIp(req.headers);
  const limit = checkRateLimit(`discord-unlink:${ip}`, 20, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many unlink requests. Please wait a moment." },
      { status: 429 }
    );
  }

  const user = getSteamUserFromRequest(req);
  if (!user) {
    return NextResponse.json(
      { error: "Sign in to unlink your Discord account." },
      { status: 401 }
    );
  }

  const db = getSteamFamDb();
  if (!db) {
    return NextResponse.json(
      { error: "Database is not configured on this server." },
      { status: 503 }
    );
  }

  const { error } = await unlinkDiscordBySteamId(db, user.steamId64);
  if (error) {
    return NextResponse.json({ error }, { status: 500 });
  }

  return NextResponse.json(
    { ok: true, discordLink: null },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
