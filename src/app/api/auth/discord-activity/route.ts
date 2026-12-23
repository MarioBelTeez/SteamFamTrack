import { NextRequest, NextResponse } from "next/server";
import { steamIdFromDiscordLinkRow, upsertDiscordSteamLink } from "@/lib/discord-links";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  STEAM_SESSION_COOKIE,
  buildSteamSessionCookieOptions,
  fetchSteamUserProfile,
  getPublicOrigin,
  signDiscordLinkToken,
  signSteamSession,
} from "@/lib/steam-auth";
import { getSteamFamDb } from "@/lib/supabase";

const DEFAULT_DISCORD_CLIENT_ID = "1575252351776989296";
const DISCORD_API_TIMEOUT_MS = 10_000;

interface DiscordTokenResponse {
  access_token?: string;
  token_type?: string;
  error?: string;
  error_description?: string;
}

interface DiscordUserResponse {
  id?: string;
  username?: string;
  global_name?: string | null;
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req.headers);
  const limit = checkRateLimit(`discord-activity-auth:${ip}`, 20, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many sign-in attempts. Please wait a moment." },
      { status: 429 }
    );
  }

  let body: { code?: unknown };
  try {
    const parsed = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json(
        { error: "Invalid request payload." },
        { status: 400 }
      );
    }
    body = parsed as { code?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const code = typeof body.code === "string" ? body.code.trim().slice(0, 256) : "";
  if (!code) {
    return NextResponse.json(
      { error: "Missing Discord authorization code." },
      { status: 400 }
    );
  }

  const clientId =
    process.env.DISCORD_CLIENT_ID?.trim() ||
    process.env.NEXT_PUBLIC_DISCORD_CLIENT_ID?.trim() ||
    DEFAULT_DISCORD_CLIENT_ID;
  const clientSecret = process.env.DISCORD_CLIENT_SECRET?.trim();

  if (!clientSecret) {
    return NextResponse.json(
      {
        error:
          "Discord Activity OAuth is not configured on this server (missing DISCORD_CLIENT_SECRET).",
      },
      { status: 503 }
    );
  }

  const tokenParams = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: "authorization_code",
    code,
  });

  let tokenRes: Response;
  try {
    tokenRes = await fetch("https://discord.com/api/oauth2/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: tokenParams.toString(),
      cache: "no-store",
      signal: AbortSignal.timeout(DISCORD_API_TIMEOUT_MS),
    });
  } catch {
    return NextResponse.json(
      { error: "Discord authentication timed out. Please retry." },
      { status: 504 }
    );
  }

  if (!tokenRes.ok) {
    return NextResponse.json(
      {
        error: `Discord token exchange failed (${tokenRes.status}). Please re-open the Activity and try again.`,
      },
      { status: 401 }
    );
  }

  const tokenData = (await tokenRes.json()) as DiscordTokenResponse;
  if (!tokenData.access_token) {
    return NextResponse.json(
      { error: "Discord did not return an access token." },
      { status: 401 }
    );
  }

  let meRes: Response;
  try {
    meRes = await fetch("https://discord.com/api/users/@me", {
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(DISCORD_API_TIMEOUT_MS),
    });
  } catch {
    return NextResponse.json(
      { error: "Discord profile lookup timed out. Please retry." },
      { status: 504 }
    );
  }

  if (!meRes.ok) {
    return NextResponse.json(
      { error: "Failed to fetch Discord user profile." },
      { status: 401 }
    );
  }

  const discordUser = (await meRes.json()) as DiscordUserResponse;
  if (!discordUser.id) {
    return NextResponse.json(
      { error: "Discord user ID missing from profile." },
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

  const { data: linkRow, error: linkErr } = await db
    .from("discord_links")
    .select("steam_id64")
    .eq("discord_user_id", discordUser.id)
    .maybeSingle();

  if (linkErr) {
    return NextResponse.json(
      { error: linkErr.message || "Failed to look up Discord link." },
      { status: 500 }
    );
  }

  // This participant's own linked Steam account (never the user who launched the Activity):
  // the session signed below is what the cart and every other family route charge to.
  const steamId64 = steamIdFromDiscordLinkRow(linkRow) ?? "";
  const discordUsername =
    discordUser.username?.trim() ||
    discordUser.global_name?.trim() ||
    null;

  if (!steamId64) {
    const linkToken = signDiscordLinkToken(discordUser.id, { discordUsername });
    const unlinked = NextResponse.json(
      {
        linked: false,
        discordUser: {
          id: discordUser.id,
          username: discordUser.username ?? "Discord User",
          globalName: discordUser.global_name ?? null,
        },
        linkToken,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
    // This Discord account has no Steam link: drop any session left in this Discord client by
    // another account, so picks are never charged to someone other than this participant.
    unlinked.cookies.set(STEAM_SESSION_COOKIE, "", {
      ...buildSteamSessionCookieOptions(getPublicOrigin(req), true),
      maxAge: 0,
    });
    return unlinked;
  }

  const steamUser = await fetchSteamUserProfile(steamId64);
  if (discordUsername) {
    await upsertDiscordSteamLink(db, {
      discordUserId: discordUser.id,
      discordUsername,
      steamId64,
      steamInput: steamUser.profileUrl,
    });
  }
  const sessionToken = signSteamSession(steamUser);
  const origin = getPublicOrigin(req);

  const response = NextResponse.json(
    {
      linked: true,
      user: steamUser,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );

  response.cookies.set(
    STEAM_SESSION_COOKIE,
    sessionToken,
    buildSteamSessionCookieOptions(origin, true)
  );

  return response;
}
