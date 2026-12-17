// Pure LFG Phase 2 matching rules.
// No runtime imports: this module is unit-tested with node --test.

import type { LfgSeeking, OpenSeat } from "./lfg";

const MAX_FAMILY_MEMBERS = 6;

export interface MatchProfile {
  id: string;
  kind: "solo" | "family";
  country: string;
  status: "active" | "paused" | "dm_blocked";
  seeking: LfgSeeking | null;
  openSeats: OpenSeat[] | null;
  ownedAppids: number[];
  wishlistAppids: number[];
  contactSteamId64?: string;
  memberSteamIds?: string[];
}

export interface Candidate {
  aId: string;
  bId: string;
  score: number;
}

export type MatchStatus = "notified" | "matched" | "passed" | "expired";
export type Side = "a" | "b";
export type Response = "accept" | "pass";

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;
const MAX_SEAT_UNLOCK_DAYS = 60;

function parseIsoUtcMs(value: string): number | null {
  const m = ISO_DATE.exec(value);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const ms = Date.UTC(y, mo - 1, d);
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== mo - 1 ||
    check.getUTCDate() !== d
  ) {
    return null;
  }
  return ms;
}

function hasSeatSoon(openSeats: OpenSeat[] | null, today: string): boolean {
  if (!openSeats || openSeats.length === 0) return false;
  const todayMs = parseIsoUtcMs(today);
  if (todayMs === null) return false;
  const cutoffMs = todayMs + MAX_SEAT_UNLOCK_DAYS * MS_PER_DAY;
  return openSeats.some((seat) => {
    if (seat.unlocksOn === null) return true;
    const unlockMs = parseIsoUtcMs(seat.unlocksOn);
    return unlockMs !== null && unlockMs <= cutoffMs;
  });
}

/**
 * Seat math only. Every active roster row takes a seat, confirmed or not; confirmation
 * decides whose library counts (see libraryContributors), never whether a family can list.
 */
export function isFamilyRosterListable(args: {
  ownerSteamId64: string | null;
  activeMemberSteamIds: Array<string | null>;
  openSeatsCount: number;
  /** Members a replacement listing names; empty for a plain open-seats listing. */
  replaceMemberSteamIds: string[];
}): boolean {
  const { ownerSteamId64, activeMemberSteamIds, openSeatsCount, replaceMemberSteamIds } = args;
  if (!ownerSteamId64) return false;
  const size = activeMemberSteamIds.length;
  if (size < 1 || size > MAX_FAMILY_MEMBERS) return false;
  if (openSeatsCount < 1) return false;

  if (replaceMemberSteamIds.length > 0) {
    return (
      size === MAX_FAMILY_MEMBERS &&
      new Set(replaceMemberSteamIds).size === replaceMemberSteamIds.length &&
      replaceMemberSteamIds.length < MAX_FAMILY_MEMBERS &&
      openSeatsCount === replaceMemberSteamIds.length &&
      replaceMemberSteamIds.every((id) => activeMemberSteamIds.includes(id))
    );
  }
  return size < MAX_FAMILY_MEMBERS && openSeatsCount <= MAX_FAMILY_MEMBERS - size;
}

/**
 * Whose Steam data LFG may read for a family: the owner plus members who confirmed
 * through the invite link. Unconfirmed and unresolved members are never fetched.
 */
export function libraryContributors(args: {
  ownerSteamId64: string;
  activeMemberSteamIds: Array<string | null>;
  confirmedSteamIds: Set<string>;
}): string[] {
  const out = [args.ownerSteamId64];
  for (const sid of args.activeMemberSteamIds) {
    if (sid && sid !== args.ownerSteamId64 && args.confirmedSteamIds.has(sid) && !out.includes(sid)) {
      out.push(sid);
    }
  }
  return out;
}

export interface ContributorSnapshot {
  steamId64: string;
  visibility: { profile: boolean; gameDetails: boolean; wishlist: boolean; allPublic: boolean };
  ownedAppids: number[];
  wishlistAppids: number[];
}

/**
 * The family's combined library. The owner must be fully public; other contributors
 * add whatever Steam shows publicly, and a private one is simply left out.
 */
