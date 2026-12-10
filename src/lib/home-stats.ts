// Public numbers for the start screen. Everything here is aggregate or
// anonymous: no names, avatars, Steam IDs or Discord IDs leave the server.

export const LFG_TEASER_MIN = 3;
const LFG_TEASER_MAX = 3;

export interface SnapshotRow {
  family_id: string;
  snapshot_month: string;
  unique_games_count: number;
}

export interface LfgRow {
  kind: "solo" | "family";
  country: string;
  seeking: string | null;
  open_seats: unknown;
  owned_appids: number[] | null;
}

export interface LfgTeaser {
  kind: "solo" | "family";
  country: string;
  seeking: string | null;
  openSeats: number | null;
  gamesOwned: number;
}

export interface HomeStats {
  gamesTracked: number;
  players: number;
  lfgOpen: number;
  lfgTeasers: LfgTeaser[];
}

export function latestGamesTracked(rows: SnapshotRow[]): number {
  const latest = new Map<string, SnapshotRow>();
  for (const row of rows) {
    const seen = latest.get(row.family_id);
    if (!seen || row.snapshot_month > seen.snapshot_month) latest.set(row.family_id, row);
  }
  let total = 0;
  for (const row of latest.values()) total += row.unique_games_count;
  return total;
}

export function countPlayers(rows: { steam_id64: string | null }[]): number {
  return new Set(rows.map((r) => r.steam_id64).filter(Boolean)).size;
}

/** Newest-first rows in; nothing out until enough people are looking. */
export function pickLfgTeasers(rows: LfgRow[]): LfgTeaser[] {
  if (rows.length < LFG_TEASER_MIN) return [];
  return rows.slice(0, LFG_TEASER_MAX).map((r) => ({
    kind: r.kind,
    country: r.country,
    seeking: r.kind === "solo" ? r.seeking : null,
    openSeats: Array.isArray(r.open_seats) ? r.open_seats.length : null,
    gamesOwned: r.owned_appids?.length ?? 0,
  }));
}
