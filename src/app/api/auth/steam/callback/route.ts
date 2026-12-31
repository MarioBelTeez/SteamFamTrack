import { after, NextRequest, NextResponse } from "next/server";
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

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderDiscordLinkHtml(opts: {
  ok: boolean;
  title: string;
  body: string;
  dashboardUrl: string;
}): string {
  const accent = opts.ok ? "#22C55E" : "#E8002D";
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(opts.title)} — SteamFT</title>
</head>
<body style="background:#08060A;color:#F8FAFC;font-family:system-ui,-apple-system,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:16px">
  <div style="max-width:460px;width:100%;padding:28px;border:1px solid ${accent};background:#110C0F;box-shadow:0 20px 60px rgba(0,0,0,0.6)">
    <div style="font-size:11px;letter-spacing:0.18em;text-transform:uppercase;color:${accent};font-weight:700;margin-bottom:8px">STEAMFAMTRACK // DISCORD VERIFICATION</div>
    <h1 style="margin:0 0 12px;font-size:22px;line-height:1.2">${escapeHtml(opts.title)}</h1>
    <p style="margin:0 0 22px;color:#CBD5E1;line-height:1.6;font-size:14px">${opts.body}</p>
    <a href="${escapeHtml(opts.dashboardUrl)}" style="display:inline-block;background:#E8002D;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:13px;letter-spacing:0.08em;text-transform:uppercase;padding:10px 18px">Open SteamFT</a>
  </div>
</body>
</html>`;
}

export async function GET(req: NextRequest) {
  const origin = getPublicOrigin(req);
  const url = new URL(req.url);
  const returnTo = sanitizeReturnTo(url.searchParams.get("returnTo"));
  const isWebSource = url.searchParams.get("source") === "web";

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

  const discordLinkToken = url.searchParams.get("discord_link");
  if (discordLinkToken) {
    const verifiedLink = verifyDiscordLinkToken(discordLinkToken);
    if (!verifiedLink) {
      return new NextResponse(
        renderDiscordLinkHtml({
          ok: false,
          title: "Verification Link Expired",
          body: "Your Discord link token is invalid or expired (links last 10 minutes). Run <code>/link</code> again in Discord.",
          dashboardUrl: `${origin}/`,
        }),
        {
          status: 400,
          headers: { "Content-Type": "text/html; charset=utf-8" },
        }
      );
    }

    const db = getSteamFamDb();
    if (!db) {
      return new NextResponse(
        renderDiscordLinkHtml({
          ok: false,
          title: "Database Unavailable",
          body: "Could not connect to SteamFT storage to save your Discord link. Please try again shortly.",
          dashboardUrl: `${origin}/`,
        }),
        {
          status: 503,
          headers: { "Content-Type": "text/html; charset=utf-8" },
        }
      );
    }

    const { error } = await upsertDiscordSteamLink(db, {
      discordUserId: verifiedLink.discordUserId,
      discordUsername: verifiedLink.discordUsername,
      steamId64,
      steamInput: user.profileUrl,
    });

    if (error) {
      return new NextResponse(
        renderDiscordLinkHtml({
          ok: false,
          title: "Failed to Link Discord",
          body: escapeHtml(error),
          dashboardUrl: `${origin}${returnTo}`,
        }),
        {
          status: 500,
          headers: { "Content-Type": "text/html; charset=utf-8" },
        }
      );
    }

    if (isWebSource) {
      const sep = returnTo.includes("?") ? "&" : "?";
      const webRedirect = NextResponse.redirect(
        `${origin}${returnTo}${sep}discordLinked=1`,
        302
      );
      webRedirect.cookies.set(
        STEAM_SESSION_COOKIE,
        token,
        buildSteamSessionCookieOptions(origin)
      );
      return webRedirect;
    }

    const htmlResponse = new NextResponse(
      renderDiscordLinkHtml({
        ok: true,
        title: "Steam Account Verified & Linked",
        body: `Linked <strong>${escapeHtml(user.personaName)}</strong> (<code>${escapeHtml(
          steamId64
        )}</code>) to your Discord account.<br/><br/>Your account now syncs automatically across <strong>steamft.com</strong>, the <strong>Discord Bot</strong>, and the <strong>Discord Activity</strong>.`,
        dashboardUrl: `${origin}${returnTo}`,
      }),
      {
        status: 200,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      }
    );
    htmlResponse.cookies.set(
      STEAM_SESSION_COOKIE,
      token,
      buildSteamSessionCookieOptions(origin)
    );
    return htmlResponse;
  }

  const response = NextResponse.redirect(`${origin}${returnTo}`, 302);
  response.cookies.set(
    STEAM_SESSION_COOKIE,
    token,
    buildSteamSessionCookieOptions(origin)
  );

  return response;
}
