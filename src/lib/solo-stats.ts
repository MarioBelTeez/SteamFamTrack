import type { FamilyAnalysis, MemberLibrary } from "./types";

export interface SoloStats {
  games: number;
  onlyYours: number;
  /** Library value in the selected region's currency, before discounts. */
  value: number;
  sharePercent: number;
  equalSharePercent: number;
  /** 1 is the biggest contributor. */
  rank: number;
  familySize: number;
  isUpNext: boolean;
  /** Null when Steam hides this person's playtime. */
  hours: number | null;
  neverPlayed: number | null;
  mostPlayed: { name: string; hours: number } | null;
}

/** One person's own numbers inside the loaded family; null when they hold no seat in it. */
export function soloStats(
  analysis: FamilyAnalysis | null,
  libraries: readonly MemberLibrary[],
  steamId64: string | undefined,
  includeExcluded = false
): SoloStats | null {
  if (!analysis || !steamId64) return null;
  const me = analysis.members.find((m) => m.steamId64 === steamId64);
  if (!me) return null;

  // The same games the family's numbers count, so the rows add up.
  const library = libraries.find((l) => l.steamId64 === steamId64);
  const games = (library?.games ?? []).filter((g) => includeExcluded || !g.familySharingExcluded);
  // Hours count everything they played, free and unshareable games too, like on Steam.
  const played = [...(library?.games ?? []), ...(library?.freeGamesPlayed ?? [])];
  const minutes = played.reduce((sum, g) => sum + (g.playtimeMinutes ?? 0), 0);
  // Steam sends 0 for every game when playtime is private, so no minutes means unknown.
  const known = minutes > 0;
  const top = known
    ? played.reduce((a, b) => ((b.playtimeMinutes ?? 0) > (a.playtimeMinutes ?? 0) ? b : a))
    : null;

  return {
    games: me.totalGames,
    onlyYours: me.exclusiveGames,
    value: me.totalRawValue,
    sharePercent: me.sharePercent,
    equalSharePercent: analysis.fairness.expectedSharePercent,
    rank: 1 + analysis.members.filter((m) => m.sharePercent > me.sharePercent).length,
    familySize: analysis.members.length,
    isUpNext: analysis.fairness.upNextMemberId === me.memberId,
    hours: known ? Math.round(minutes / 60) : null,
    neverPlayed: known ? games.filter((g) => !g.playtimeMinutes).length : null,
    mostPlayed: top
      ? { name: top.name, hours: Math.round((top.playtimeMinutes ?? 0) / 60) }
      : null,
  };
}
