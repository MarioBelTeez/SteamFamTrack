import { evaluateVisibility, normalizeCountry, type LfgVisibility } from "./lfg";
import { fetchOwnedAppids } from "./steam";
import { fetchWishlistAppids } from "./steam-check";

export interface LfgSteamSnapshot {
  visibility: LfgVisibility;
  countryHint: string | null;
  ownedAppids: number[];
  wishlistAppids: number[];
}

async function fetchVisibilitySummary(
  steamId64: string,
  apiKey: string
): Promise<{ communityVisibilityState: number | null; countryHint: string | null }> {
  const url = `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?key=${encodeURIComponent(
    apiKey
  )}&steamids=${encodeURIComponent(steamId64)}`;
  const res = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    throw new Error(`Steam GetPlayerSummaries failed (${res.status})`);
  }
  const data = await res.json();
  const player = data?.response?.players?.[0];
  const state = Number(player?.communityvisibilitystate);
  return {
    communityVisibilityState: Number.isFinite(state) ? state : null,
    countryHint: normalizeCountry(player?.loccountrycode),
  };
}

/** Everything LFG needs from Steam for one account: visibility, country hint, owned + wishlist app IDs. */
export async function fetchLfgSteamSnapshot(
  steamId64: string,
  apiKey: string
): Promise<LfgSteamSnapshot> {
  const [summary, owned, wishlist] = await Promise.all([
    fetchVisibilitySummary(steamId64, apiKey),
    fetchOwnedAppids(steamId64, apiKey),
    fetchWishlistAppids(steamId64),
  ]);
  return {
    visibility: evaluateVisibility({
      communityVisibilityState: summary.communityVisibilityState,
      ownedAppids: owned,
      wishlistAppids: wishlist,
    }),
    countryHint: summary.countryHint,
    ownedAppids: owned ?? [],
    wishlistAppids: wishlist ?? [],
  };
}
