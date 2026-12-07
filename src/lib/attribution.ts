export const ACQ_STORAGE_KEY = "steamfam_acq_source";

export function sanitizeAcquisitionSource(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  return cleaned.length > 0 ? cleaned : null;
}

export function classifyReferrerHost(hostname: string): string | null {
  const h = hostname.trim().toLowerCase().replace(/^www\./, "");
  if (!h || h === "steamft.com" || h === "localhost" || h === "127.0.0.1") {
    return null;
  }
  if (h.includes("reddit.com") || h === "redd.it") return "reddit";
  if (h.includes("discordsays.com")) return "discord-activity";
  if (h.includes("discord.com") || h.includes("discord.gg")) return "discord";
  if (h.includes("top.gg")) return "top.gg";
  if (h.includes("google.")) return "google";
  if (h.includes("bing.com")) return "bing";
  if (h.includes("youtube.com") || h === "youtu.be") return "youtube";
  if (h === "t.co" || h.includes("twitter.com") || h.includes("x.com")) return "x";
  if (h.includes("tiktok.com")) return "tiktok";
  if (h.includes("instagram.com")) return "instagram";
  if (h.includes("github.com")) return "github";
  if (h.includes("steamcommunity.com") || h.includes("steampowered.com")) {
    // Steam OpenID callback referrer — ignore so we don't overwrite real landing source
    return null;
  }
  return sanitizeAcquisitionSource(h);
}

export function readAcquisitionSource(): string {
  if (typeof window === "undefined") return "direct";
  try {
    const stored = sanitizeAcquisitionSource(
      window.localStorage.getItem(ACQ_STORAGE_KEY)
    );
    if (stored) return stored;
  } catch {
    // Ignore storage restriction
  }
  return "direct";
}

/**
 * Synchronous <head> bootstrap: captures first-touch `?utm_source=` or external
 * `document.referrer` into localStorage before Steam OpenID redirects wipe it.
 */
export function buildAttributionInitScript(): string {
  return `(function(){try{var k=${JSON.stringify(
    ACQ_STORAGE_KEY
  )};var sp=new URLSearchParams(location.search);var u=sp.get('utm_source')||sp.get('ref');if(u){var c=u.trim().toLowerCase().replace(/[^a-z0-9._-]+/g,'-').slice(0,32);if(c){localStorage.setItem(k,c);return;}}if(localStorage.getItem(k))return;if(document.referrer){var h=new URL(document.referrer).hostname.toLowerCase().replace(/^www\\./,'');if(h&&h!==location.hostname.replace(/^www\\./,'')&&h.indexOf('steamcommunity.com')<0&&h.indexOf('steampowered.com')<0){var s=h.indexOf('reddit.com')>=0||h==='redd.it'?'reddit':h.indexOf('discordsays.com')>=0?'discord-activity':h.indexOf('discord.')>=0?'discord':h.indexOf('top.gg')>=0?'top.gg':h.indexOf('google.')>=0?'google':h==='t.co'||h.indexOf('x.com')>=0||h.indexOf('twitter.com')>=0?'x':h.indexOf('youtube.com')>=0||h==='youtu.be'?'youtube':h.indexOf('github.com')>=0?'github':h.replace(/[^a-z0-9._-]+/g,'-').slice(0,32);if(s){localStorage.setItem(k,s);return;}}}if(location.hostname.indexOf('discordsays.com')>=0){localStorage.setItem(k,'discord-activity');}}catch(e){}})();`;
}
