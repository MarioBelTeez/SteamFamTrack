import type { SteamRegion } from "./types";

/** Countries where Steam charges euros. */
const EURO =
  "AD AT BE BG CY DE EE ES FI FR GR HR IE IT LT LU LV MC ME MT NL PT SI SK SM VA XK";
/** Countries on Steam's "MENA - U.S. Dollar" prices. */
const MENA = "BH DZ EG IQ JO LB LY MA OM PS SD TN TR YE";

/**
 * The prices to start someone on, from the country their request came from. Countries with
 * their own Steam prices that we don't have start on the US ones. Null when unknown.
 */
export function regionForCountry(country: string | null | undefined): SteamRegion | null {
  const code = country?.trim().toUpperCase() ?? "";
  if (!/^[A-Z]{2}$/.test(code) || code === "XX") return null;
  if (EURO.split(" ").includes(code)) return "eu";
  if (MENA.split(" ").includes(code)) return "ma";
  if (code === "GB" || code === "BR" || code === "JP") return code.toLowerCase() as SteamRegion;
  return "us";
}
