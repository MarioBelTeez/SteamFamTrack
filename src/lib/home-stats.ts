// Public numbers for the start screen. Everything here is aggregate or
// anonymous: no names, avatars, Steam IDs or Discord IDs leave the server.

export const LFG_TEASER_MIN = 3;
const LFG_TEASER_MAX = 3;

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
  families: number;
  players: number;
  lookingForFamily: number;
  openSpots: number;
  lfgTeasers: LfgTeaser[];
}

export function countPlayers(rows: { steam_id64: string | null }[]): number {
  return new Set(rows.map((r) => r.steam_id64).filter(Boolean)).size;
}

export function countLfg(rows: LfgRow[]): { looking: number; openSpots: number } {
  let looking = 0;
  let openSpots = 0;
  for (const r of rows) {
    if (r.kind === "solo") looking += 1;
    else if (Array.isArray(r.open_seats)) openSpots += r.open_seats.length;
  }
  return { looking, openSpots };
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
