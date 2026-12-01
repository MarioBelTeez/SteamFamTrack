import crypto from "node:crypto";
import type {
  FamilyAnalysis,
  MemberLibrary,
  SteamRegion,
} from "./types";

export const WRAPPED_YEAR = 2026;

export interface PlayerWrappedGame {
  appid: number;
  name: string;
  rawPrice: number;
  isFree: boolean;
  familySharingExcluded: boolean;
  playtimeHours: number;
  lastPlayedUnix: number;
  touchedInYear: boolean;
  headerImage: string;
}

export interface PlayerWrappedArchetype {
  code:
    | "FAMILY_PILLAR"
    | "ONE_GAME_LOYALIST"
    | "YEAR_EXPLORER"
    | "VAULT_CURATOR"
    | "BACKLOG_GUARDIAN";
  title: string;
  subtitle: string;
}

export interface PlayerWrappedFamilySpotlight {
  familyName: string;
  memberCount: number;
  uniqueFamilyGames: number;
  familyCatalogValue: number;
  playerSharePercent: number | null;
}

export interface PlayerWrappedData {
  year: number;
  steamId64: string;
  personaName: string;
  avatarUrl: string;
  profileUrl: string;
  steamLevel: number | null;
  region: SteamRegion;
  totalGames: number;
  shareableGames: number;
  unplayedGames: number;
  /** True when Steam returned at least one non-zero rtime_last_played timestamp. */
  hasLastPlayedData: boolean;
  /** Count of owned games with rtime_last_played inside `year`. */
  gamesTouchedInYear: number;
  totalRawValue: number;
  shareableRawValue: number;
  /** Lifetime hours across the library (Steam API does not provide per-year hours). */
  totalLifetimeHours: number;
  /** Spotlight games: prefers games touched in `year`, falls back to lifetime most-played. */
  spotlightGames: PlayerWrappedGame[];
  topValueGame: PlayerWrappedGame | null;
  archetype: PlayerWrappedArchetype;
  familySpotlight: PlayerWrappedFamilySpotlight | null;
}

export interface FamilyWrappedGame {
  appid: number;
  name: string;
  rawPrice: number;
  headerImage: string;
  ownerCount: number;
  touchedInYearCount: number;
  combinedLifetimeHours: number;
}

export interface FamilyWrappedMvp {
  memberId: string;
  name: string;
  avatarUrl: string;
  sharePercent: number;
  totalRawValue: number;
  exclusiveGames: number;
}

