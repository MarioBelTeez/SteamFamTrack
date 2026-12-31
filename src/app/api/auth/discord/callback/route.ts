import { NextRequest, NextResponse } from "next/server";
import { getSteamUserFromRequest } from "@/lib/family-access";
import { DISCORD_LINK_COOKIE } from "@/lib/discord-link-page";
import { steamIdFromDiscordLinkRow, upsertDiscordSteamLink } from "@/lib/discord-links";
import { checkGuildMembership } from "@/lib/discord-guild";
import { BELTEEZ_GUILD_ID } from "@/lib/lfg";
import { setBelteezMembership } from "@/lib/lfg-store";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  DISCORD_OAUTH_STATE_COOKIE,
  STEAM_SESSION_COOKIE,
  buildSteamSessionCookieOptions,
  fetchSteamUserProfile,
  getDiscordOAuthClientId,
  getPublicOrigin,
  signDiscordLinkToken,
  signSteamSession,
  verifyDiscordOAuthState,
} from "@/lib/steam-auth";
import { getSteamFamDb } from "@/lib/supabase";

const DISCORD_API_TIMEOUT_MS = 10_000;

interface DiscordTokenResponse {
  access_token?: string;
  error?: string;
}

interface DiscordUserResponse {
  id?: string;
  username?: string;
  global_name?: string | null;
}

function appendQueryParam(path: string, key: string, value: string): string {
  const sep = path.includes("?") ? "&" : "?";
  return `${path}${sep}${encodeURIComponent(key)}=${encodeURIComponent(value)}`;
}

async function saveMembership(
  db: NonNullable<ReturnType<typeof getSteamFamDb>>,
  discordUserId: string,
  member: boolean | null
): Promise<void> {
  if (member === null) return;
  try {
    await setBelteezMembership(db, discordUserId, member);
  } catch (err) {
    // Never block sign-in on the LFG membership cache.
    console.error("Failed to save BelTeez Studio membership:", err);
  }
}

function clearOAuthStateCookie(res: NextResponse, origin: string) {
  res.cookies.set(DISCORD_OAUTH_STATE_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: origin.startsWith("https://"),
    path: "/",
    maxAge: 0,
  });
}

