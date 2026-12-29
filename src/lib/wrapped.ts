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

export interface PlayerWrappedAchievementHighlight {
  appid: number;
  gameName: string;
  apiname: string;
  name: string;
  description: string;
  globalPercent: number;
  unlockTime: number;
}

export interface PlayerWrappedAchievements {
  scannedGames: number;
  totalUnlockedInYear: number;
  perfectedGames: number;
  /** 12-element array [Jan..Dec] of achievements unlocked in `year`. */
  monthlyUnlocks: number[];
  rarestAchievement: PlayerWrappedAchievementHighlight | null;
}

export interface PlayerWrappedValueSplit {
  /** Raw store value of games booted in `year`. */
  activeYearValue: number;
  /** Raw store value of played games NOT booted in `year`. */
  dormantPlayedValue: number;
  /** Raw store value of 0-minute unplayed games. */
  unplayedValue: number;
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
  valueSplit: PlayerWrappedValueSplit;
  achievements: PlayerWrappedAchievements | null;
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

export interface FamilyWrappedArchetype {
  code:
    | "ONE_CARRY_DYNASTY"
    | "CO_OP_HIVEMIND"
    | "WHALE_SYNDICATE"
    | "BACKLOG_CARTEL"
    | "BALANCED_COUNCIL";
  title: string;
  subtitle: string;
}

export interface FamilyWrappedMemberStanding {
  memberId: string;
  steamId64: string;
  name: string;
  avatarUrl: string;
  sharePercent: number;
  totalRawValue: number;
  totalGames: number;
  exclusiveGames: number;
  gamesTouchedInYear: number;
  lifetimeHours: number;
  roleBadge: "THE CARRY" | "CORE PILLAR" | "FAIR SHARE" | "POOL RIDER";
}

export interface FamilyWrappedAchievementHighlight
  extends PlayerWrappedAchievementHighlight {
  unlockedBy: string;
}

export interface FamilyWrappedAchievements {
  scannedGames: number;
  totalUnlockedInYear: number;
  perfectedGames: number;
  /** 12-element array [Jan..Dec] of squad achievements unlocked in `year`. */
  monthlyUnlocks: number[];
  rarestAchievement: FamilyWrappedAchievementHighlight | null;
}

export interface FamilyWrappedData {
  year: number;
  slug: string;
  /** Resolved SteamID64s when generated ad-hoc without a saved DB slug */
  adHocSteamIds?: string[];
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
  /** Unique games booted by 2+ squad members in `year` */
  sharedObsessionsCount: number;
  /** Unique shareable games with 0 combined minutes across all owners */
  unplayedPoolGames: number;
  combinedLifetimeHours: number;
  mvpContributor: FamilyWrappedMvp | null;
  spotlightGames: FamilyWrappedGame[];
  archetype: FamilyWrappedArchetype;
  memberStandings: FamilyWrappedMemberStanding[];
  valueSplit: PlayerWrappedValueSplit;
  achievements: FamilyWrappedAchievements | null;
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

export interface RawGameAchievementInput {
  appid: number;
  gameName: string;
  achievements: Array<{
    apiname: string;
    achieved: number;
    unlocktime?: number;
    name?: string;
    description?: string;
  }>;
  globalPercentages: Record<string, number>;
}

export function summarizePlayerAchievements(
  inputs: RawGameAchievementInput[],
  year: number = WRAPPED_YEAR
): PlayerWrappedAchievements | null {
  if (!inputs.length) return null;

  const monthlyUnlocks = Array<number>(12).fill(0);
  let totalUnlockedInYear = 0;
  let perfectedGames = 0;
  let rarest: PlayerWrappedAchievementHighlight | null = null;

  const startSec = Date.UTC(year, 0, 1, 0, 0, 0) / 1000;
  const endSec = Date.UTC(year + 1, 0, 1, 0, 0, 0) / 1000;

  for (const game of inputs) {
    const list = game.achievements;
    if (!list.length) continue;

    let unlockedTotal = 0;
    for (const ach of list) {
      if (ach.achieved !== 1) continue;
      unlockedTotal += 1;

      const ts = Number(ach.unlocktime) || 0;
      if (ts >= startSec && ts < endSec) {
        totalUnlockedInYear += 1;
        const month = new Date(ts * 1000).getUTCMonth();
        if (month >= 0 && month < 12) {
          monthlyUnlocks[month] += 1;
        }

        const pctRaw = game.globalPercentages[ach.apiname];
        if (typeof pctRaw === "number" && Number.isFinite(pctRaw)) {
          const pct = Math.round(pctRaw * 10) / 10;
          if (
            !rarest ||
            pct < rarest.globalPercent ||
            (pct === rarest.globalPercent && ts > rarest.unlockTime)
          ) {
            rarest = {
              appid: game.appid,
              gameName: game.gameName,
              apiname: ach.apiname,
              name: (ach.name || ach.apiname).trim(),
              description: (ach.description || "").trim(),
              globalPercent: pct,
              unlockTime: ts,
            };
          }
        }
      }
    }

    if (unlockedTotal === list.length) {
      perfectedGames += 1;
    }
  }

  return {
    scannedGames: inputs.length,
    totalUnlockedInYear,
    perfectedGames,
    monthlyUnlocks,
    rarestAchievement: rarest,
  };
}

export function computePlayerWrapped(
  lib: MemberLibrary,
  region: SteamRegion,
  steamLevel: number | null,
  familySpotlight: PlayerWrappedFamilySpotlight | null = null,
  year: number = WRAPPED_YEAR,
  achievements: PlayerWrappedAchievements | null = null
): PlayerWrappedData {
  let totalRawValue = 0;
  let shareableRawValue = 0;
  let shareableGames = 0;
  let unplayedGames = 0;
  let totalMinutes = 0;
  let hasLastPlayedData = false;
  let gamesTouchedInYear = 0;
  let activeYearValue = 0;
  let dormantPlayedValue = 0;
  let unplayedValue = 0;

  const toWrappedGame = (g: MemberLibrary["games"][number]): PlayerWrappedGame => ({
    appid: g.appid,
    name: g.name,
    rawPrice: round2(g.rawPrice),
    isFree: g.isFree,
    familySharingExcluded: g.familySharingExcluded,
    playtimeHours: round1(Math.max(0, g.playtimeMinutes ?? 0) / 60),
    lastPlayedUnix: Math.max(0, g.lastPlayedUnix ?? 0),
    touchedInYear: isTouchedInYear(Math.max(0, g.lastPlayedUnix ?? 0), year),
    headerImage: g.headerImage,
  });

  const mapped: PlayerWrappedGame[] = lib.games.map((g) => {
    const mins = Math.max(0, g.playtimeMinutes ?? 0);
    const lastPlayed = Math.max(0, g.lastPlayedUnix ?? 0);
    if (lastPlayed > 0) hasLastPlayedData = true;

    const touched = isTouchedInYear(lastPlayed, year);
    if (touched) gamesTouchedInYear += 1;
    if (mins === 0) unplayedGames += 1;

    if (touched) {
      activeYearValue += g.rawPrice;
    } else if (mins === 0) {
      unplayedValue += g.rawPrice;
    } else {
      dormantPlayedValue += g.rawPrice;
    }

    totalMinutes += mins;
    totalRawValue += g.rawPrice;
    if (!g.familySharingExcluded) {
      shareableGames += 1;
      shareableRawValue += g.rawPrice;
    }

    return toWrappedGame(g);
  });

  // Free games add their hours and can be a favourite, but aren't part of the library.
  const freePlayed = lib.freeGamesPlayed ?? [];
  for (const g of freePlayed) totalMinutes += Math.max(0, g.playtimeMinutes ?? 0);
  const played = [...mapped, ...freePlayed.map(toWrappedGame)];

  // Prefer games actually touched in `year`, ordered by lifetime hours then recency.
  // Fill remaining slots (or when Steam hid rtime_last_played) with top lifetime games.
  const touchedSorted = played
    .filter((g) => g.touchedInYear)
    .sort(
      (a, b) =>
        b.playtimeHours - a.playtimeHours ||
        b.lastPlayedUnix - a.lastPlayedUnix ||
        b.rawPrice - a.rawPrice
    );

  const untouchFallback = played
    .filter((g) => !g.touchedInYear && (g.playtimeHours > 0 || g.rawPrice > 0))
    .sort((a, b) => b.playtimeHours - a.playtimeHours || b.rawPrice - a.rawPrice);

  const spotlightGames = [...touchedSorted, ...untouchFallback].slice(0, 5);

  const topValueGame =
    [...mapped]
      .filter((g) => !g.isFree && g.rawPrice > 0)
      .sort((a, b) => b.rawPrice - a.rawPrice || b.playtimeHours - a.playtimeHours)[0] ??
    null;

  const mostPlayedOverall =
    [...played].sort((a, b) => b.playtimeHours - a.playtimeHours)[0] ?? null;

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
    valueSplit: {
      activeYearValue: round2(activeYearValue),
      dormantPlayedValue: round2(dormantPlayedValue),
      unplayedValue: round2(unplayedValue),
    },
    achievements,
  };
}

export interface RawFamilyGameAchievementInput extends RawGameAchievementInput {
  memberName: string;
}

export function summarizeFamilyAchievements(
  inputs: RawFamilyGameAchievementInput[],
  year: number = WRAPPED_YEAR
): FamilyWrappedAchievements | null {
  if (!inputs.length) return null;

  const monthlyUnlocks = Array<number>(12).fill(0);
  let totalUnlockedInYear = 0;
  let perfectedGames = 0;
  let rarest: FamilyWrappedAchievementHighlight | null = null;

  const startSec = Date.UTC(year, 0, 1, 0, 0, 0) / 1000;
  const endSec = Date.UTC(year + 1, 0, 1, 0, 0, 0) / 1000;

  for (const game of inputs) {
    const list = game.achievements;
    if (!list.length) continue;

    let unlockedTotal = 0;
    for (const ach of list) {
      if (ach.achieved !== 1) continue;
      unlockedTotal += 1;

      const ts = Number(ach.unlocktime) || 0;
      if (ts >= startSec && ts < endSec) {
        totalUnlockedInYear += 1;
        const month = new Date(ts * 1000).getUTCMonth();
        if (month >= 0 && month < 12) {
          monthlyUnlocks[month] += 1;
        }

        const pctRaw = game.globalPercentages[ach.apiname];
        if (typeof pctRaw === "number" && Number.isFinite(pctRaw)) {
          const pct = Math.round(pctRaw * 10) / 10;
          if (
            !rarest ||
            pct < rarest.globalPercent ||
            (pct === rarest.globalPercent && ts > rarest.unlockTime)
          ) {
            rarest = {
              appid: game.appid,
              gameName: game.gameName,
              apiname: ach.apiname,
              name: (ach.name || ach.apiname).trim(),
              description: (ach.description || "").trim(),
              globalPercent: pct,
              unlockTime: ts,
              unlockedBy: game.memberName,
            };
          }
        }
      }
    }

    if (unlockedTotal === list.length) {
      perfectedGames += 1;
    }
  }

  return {
    scannedGames: inputs.length,
    totalUnlockedInYear,
    perfectedGames,
    monthlyUnlocks,
    rarestAchievement: rarest,
  };
}

function pickFamilyArchetype(params: {
  memberCount: number;
  mvpSharePercent: number;
  mvpName: string | null;
  sharedObsessionsCount: number;
  uniqueCatalogGames: number;
  uniqueCatalogValue: number;
  unplayedValue: number;
  year: number;
}): FamilyWrappedArchetype {
  const {
    memberCount,
    mvpSharePercent,
    mvpName,
    sharedObsessionsCount,
    uniqueCatalogGames,
    uniqueCatalogValue,
    unplayedValue,
    year,
  } = params;

  if (memberCount >= 2 && mvpSharePercent >= 46 && mvpName) {
    return {
      code: "ONE_CARRY_DYNASTY",
      title: "ONE-CARRY DYNASTY",
      subtitle: `${mvpName} single-handedly funds ${mvpSharePercent}% of the shared pool`,
    };
  }

  if (sharedObsessionsCount >= 3) {
    return {
      code: "CO_OP_HIVEMIND",
      title: "CO-OP HIVEMIND",
      subtitle: `${sharedObsessionsCount} games booted by multiple squad members in ${year}`,
    };
  }

  if (uniqueCatalogGames >= 250 || uniqueCatalogValue >= 1800) {
    return {
      code: "WHALE_SYNDICATE",
      title: "THE WHALE SYNDICATE",
      subtitle: `${uniqueCatalogGames} unique shareable titles pooled into one mega-vault`,
    };
  }

  const unplayedRatio =
    uniqueCatalogValue > 0 ? unplayedValue / uniqueCatalogValue : 0;
  if (unplayedRatio >= 0.4) {
    return {
      code: "BACKLOG_CARTEL",
      title: "BACKLOG CARTEL",
      subtitle: `${Math.round(unplayedRatio * 100)}% of the family pool sits untouched for a rainy day`,
    };
  }

  return {
    code: "BALANCED_COUNCIL",
    title: "BALANCED COUNCIL",
    subtitle: `Even contribution spread across ${memberCount} active Steam Family seats`,
  };
}

export function computeFamilyWrapped(params: {
  slug: string;
  adHocSteamIds?: string[];
  familyName: string;
  region: SteamRegion;
  libraries: MemberLibrary[];
  analysis: FamilyAnalysis;
  year?: number;
  achievements?: FamilyWrappedAchievements | null;
}): FamilyWrappedData {
  const {
    slug,
    adHocSteamIds,
    familyName,
    region,
    libraries,
    analysis,
    year = WRAPPED_YEAR,
    achievements = null,
  } = params;

  let hasLastPlayedData = false;
  let totalMinutes = 0;

  interface AggGame {
    appid: number;
    name: string;
    rawPrice: number;
    familySharingExcluded: boolean;
    headerImage: string;
    ownerIds: Set<string>;
    touchedMemberIds: Set<string>;
    combinedMinutes: number;
  }

  const byApp = new Map<number, AggGame>();
  const memberStatsBySteam = new Map<
    string,
    { touchedInYear: number; lifetimeMinutes: number }
  >();

  for (const lib of libraries) {
    let memberTouched = 0;
    let memberMins = 0;

    for (const g of lib.games) {
      const mins = Math.max(0, g.playtimeMinutes ?? 0);
      const lastPlayed = Math.max(0, g.lastPlayedUnix ?? 0);
      if (lastPlayed > 0) hasLastPlayedData = true;
      totalMinutes += mins;
      memberMins += mins;

      const touched = isTouchedInYear(lastPlayed, year);
      if (touched) memberTouched += 1;

      let agg = byApp.get(g.appid);
      if (!agg) {
        agg = {
          appid: g.appid,
          name: g.name,
          rawPrice: g.rawPrice,
          familySharingExcluded: g.familySharingExcluded,
          headerImage: g.headerImage,
          ownerIds: new Set(),
          touchedMemberIds: new Set(),
          combinedMinutes: 0,
        };
        byApp.set(g.appid, agg);
      }
      agg.ownerIds.add(lib.steamId64);
      if (touched) {
        agg.touchedMemberIds.add(lib.steamId64);
      }
      if (!g.familySharingExcluded) {
        agg.familySharingExcluded = false;
      }
      agg.combinedMinutes += mins;
      if (g.rawPrice > agg.rawPrice) agg.rawPrice = g.rawPrice;
    }

    // Free games add hours only.
    for (const g of lib.freeGamesPlayed ?? []) {
      const mins = Math.max(0, g.playtimeMinutes ?? 0);
      totalMinutes += mins;
      memberMins += mins;
    }

    memberStatsBySteam.set(lib.steamId64, {
      touchedInYear: memberTouched,
      lifetimeMinutes: memberMins,
    });
  }

  let gamesTouchedInYear = 0;
  let sharedObsessionsCount = 0;
  let unplayedPoolGames = 0;
  let activeYearValue = 0;
  let dormantPlayedValue = 0;
  let unplayedValue = 0;
  const allAgg: FamilyWrappedGame[] = [];

  for (const agg of byApp.values()) {
    if (agg.touchedMemberIds.size > 0) gamesTouchedInYear += 1;
    if (agg.touchedMemberIds.size >= 2) sharedObsessionsCount += 1;

    if (!agg.familySharingExcluded) {
      if (agg.touchedMemberIds.size > 0) {
        activeYearValue += agg.rawPrice;
      } else if (agg.combinedMinutes === 0) {
        unplayedPoolGames += 1;
        unplayedValue += agg.rawPrice;
      } else {
        dormantPlayedValue += agg.rawPrice;
      }
    }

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
    .filter(
      (g) =>
        g.combinedLifetimeHours > 0 ||
        g.touchedInYearCount > 0 ||
        g.rawPrice > 0
    )
    .sort(
      (a, b) =>
        b.touchedInYearCount - a.touchedInYearCount ||
        b.combinedLifetimeHours - a.combinedLifetimeHours ||
        b.ownerCount - a.ownerCount ||
        b.rawPrice - a.rawPrice
    )
    .slice(0, 6);

  const sortedMembers = [...analysis.members].sort(
    (a, b) => b.totalRawValue - a.totalRawValue || b.totalGames - a.totalGames
  );
  const topMember = sortedMembers[0];
  const fairShare = libraries.length > 0 ? 100 / libraries.length : 100;

  const memberStandings: FamilyWrappedMemberStanding[] = sortedMembers.map(
    (m, idx) => {
      const mStats = memberStatsBySteam.get(m.steamId64);
      const share = round1(m.sharePercent);
      let roleBadge: FamilyWrappedMemberStanding["roleBadge"] = "FAIR SHARE";
      if (idx === 0 && libraries.length >= 2 && share >= fairShare * 1.15) {
        roleBadge = "THE CARRY";
      } else if (share >= fairShare * 0.95) {
        roleBadge = "CORE PILLAR";
      } else if (share < fairShare * 0.55) {
        roleBadge = "POOL RIDER";
      }
      return {
        memberId: m.memberId,
        steamId64: m.steamId64,
        name: m.name || m.personaName,
        avatarUrl: m.avatarUrl,
        sharePercent: share,
        totalRawValue: round2(m.totalRawValue),
        totalGames: m.totalGames,
        exclusiveGames: m.exclusiveGames,
        gamesTouchedInYear: mStats?.touchedInYear ?? 0,
        lifetimeHours: round1((mStats?.lifetimeMinutes ?? 0) / 60),
        roleBadge,
      };
    }
  );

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
  const roundedUniqueValue = round2(analysis.uniqueCatalogValue);
  const roundedUnplayedValue = round2(unplayedValue);

  const archetype = pickFamilyArchetype({
    memberCount: libraries.length,
    mvpSharePercent: mvpContributor?.sharePercent ?? 0,
    mvpName: mvpContributor?.name ?? null,
    sharedObsessionsCount,
    uniqueCatalogGames: analysis.uniqueGamesCount,
    uniqueCatalogValue: roundedUniqueValue,
    unplayedValue: roundedUnplayedValue,
    year,
  });

  return {
    year,
    slug,
    ...(adHocSteamIds ? { adHocSteamIds } : {}),
    familyName,
    region,
    memberCount: libraries.length,
    memberAvatars: libraries.slice(0, 6).map((l) => ({
      name: l.member.name || l.personaName,
      avatarUrl: l.avatarUrl,
    })),
    uniqueCatalogGames: analysis.uniqueGamesCount,
    uniqueCatalogValue: roundedUniqueValue,
    sumCopiesValue: round2(analysis.sumCopiesValue),
    overlapValue,
    hasLastPlayedData,
    gamesTouchedInYear,
    sharedObsessionsCount,
    unplayedPoolGames,
    combinedLifetimeHours: round1(totalMinutes / 60),
    mvpContributor,
    spotlightGames,
    archetype,
    memberStandings,
    valueSplit: {
      activeYearValue: round2(activeYearValue),
      dormantPlayedValue: round2(dormantPlayedValue),
      unplayedValue: roundedUnplayedValue,
    },
    achievements,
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
