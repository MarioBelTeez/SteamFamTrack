export interface AffiliateDealLink {
  id: "fanatical" | "humble" | "gmg";
  label: string;
  url: string;
}

export interface MonetizationEnv {
  NEXT_PUBLIC_KOFI_URL?: string;
  NEXT_PUBLIC_FANATICAL_REF?: string;
  NEXT_PUBLIC_HUMBLE_PARTNER?: string;
  NEXT_PUBLIC_GMG_REF?: string;
}

/** Validate that a configured external URL uses https:// before rendering it. */
export function safeHttpsUrl(value: string | undefined, fallback = ""): string {
  const trimmed = value?.trim() || "";
  if (!trimmed) return fallback;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:") return parsed.toString();
  } catch {
    return fallback;
  }
  return fallback;
}

/** Return the configured Ko-fi / tip jar URL if valid, or empty string. */
export function getTipJarUrl(
  env: MonetizationEnv = process.env as MonetizationEnv
): string {
  return safeHttpsUrl(env.NEXT_PUBLIC_KOFI_URL);
}

function cleanParam(value: string | undefined): string {
  return value?.trim() || "";
}

/**
 * Build optional Steam-key partner search links for a game title.
 * Only partners with a configured affiliate/partner ID are returned.
 */
export function getAffiliateDeals(
  gameName: string,
  env: MonetizationEnv = process.env as MonetizationEnv
): AffiliateDealLink[] {
  const query = gameName.trim();
  if (!query) return [];

  const links: AffiliateDealLink[] = [];

  const fanaticalRef = cleanParam(env.NEXT_PUBLIC_FANATICAL_REF);
  if (fanaticalRef) {
    const url = new URL("https://www.fanatical.com/en/search");
    url.searchParams.set("search", query);
    url.searchParams.set("ref", fanaticalRef);
    links.push({ id: "fanatical", label: "Fanatical", url: url.toString() });
  }

  const humblePartner = cleanParam(env.NEXT_PUBLIC_HUMBLE_PARTNER);
  if (humblePartner) {
    const url = new URL("https://www.humblebundle.com/store/search");
    url.searchParams.set("search", query);
    url.searchParams.set("partner", humblePartner);
    links.push({ id: "humble", label: "Humble Store", url: url.toString() });
  }

  const gmgRef = cleanParam(env.NEXT_PUBLIC_GMG_REF);
  if (gmgRef) {
    const url = new URL("https://www.greenmangaming.com/search/");
    url.searchParams.set("query", query);
    url.searchParams.set("tap_a", gmgRef);
    links.push({ id: "gmg", label: "Green Man Gaming", url: url.toString() });
  }

  return links;
}

/** True when at least one affiliate partner env var is configured. */
export function hasAffiliatePartners(
  env: MonetizationEnv = process.env as MonetizationEnv
): boolean {
  return Boolean(
    cleanParam(env.NEXT_PUBLIC_FANATICAL_REF) ||
      cleanParam(env.NEXT_PUBLIC_HUMBLE_PARTNER) ||
      cleanParam(env.NEXT_PUBLIC_GMG_REF)
  );
}