export async function GET(req: NextRequest) {
  const origin = getPublicOrigin(req);
  const ip = getClientIp(req.headers);
  const limit = checkRateLimit(`discord-web-oauth:${ip}`, 20, 60_000);
  if (!limit.allowed) {
    return NextResponse.redirect(`${origin}/?authError=discord_rate_limited`, 302);
  }

  const cookieState = req.cookies.get(DISCORD_OAUTH_STATE_COOKIE)?.value;
  const queryState = req.nextUrl.searchParams.get("state");
  const verifiedState = verifyDiscordOAuthState(cookieState, queryState);
  const returnTo = verifiedState?.returnTo ?? "/";

  const oauthError = req.nextUrl.searchParams.get("error");
  if (oauthError) {
    const res = NextResponse.redirect(
      `${origin}${appendQueryParam(returnTo, "authError", "discord_cancelled")}`,
      302
    );
    clearOAuthStateCookie(res, origin);
    return res;
  }

  if (!verifiedState) {
    const res = NextResponse.redirect(
      `${origin}${appendQueryParam(returnTo, "authError", "discord_state_invalid")}`,
      302
    );
    clearOAuthStateCookie(res, origin);
    return res;
  }

  const code = req.nextUrl.searchParams.get("code")?.trim() ?? "";
  const clientSecret = process.env.DISCORD_CLIENT_SECRET?.trim();
  if (!code || !clientSecret) {
    const res = NextResponse.redirect(
      `${origin}${appendQueryParam(returnTo, "authError", "discord_failed")}`,
      302
    );
    clearOAuthStateCookie(res, origin);
    return res;
  }

  const clientId = getDiscordOAuthClientId();
  const redirectUri = `${origin}/api/auth/discord/callback`;
  const tokenParams = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
  });

  let tokenRes: Response;
  try {
    tokenRes = await fetch("https://discord.com/api/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: tokenParams.toString(),
      cache: "no-store",
      signal: AbortSignal.timeout(DISCORD_API_TIMEOUT_MS),
    });
  } catch {
    const res = NextResponse.redirect(
      `${origin}${appendQueryParam(returnTo, "authError", "discord_failed")}`,
      302
    );
    clearOAuthStateCookie(res, origin);
    return res;
  }

  if (!tokenRes.ok) {
    const res = NextResponse.redirect(
      `${origin}${appendQueryParam(returnTo, "authError", "discord_failed")}`,
      302
    );
    clearOAuthStateCookie(res, origin);
    return res;
  }

  const tokenData = (await tokenRes.json()) as DiscordTokenResponse;
  if (!tokenData.access_token) {
    const res = NextResponse.redirect(
      `${origin}${appendQueryParam(returnTo, "authError", "discord_failed")}`,
      302
    );
    clearOAuthStateCookie(res, origin);
    return res;
  }

  let meRes: Response;
  try {
    meRes = await fetch("https://discord.com/api/users/@me", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(DISCORD_API_TIMEOUT_MS),
    });
  } catch {
    const res = NextResponse.redirect(
      `${origin}${appendQueryParam(returnTo, "authError", "discord_failed")}`,
      302
    );
    clearOAuthStateCookie(res, origin);
    return res;
  }

  if (!meRes.ok) {
    const res = NextResponse.redirect(
      `${origin}${appendQueryParam(returnTo, "authError", "discord_failed")}`,
      302
    );
    clearOAuthStateCookie(res, origin);
    return res;
  }

  const discordUser = (await meRes.json()) as DiscordUserResponse;
  if (!discordUser.id || !/^\d{15,25}$/.test(discordUser.id)) {
    const res = NextResponse.redirect(
      `${origin}${appendQueryParam(returnTo, "authError", "discord_failed")}`,
      302
    );
    clearOAuthStateCookie(res, origin);
    return res;
  }

  const discordUsername =
    discordUser.username?.trim() ||
    discordUser.global_name?.trim() ||
    null;

  const belteezMember = await checkGuildMembership(
    tokenData.access_token,
    BELTEEZ_GUILD_ID
  );

  const db = getSteamFamDb();
  if (!db) {
    const res = NextResponse.redirect(
      `${origin}${appendQueryParam(returnTo, "authError", "db_unavailable")}`,
      302
    );
    clearOAuthStateCookie(res, origin);
    return res;
  }

  // Case A: Already signed into Steam on the website -> link Discord right away!
  const existingSteamUser = getSteamUserFromRequest(req);
  if (existingSteamUser) {
    const { error } = await upsertDiscordSteamLink(db, {
      discordUserId: discordUser.id,
      discordUsername,
      steamId64: existingSteamUser.steamId64,
      steamInput: existingSteamUser.profileUrl,
    });
    if (!error) {
      await saveMembership(db, discordUser.id, belteezMember);
    }

    const dest = error
      ? appendQueryParam(returnTo, "authError", "discord_link_failed")
      : appendQueryParam(returnTo, "discordLinked", "1");
    const res = NextResponse.redirect(`${origin}${dest}`, 302);
    clearOAuthStateCookie(res, origin);
    return res;
  }

  // Case B: Signed out on the website -> look up linked Steam account by Discord ID
  const { data: linkRow, error: linkErr } = await db
    .from("discord_links")
    .select("*")
    .eq("discord_user_id", discordUser.id)
    .maybeSingle();

  if (linkErr) {
    const res = NextResponse.redirect(
      `${origin}${appendQueryParam(returnTo, "authError", "discord_failed")}`,
      302
    );
    clearOAuthStateCookie(res, origin);
    return res;
  }

  // Null for a link that was never confirmed through Steam: they sign in with Steam once more below.
  const linkedSteamId64 = steamIdFromDiscordLinkRow(linkRow);

  if (linkedSteamId64) {
    await saveMembership(db, discordUser.id, belteezMember);
    const steamUser = await fetchSteamUserProfile(linkedSteamId64);
    // Refresh stored Discord username in background/opportunistically
    if (discordUsername) {
      await upsertDiscordSteamLink(db, {
        discordUserId: discordUser.id,
        discordUsername,
        steamId64: linkedSteamId64,
        steamInput: steamUser.profileUrl,
      });
    }

    const sessionToken = signSteamSession(steamUser);
    const res = NextResponse.redirect(`${origin}${returnTo}`, 302);
    clearOAuthStateCookie(res, origin);
    res.cookies.set(
      STEAM_SESSION_COOKIE,
      sessionToken,
      buildSteamSessionCookieOptions(origin)
    );
    return res;
  }

  // Not linked yet -> chain directly into Steam OpenID verification so 1 flow links & signs them in!
  const linkToken = signDiscordLinkToken(discordUser.id, { discordUsername });
  const steamVerifyParams = new URLSearchParams({
    discord_link: linkToken,
    returnTo,
  });
  const res = NextResponse.redirect(
    `${origin}/api/auth/steam?${steamVerifyParams.toString()}`,
    302
  );
  clearOAuthStateCookie(res, origin);
  res.cookies.set(DISCORD_LINK_COOKIE, linkToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: origin.startsWith("https://"),
    path: "/",
    maxAge: 10 * 60,
  });
  return res;
}