export function familyLibrary(
  ownerSteamId64: string,
  snaps: ContributorSnapshot[]
): { ownerPublic: boolean; ownedAppids: number[]; wishlistAppids: number[]; sharingSteamIds: string[] } {
  const owner = snaps.find((s) => s.steamId64 === ownerSteamId64);
  const owned = new Set<number>();
  const wish = new Set<number>();
  const sharing: string[] = [];
  for (const s of snaps) {
    if (!s.visibility.profile || !s.visibility.gameDetails) continue;
    s.ownedAppids.forEach((id) => owned.add(id));
    if (s.visibility.wishlist) s.wishlistAppids.forEach((id) => wish.add(id));
    sharing.push(s.steamId64);
  }
  return {
    ownerPublic: owner?.visibility.allPublic === true,
    ownedAppids: [...owned].sort((x, y) => x - y),
    wishlistAppids: [...wish].sort((x, y) => x - y),
    sharingSteamIds: sharing,
  };
}

export function isPairAllowed(
  a: MatchProfile,
  b: MatchProfile,
  today: string
): boolean {
  if (a.id === b.id) return false;
  if (a.status !== "active" || b.status !== "active") return false;
  if (a.country !== b.country) return false;
  if (
    a.contactSteamId64 &&
    b.contactSteamId64 &&
    a.contactSteamId64 === b.contactSteamId64
  ) {
    return false;
  }

  if (a.kind === "family" && b.kind === "family") return false;

  if (a.kind === "solo" && b.kind === "solo") {
    const aOk = a.seeking === "start_family" || a.seeking === "either";
    const bOk = b.seeking === "start_family" || b.seeking === "either";
    return aOk && bOk;
  }

  const solo = a.kind === "solo" ? a : b;
  const family = a.kind === "family" ? a : b;
  if (
    solo.contactSteamId64 &&
    family.memberSteamIds?.includes(solo.contactSteamId64)
  ) {
    return false;
  }
  if (solo.seeking !== "join_family" && solo.seeking !== "either") {
    return false;
  }
  return hasSeatSoon(family.openSeats, today);
}

export function gainsFor(
  giverOwned: number[],
  receiverWishlist: number[]
): number[] {
  if (giverOwned.length === 0 || receiverWishlist.length === 0) return [];
  const ownedSet = new Set(giverOwned);
  const hits = new Set<number>();
  for (const appid of receiverWishlist) {
    if (ownedSet.has(appid)) hits.add(appid);
  }
  return Array.from(hits).sort((x, y) => x - y);
}

export function scoreMatch(aGains: number, bGains: number): number {
  if (aGains < 1 || bGains < 1) return 0;
  return Math.sqrt(aGains * bGains);
}

export function orderPair(x: string, y: string): [string, string] {
  return x < y ? [x, y] : [y, x];
}

export function selectNewMatches(args: {
  candidates: Candidate[];
  openCount: Map<string, number>;
  createdToday: Map<string, number>;
  dailyCap: number;
  openCap: number;
}): Candidate[] {
  const open = new Map(args.openCount);
  const daily = new Map(args.createdToday);
  const sorted = [...args.candidates].sort((x, y) => y.score - x.score);
  const picked: Candidate[] = [];

  for (const c of sorted) {
    const aOpen = open.get(c.aId) ?? 0;
    const bOpen = open.get(c.bId) ?? 0;
    const aDaily = daily.get(c.aId) ?? 0;
    const bDaily = daily.get(c.bId) ?? 0;
    if (
      aOpen >= args.openCap ||
      bOpen >= args.openCap ||
      aDaily >= args.dailyCap ||
      bDaily >= args.dailyCap
    ) {
      continue;
    }
    picked.push(c);
    open.set(c.aId, aOpen + 1);
    open.set(c.bId, bOpen + 1);
    daily.set(c.aId, aDaily + 1);
    daily.set(c.bId, bDaily + 1);
  }

  return picked;
}

export function decideResponse(args: {
  status: MatchStatus;
  side: Side;
  response: Response;
  aResponse: Response | null;
  bResponse: Response | null;
}):
  | { ok: false; reason: "closed" | "already_answered" }
  | { ok: true; nextStatus: MatchStatus; revealNow: boolean } {
  if (args.status !== "notified") {
    return { ok: false, reason: "closed" };
  }
  const ownPrev = args.side === "a" ? args.aResponse : args.bResponse;
  if (ownPrev !== null) {
    return { ok: false, reason: "already_answered" };
  }
  if (args.response === "pass") {
    return { ok: true, nextStatus: "passed", revealNow: false };
  }
  const otherPrev = args.side === "a" ? args.bResponse : args.aResponse;
  if (otherPrev === "accept") {
    return { ok: true, nextStatus: "matched", revealNow: true };
  }
  return { ok: true, nextStatus: "notified", revealNow: false };
}