export interface FamilyWrappedData {
  year: number;
  slug: string;
  familyName: string;
  region: SteamRegion;
  memberCount: number;
  memberAvatars: Array<{ name: string; avatarUrl: string }>;
  uniqueCatalogGames: number;
  uniqueCatalogValue: number;
  sumCopiesValue: number;
  /** Extra value unlocked by pooling libraries vs buying solo copies */
  overlapValue: number;
  hasLastPlayedData: boolean;
  gamesTouchedInYear: number;
  combinedLifetimeHours: number;
  mvpContributor: FamilyWrappedMvp | null;
  spotlightGames: FamilyWrappedGame[];
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function isTouchedInYear(
  lastPlayedUnix: number | undefined | null,
  year: number = WRAPPED_YEAR
): boolean {
  const ts = Number(lastPlayedUnix) || 0;
  if (ts <= 0) return false;
  const startSec = Date.UTC(year, 0, 1, 0, 0, 0) / 1000;
  const endSec = Date.UTC(year + 1, 0, 1, 0, 0, 0) / 1000;
  return ts >= startSec && ts < endSec;
}

function pickArchetype(params: {
  totalGames: number;
  shareableRawValue: number;
  unplayedGames: number;
  hasLastPlayedData: boolean;
  gamesTouchedInYear: number;
  totalLifetimeHours: number;
  topGameHours: number;
  familySpotlight: PlayerWrappedFamilySpotlight | null;
  year: number;
}): PlayerWrappedArchetype {
  const {
    totalGames,
    shareableRawValue,
    unplayedGames,
    hasLastPlayedData,
    gamesTouchedInYear,
    totalLifetimeHours,
    topGameHours,
    familySpotlight,
    year,
  } = params;

  if (
    familySpotlight &&
    familySpotlight.playerSharePercent !== null &&
    familySpotlight.playerSharePercent >= 30
  ) {
    return {
      code: "FAMILY_PILLAR",
      title: "THE FAMILY PILLAR",
      subtitle: `Carrying ${round1(familySpotlight.playerSharePercent)}% of ${familySpotlight.familyName}'s pool`,
    };
  }

  if (
    totalLifetimeHours >= 80 &&
    topGameHours / Math.max(1, totalLifetimeHours) >= 0.48
  ) {
    return {
      code: "ONE_GAME_LOYALIST",
      title: "ONE-GAME LOYALIST",
      subtitle: `${Math.round((topGameHours / totalLifetimeHours) * 100)}% of lifetime hours in a single obsession`,
    };
  }

  if (hasLastPlayedData && gamesTouchedInYear >= 25) {
    return {
      code: "YEAR_EXPLORER",
      title: `${year} ROTATION KING`,
      subtitle: `Booted ${gamesTouchedInYear} different Steam titles across ${year}`,
    };
  }

  if (shareableRawValue >= 1200 || totalGames >= 120) {
    return {
      code: "VAULT_CURATOR",
      title: "THE VAULT CURATOR",
      subtitle: `${totalGames} games strong — built for Steam Family Sharing`,
    };
  }

  const unplayedPct =
    totalGames > 0 ? Math.round((unplayedGames / totalGames) * 100) : 0;
  return {
    code: "BACKLOG_GUARDIAN",
    title: "BACKLOG GUARDIAN",
    subtitle:
      unplayedGames > 0
        ? `${unplayedPct}% of library still sealed for a rainy day`
        : `Curated rotation with zero wasted shelf space`,
  };
}

export function computePlayerWrapped(
  lib: MemberLibrary,
  region: SteamRegion,
  steamLevel: number | null,
  familySpotlight: PlayerWrappedFamilySpotlight | null = null,
  year: number = WRAPPED_YEAR
): PlayerWrappedData {
  let totalRawValue = 0;
  let shareableRawValue = 0;
  let shareableGames = 0;
  let unplayedGames = 0;
  let totalMinutes = 0;
  let hasLastPlayedData = false;
  let gamesTouchedInYear = 0;

  const mapped: PlayerWrappedGame[] = lib.games.map((g) => {
    const mins = Math.max(0, g.playtimeMinutes ?? 0);
    const lastPlayed = Math.max(0, g.lastPlayedUnix ?? 0);
    if (lastPlayed > 0) hasLastPlayedData = true;

    const touched = isTouchedInYear(lastPlayed, year);
    if (touched) gamesTouchedInYear += 1;
    if (mins === 0) unplayedGames += 1;

    totalMinutes += mins;
    totalRawValue += g.rawPrice;
    if (!g.familySharingExcluded) {
      shareableGames += 1;
      shareableRawValue += g.rawPrice;
    }

    return {
      appid: g.appid,
      name: g.name,
      rawPrice: round2(g.rawPrice),
      isFree: g.isFree,
      familySharingExcluded: g.familySharingExcluded,
      playtimeHours: round1(mins / 60),
      lastPlayedUnix: lastPlayed,
      touchedInYear: touched,
      headerImage: g.headerImage,
    };
  });

  // Prefer games actually touched in `year`, ordered by lifetime hours then recency.
  // Fill remaining slots (or when Steam hid rtime_last_played) with top lifetime games.
  const touchedSorted = mapped
    .filter((g) => g.touchedInYear)
    .sort(
      (a, b) =>
        b.playtimeHours - a.playtimeHours ||
        b.lastPlayedUnix - a.lastPlayedUnix ||
        b.rawPrice - a.rawPrice
    );

  const untouchFallback = mapped
    .filter((g) => !g.touchedInYear && (g.playtimeHours > 0 || g.rawPrice > 0))
    .sort((a, b) => b.playtimeHours - a.playtimeHours || b.rawPrice - a.rawPrice);

  const spotlightGames = [...touchedSorted, ...untouchFallback].slice(0, 5);

  const topValueGame =
    [...mapped]
      .filter((g) => !g.isFree && g.rawPrice > 0)
      .sort((a, b) => b.rawPrice - a.rawPrice || b.playtimeHours - a.playtimeHours)[0] ??
    null;

  const mostPlayedOverall =
    [...mapped].sort((a, b) => b.playtimeHours - a.playtimeHours)[0] ?? null;

  const totalLifetimeHours = round1(totalMinutes / 60);
  const roundedTotalVal = round2(totalRawValue);
  const roundedShareVal = round2(shareableRawValue);

  const archetype = pickArchetype({
    totalGames: lib.games.length,
    shareableRawValue: roundedShareVal,
    unplayedGames,
    hasLastPlayedData,
    gamesTouchedInYear,
    totalLifetimeHours,
    topGameHours: mostPlayedOverall?.playtimeHours ?? 0,
    familySpotlight,
    year,
  });

  return {
    year,
    steamId64: lib.steamId64,
    personaName: lib.personaName,
    avatarUrl: lib.avatarUrl,
    profileUrl: lib.profileUrl,
    steamLevel,
    region,
    totalGames: lib.games.length,
    shareableGames,
    unplayedGames,
    hasLastPlayedData,
    gamesTouchedInYear,
    totalRawValue: roundedTotalVal,
    shareableRawValue: roundedShareVal,
    totalLifetimeHours,
    spotlightGames,
    topValueGame,
    archetype,
    familySpotlight,
  };
}

export function computeFamilyWrapped(params: {
  slug: string;
  familyName: string;
  region: SteamRegion;
  libraries: MemberLibrary[];
  analysis: FamilyAnalysis;
  year?: number;
}): FamilyWrappedData {
  const {
    slug,
    familyName,
    region,
    libraries,
    analysis,
    year = WRAPPED_YEAR,
  } = params;

  let hasLastPlayedData = false;
  let totalMinutes = 0;

  interface AggGame {
    appid: number;
    name: string;
    rawPrice: number;
    headerImage: string;
    ownerIds: Set<string>;
    touchedMemberIds: Set<string>;
    combinedMinutes: number;
  }

  const byApp = new Map<number, AggGame>();

  for (const lib of libraries) {
    for (const g of lib.games) {
      const mins = Math.max(0, g.playtimeMinutes ?? 0);
      const lastPlayed = Math.max(0, g.lastPlayedUnix ?? 0);
      if (lastPlayed > 0) hasLastPlayedData = true;
      totalMinutes += mins;

      let agg = byApp.get(g.appid);
      if (!agg) {
        agg = {
          appid: g.appid,
          name: g.name,
          rawPrice: g.rawPrice,
          headerImage: g.headerImage,
          ownerIds: new Set(),
          touchedMemberIds: new Set(),
          combinedMinutes: 0,
        };
        byApp.set(g.appid, agg);
      }
      agg.ownerIds.add(lib.steamId64);
      if (isTouchedInYear(lastPlayed, year)) {
        agg.touchedMemberIds.add(lib.steamId64);
      }
      agg.combinedMinutes += mins;
      if (g.rawPrice > agg.rawPrice) agg.rawPrice = g.rawPrice;
    }
  }

  let gamesTouchedInYear = 0;
  const allAgg: FamilyWrappedGame[] = [];

  for (const agg of byApp.values()) {
    if (agg.touchedMemberIds.size > 0) gamesTouchedInYear += 1;
    allAgg.push({
      appid: agg.appid,
      name: agg.name,
      rawPrice: round2(agg.rawPrice),
      headerImage: agg.headerImage,
      ownerCount: agg.ownerIds.size,
      touchedInYearCount: agg.touchedMemberIds.size,
      combinedLifetimeHours: round1(agg.combinedMinutes / 60),
    });
  }

  const spotlightGames = [...allAgg]
    .filter((g) => g.combinedLifetimeHours > 0 || g.touchedInYearCount > 0 || g.rawPrice > 0)
    .sort(
      (a, b) =>
        b.touchedInYearCount - a.touchedInYearCount ||
        b.combinedLifetimeHours - a.combinedLifetimeHours ||
        b.ownerCount - a.ownerCount ||
        b.rawPrice - a.rawPrice
    )
    .slice(0, 4);

  const topMember = [...analysis.members].sort(
    (a, b) => b.totalRawValue - a.totalRawValue || b.totalGames - a.totalGames
  )[0];

  const mvpContributor: FamilyWrappedMvp | null = topMember
    ? {
        memberId: topMember.memberId,
        name: topMember.name || topMember.personaName,
        avatarUrl: topMember.avatarUrl,
        sharePercent: round1(topMember.sharePercent),
        totalRawValue: round2(topMember.totalRawValue),
        exclusiveGames: topMember.exclusiveGames,
      }
    : null;

  const overlapValue = round2(
    Math.max(0, analysis.sumCopiesValue - analysis.uniqueCatalogValue)
  );

  return {
    year,
    slug,
    familyName,
    region,
    memberCount: libraries.length,
    memberAvatars: libraries.slice(0, 6).map((l) => ({
      name: l.member.name || l.personaName,
      avatarUrl: l.avatarUrl,
    })),
    uniqueCatalogGames: analysis.uniqueGamesCount,
    uniqueCatalogValue: round2(analysis.uniqueCatalogValue),
    sumCopiesValue: round2(analysis.sumCopiesValue),
    overlapValue,
    hasLastPlayedData,
    gamesTouchedInYear,
    combinedLifetimeHours: round1(totalMinutes / 60),
    mvpContributor,
    spotlightGames,
  };
}

const DEFAULT_WRAPPED_TOKEN_TTL_MS = 10 * 60 * 1000;

function resolveSigningSecret(explicit?: string): string | null {
  const s =
    explicit?.trim() ||
    process.env.DISCORD_LINK_SECRET?.trim() ||
    process.env.SESSION_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    "";
  return s.length >= 16 ? s : null;
}

/**
 * Signs a short-lived HMAC token authorizing `/api/og/wrapped/family` or
 * `/api/wrapped/family` to render a private family's Wrapped card (used by the Discord bot).
 */
export function signWrappedFamilyToken(
  slug: string,
  secret?: string,
  ttlMs: number = DEFAULT_WRAPPED_TOKEN_TTL_MS
): string | null {
  const key = resolveSigningSecret(secret);
  const cleanSlug = slug.trim();
  if (!key || !cleanSlug) return null;

  const payloadB64 = Buffer.from(
    JSON.stringify({
      purpose: "wrapped-family",
      slug: cleanSlug,
      exp: Date.now() + ttlMs,
    }),
    "utf8"
  ).toString("base64url");

  const sigB64 = crypto
    .createHmac("sha256", key)
    .update(payloadB64)
    .digest("base64url");

  return `${payloadB64}.${sigB64}`;
}

export function verifyWrappedFamilyToken(
  token: string | null | undefined,
  expectedSlug: string,
  secret?: string
): boolean {
  if (!token || !expectedSlug) return false;
  const key = resolveSigningSecret(secret);
  if (!key) return false;

  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return false;

  const expectedSigB64 = crypto
    .createHmac("sha256", key)
    .update(payloadB64)
    .digest("base64url");

  const actualBuf = Buffer.from(sigB64, "utf8");
  const expectedBuf = Buffer.from(expectedSigB64, "utf8");
  if (
    actualBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(actualBuf, expectedBuf)
  ) {
    return false;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8")
    ) as { purpose?: string; slug?: string; exp?: number };
    if (parsed.purpose !== "wrapped-family") return false;
    if (parsed.slug !== expectedSlug) return false;
    if (
      typeof parsed.exp !== "number" ||
      !Number.isFinite(parsed.exp) ||
      parsed.exp <= Date.now()
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}
