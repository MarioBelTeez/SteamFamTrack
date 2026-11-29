import type { SteamRegion } from "./types";

/**
 * Pure helpers for the `/api/og/profile` Flex Card (v2).
 * Kept free of runtime imports so they run under `node --experimental-strip-types`.
 */

export const PROFILE_CARD_VIEWS = ["overview", "value", "played"] as const;
export type ProfileCardView = (typeof PROFILE_CARD_VIEWS)[number];

const REGION_CODES: readonly SteamRegion[] = ["ma", "us", "eu", "gb", "br", "jp"];

const CURRENCY_SYMBOLS: Record<SteamRegion, string> = {
  ma: "$",
  us: "$",
  eu: "€",
  gb: "£",
  br: "R$",
  jp: "¥",
};

/** Per-image fetch timeout. Satori would otherwise block on a slow CDN. */
export const ART_FETCH_TIMEOUT_MS = 4000;
/** Overall wall-clock budget for all art on one card (bot waits 18s for the whole PNG). */
export const ART_TOTAL_BUDGET_MS = 7000;
/** Steam header/capsule art is ~20-80 KB; anything bigger is not what we expect. */
export const ART_MAX_BYTES = 600 * 1024;

export function parseProfileView(value: string | null | undefined): ProfileCardView {
  const v = (value ?? "").trim().toLowerCase();
  return (PROFILE_CARD_VIEWS as readonly string[]).includes(v)
    ? (v as ProfileCardView)
    : "overview";
}

export function parseProfileRegion(value: string | null | undefined): SteamRegion {
  const v = (value ?? "").trim().toLowerCase();
  return (REGION_CODES as readonly string[]).includes(v) ? (v as SteamRegion) : "ma";
}

export function formatCardMoney(val: number, region: SteamRegion): string {
  const sym = CURRENCY_SYMBOLS[region];
  const safe = Number.isFinite(val) ? val : 0;
  if (region === "jp") return `${sym}${Math.round(safe).toLocaleString("en-US")}`;
  return `${sym}${safe.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatCardHours(hours: number): string {
  const safe = Number.isFinite(hours) ? hours : 0;
  if (safe >= 100) return `${Math.round(safe).toLocaleString("en-US")}h`;
  return `${safe.toLocaleString("en-US", { maximumFractionDigits: 1 })}h`;
}

export function clampText(text: string, max: number): string {
  const s = text.trim();
  return s.length > max ? `${s.slice(0, Math.max(1, max - 1))}…` : s;
}

/**
 * Ordered list of Steam CDN art URLs to try for an app. The first entry is the
 * library-provided header (if any), then Fastly + Cloudflare mirrors of the
 * header, then the smaller capsule art (exists for some apps that lack a header).
 */
export function steamArtCandidates(appid: number, preferred?: string | null): string[] {
  if (!Number.isInteger(appid) || appid <= 0) return [];
  const urls = [
    preferred?.trim() || "",
    `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appid}/header.jpg`,
    `https://cdn.cloudflare.steamstatic.com/steam/apps/${appid}/header.jpg`,
    `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appid}/capsule_231x87.jpg`,
  ];
  return urls.filter((u, i) => u && urls.indexOf(u) === i);
}

const ALLOWED_ART_HOSTS = [
  "steamstatic.com",
  "akamaihd.net",
  "steampowered.com",
  "steamcommunity.com",
];

/** Only fetch from Steam's own CDNs (avatars + store art) — never arbitrary hosts. */
export function isAllowedArtUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:") return false;
    return ALLOWED_ART_HOSTS.some(
      (host) => url.hostname === host || url.hostname.endsWith(`.${host}`)
    );
  } catch {
    return false;
  }
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * Fetches the first candidate that returns an image and inlines it as a data URI.
 * Returns `null` when every candidate fails, so the card can render a placeholder
 * instead of failing the whole Satori render.
 */
export async function fetchArtAsDataUri(
  candidates: readonly string[],
  fetchImpl: FetchLike = fetch,
  timeoutMs: number = ART_FETCH_TIMEOUT_MS,
  deadline: number = Number.POSITIVE_INFINITY
): Promise<string | null> {
  for (const url of candidates) {
    if (!isAllowedArtUrl(url)) continue;
    const remaining = Math.min(timeoutMs, deadline - Date.now());
    if (remaining <= 0) return null;
    try {
      const res = await fetchImpl(url, { signal: AbortSignal.timeout(remaining) });
      if (!res.ok) continue;
      // fetch follows redirects; re-check the final hop so a redirect can't leave Steam's CDNs.
      if (res.url && !isAllowedArtUrl(res.url)) continue;
      const type = (res.headers.get("content-type") ?? "").split(";")[0].trim();
      if (!type.startsWith("image/")) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length === 0 || buf.length > ART_MAX_BYTES) continue;
      return `data:${type};base64,${buf.toString("base64")}`;
    } catch {
      // Timeout / network error: try the next mirror.
    }
  }
  return null;
}

/**
 * Resolves art for many apps in parallel, de-duplicated by appid. All lookups share one
 * overall budget so slow mirrors can't push the card past the bot's image timeout.
 */
export async function fetchArtMap(
  games: ReadonlyArray<{ appid: number; headerImage?: string | null }>,
  fetchImpl: FetchLike = fetch,
  timeoutMs: number = ART_FETCH_TIMEOUT_MS,
  budgetMs: number = ART_TOTAL_BUDGET_MS
): Promise<Map<number, string | null>> {
  const deadline = Date.now() + budgetMs;
  const unique = new Map<number, string | null | undefined>();
  for (const g of games) {
    if (!unique.has(g.appid)) unique.set(g.appid, g.headerImage);
  }
  const entries = await Promise.all(
    [...unique.entries()].map(async ([appid, preferred]) => {
      const art = await fetchArtAsDataUri(
        steamArtCandidates(appid, preferred),
        fetchImpl,
        timeoutMs,
        deadline
      );
      return [appid, art] as const;
    })
  );
  return new Map(entries);
}

/** Two-letter monogram used when art or avatar can't be loaded. */
export function monogram(name: string): string {
  const words = name
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}
