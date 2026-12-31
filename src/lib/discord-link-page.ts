import { NextResponse } from "next/server";

/** Set in the browser that just signed in with Discord, so it isn't asked whose Discord it is. */
export const DISCORD_LINK_COOKIE = "sft_discord_link";

export const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

interface LinkPage {
  status?: number;
  title: string;
  /** Plain text, one paragraph each. */
  text: string[];
  /** Asks before connecting: the form sends this token back. */
  confirmToken?: string;
  open: string;
}

/** The page someone lands on after signing in with Steam from Discord. */
export function discordLinkPage({ status = 200, title, text, confirmToken, open }: LinkPage): NextResponse {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(title)} - SteamFT</title>
<style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#08060a;color:#f4f0ea;font:18px/1.5 system-ui,sans-serif}
main{box-sizing:border-box;width:100%;max-width:560px;padding:24px}
h1{margin:0 0 20px;font:700 44px/1 Impact,"Arial Narrow",sans-serif;text-transform:uppercase;transform:rotate(-2deg);transform-origin:left;overflow-wrap:anywhere}
p{margin:0 0 14px;color:#cfc8d0;overflow-wrap:anywhere}
form,.go{margin-top:26px;display:flex;flex-wrap:wrap;gap:12px}
a,button{box-sizing:border-box;min-height:48px;padding:12px 22px;border:0;font:700 18px/24px system-ui,sans-serif;text-decoration:none;cursor:pointer;color:#fff;background:#2a252d}
.main{background:#e50000}
a:focus-visible,button:focus-visible{outline:3px solid #fff;outline-offset:3px}
</style>
</head>
<body><main>
<h1>${escapeHtml(title)}</h1>
${text.map((t) => `<p>${escapeHtml(t)}</p>`).join("\n")}
${
  confirmToken
    ? `<form method="post" action="/api/auth/steam/connect"><input type="hidden" name="token" value="${escapeHtml(confirmToken)}"><button class="main">Yes, connect it</button><a href="${escapeHtml(open)}">No, that's not me</a></form>`
    : `<div class="go"><a class="main" href="${escapeHtml(open)}">Open SteamFT</a></div>`
}
</main></body>
</html>`;
  return new NextResponse(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy": "frame-ancestors 'none'",
    },
  });
}

export const expiredLinkPage = () =>
  discordLinkPage({
    status: 400,
    title: "This link ran out",
    text: ["Links from Discord work for 10 minutes. Type /link in Discord to get a new one."],
    open: "/",
  });

export const connectedPage = (personaName: string, discordName: string | null, open = "/") =>
  discordLinkPage({
    title: "You're connected",
    text: [
      `${personaName} on Steam now belongs to ${discordName ?? "your account"} on Discord.`,
      "Go back to Discord and try /family board.",
    ],
    open,
  });

export const connectFailedPage = () =>
  discordLinkPage({
    status: 503,
    title: "That didn't save",
    text: ["Your accounts are not connected yet. Type /link in Discord again in a minute."],
    open: "/",
  });
