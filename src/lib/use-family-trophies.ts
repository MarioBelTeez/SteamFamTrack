"use client";

import { useMemo } from "react";
import {
  buildFamilyAchievements,
  buildPowerRankings,
  summarizeWaitlistLibrary,
} from "@/lib/leaderboard";
import {
  type FamilyAnalysis,
  type MemberLibrary,
  STEAM_REGIONS,
  type SteamRegion,
} from "@/lib/types";

/** What each trophy is for, in plain words. */
export const TROPHY_REASON: Record<string, string> = {
  "high-roller": "Pays the most per game",
  purist: "Highest part of games nobody else has",
  "crown-jewel": "Owns the priciest single game",
  "team-player": "Shares the most games with the others",
  "no-lifer": "Most hours played",
  "one-trick": "Most hours in one game",
  "biggest-whale": "Library worth the most",
  "library-king": "Most games to share",
  "exclusive-dealer": "Most games nobody else has",
  "target-locked": "Next in line to buy",
  "waitlist-challenger": "Would add the most from the waitlist",
};

/** The trophies are shared with the picture cards, which need the short forms. */
export const plainStat = (text: string) =>
  text.replace("/gm", " a game").replace(/ excl\.$/, " games");

export function formatTrophyMoney(val: number, region: SteamRegion): string {
  const sym = STEAM_REGIONS[region].symbol;
  if (region === "jp") {
    return `${sym}${Math.round(val).toLocaleString()}`;
  }
  return `${sym}${val.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/** The power ranking and the trophies, worked out the same way for every page that shows them. */
export function useFamilyTrophies(
  analysis: FamilyAnalysis,
  activeLibraries: MemberLibrary[],
  waitlistLibraries: MemberLibrary[],
  region: SteamRegion,
  includeExcluded: boolean
) {
  const memberIdentityById = useMemo(() => {
    const map = new Map<
      string,
      { avatarUrl: string; personaName: string; steamId64: string; name: string }
    >();

    for (const lib of activeLibraries) {
      map.set(lib.member.id, {
        avatarUrl: lib.avatarUrl,
        personaName: lib.personaName,
        steamId64: lib.steamId64,
        name: lib.member.name,
      });
    }

    for (const m of analysis.members) {
      const existing = map.get(m.memberId);
      map.set(m.memberId, {
        avatarUrl: m.avatarUrl || existing?.avatarUrl || "",
        personaName: m.personaName || existing?.personaName || m.name,
        steamId64: m.steamId64 || existing?.steamId64 || "",
        name: m.name,
      });
    }

    return map;
  }, [activeLibraries, analysis.members]);

  const activeAppIds = useMemo(() => {
    const ids = new Set<number>();
    for (const entry of analysis.catalog) {
      ids.add(entry.game.appid);
    }
    if (ids.size === 0) {
      for (const lib of activeLibraries) {
        for (const g of lib.games) {
          if (includeExcluded || !g.familySharingExcluded) {
            ids.add(g.appid);
          }
        }
      }
    }
    return ids;
  }, [analysis.catalog, activeLibraries, includeExcluded]);

  const waitlistSummaries = useMemo(
    () =>
      waitlistLibraries.map((lib) => ({
        lib,
        ...summarizeWaitlistLibrary(lib, activeAppIds, includeExcluded),
      })),
    [waitlistLibraries, activeAppIds, includeExcluded]
  );

  const rankings = useMemo(
    () => buildPowerRankings(analysis, waitlistSummaries, memberIdentityById, region),
    [analysis, waitlistSummaries, memberIdentityById, region]
  );

  const { achievements, trophyCounts } = useMemo(
    () =>
      buildFamilyAchievements(
        analysis,
        activeLibraries,
        waitlistSummaries,
        rankings,
        (val) => formatTrophyMoney(val, region),
        includeExcluded
      ),
    [analysis, activeLibraries, waitlistSummaries, rankings, region, includeExcluded]
  );

  return { rankings, achievements, trophyCounts };
}
