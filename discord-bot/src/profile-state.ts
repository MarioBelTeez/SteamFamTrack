/**
 * Pure state + guard helpers for the interactive /profile card (v2).
 * Card state lives entirely in component customIds, so controls keep working
 * across bot restarts and no per-message state has to be stored.
 */

export const PROFILE_VIEWS = ["overview", "value", "played"] as const;
export type ProfileView = (typeof PROFILE_VIEWS)[number];

export const PROFILE_REGIONS = ["ma", "us", "eu", "gb", "br", "jp"] as const;
export type ProfileRegion = (typeof PROFILE_REGIONS)[number];

/** v = switch view, r = switch region, c = compare with me, a = launch activity */
export const PROFILE_ACTIONS = ["v", "r", "c", "a"] as const;
export type ProfileAction = (typeof PROFILE_ACTIONS)[number];

export const PROFILE_CUSTOM_ID_PREFIX = "pf";

/** Card controls stop accepting edits after this long (prevents ancient cards being re-rendered). */
export const PROFILE_CARD_TTL_MS = 60 * 60 * 1000;
/** Minimum gap between two card re-renders by the same user. */
export const PROFILE_EDIT_COOLDOWN_MS = 4_000;
/** Minimum gap between two compare lookups by the same user (each costs 2 profile fetches). */
export const PROFILE_COMPARE_COOLDOWN_MS = 20_000;

export interface ProfileCardState {
  ownerId: string;
  steamId64: string;
  region: ProfileRegion;
  view: ProfileView;
}

export interface DecodedProfileCustomId extends ProfileCardState {
  action: ProfileAction;
}

const SNOWFLAKE_RE = /^\d{17,20}$/;
const STEAM_ID64_RE = /^\d{17}$/;

export function isProfileView(v: unknown): v is ProfileView {
  return typeof v === "string" && (PROFILE_VIEWS as readonly string[]).includes(v);
}

export function isProfileRegion(v: unknown): v is ProfileRegion {
  return typeof v === "string" && (PROFILE_REGIONS as readonly string[]).includes(v);
}

export function encodeProfileCustomId(
  action: ProfileAction,
  state: ProfileCardState
): string {
  return [
    PROFILE_CUSTOM_ID_PREFIX,
    action,
    state.ownerId,
    state.steamId64,
    state.region,
    state.view,
  ].join(":");
}

/** Strictly validates a customId; anything malformed or tampered with yields `null`. */
export function decodeProfileCustomId(customId: string): DecodedProfileCustomId | null {
  if (customId.length > 100) return null;
  const parts = customId.split(":");
  if (parts.length !== 6 || parts[0] !== PROFILE_CUSTOM_ID_PREFIX) return null;
  const [, action, ownerId, steamId64, region, view] = parts;
  if (!(PROFILE_ACTIONS as readonly string[]).includes(action)) return null;
  if (!SNOWFLAKE_RE.test(ownerId) || !STEAM_ID64_RE.test(steamId64)) return null;
  if (!isProfileRegion(region) || !isProfileView(view)) return null;
  return { action: action as ProfileAction, ownerId, steamId64, region, view };
}

export function isProfileCustomId(customId: string): boolean {
  return customId.startsWith(`${PROFILE_CUSTOM_ID_PREFIX}:`);
}

/** Only the person who ran /profile may re-render (edit) the shared card. */
export function canEditCard(clickerId: string, ownerId: string): boolean {
  return clickerId === ownerId;
}

export function isCardExpired(
  createdTimestamp: number,
  now: number = Date.now(),
  ttlMs: number = PROFILE_CARD_TTL_MS
): boolean {
  return now - createdTimestamp > ttlMs;
}

/** Fixed-gap per-key cooldown tracker with opportunistic pruning. */
export class CooldownTracker {
  private readonly last = new Map<string, number>();

  constructor(
    private readonly gapMs: number,
    private readonly maxKeys: number = 1000
  ) {}

  hit(key: string, now: number = Date.now()): { ok: boolean; retryInMs: number } {
    if (this.last.size > this.maxKeys) this.prune(now);
    const prev = this.last.get(key);
    if (prev !== undefined && now - prev < this.gapMs) {
      return { ok: false, retryInMs: this.gapMs - (now - prev) };
    }
    this.last.set(key, now);
    return { ok: true, retryInMs: 0 };
  }

  private prune(now: number): void {
    for (const [key, at] of this.last) {
      if (now - at >= this.gapMs) this.last.delete(key);
    }
  }
}

// ---------------------------------------------------------------------------
// Compare with Me
// ---------------------------------------------------------------------------

export interface ProfileStatsLike {
  personaName: string;
  steamLevel: number | null;
  totalGames: number;
  shareableGames: number;
  totalRawValue: number;
  avgGameValue: number;
  totalPlaytimeHours: number;
}

export type DiffWinner = "mine" | "theirs" | "tie";

export interface ProfileDiffRow {
  label: string;
  mine: string;
  theirs: string;
  delta: string;
  winner: DiffWinner;
}

export interface ProfileDiff {
  rows: ProfileDiffRow[];
  myWins: number;
  theirWins: number;
  verdict: string;
}

function fmtMoney(n: number, sym: string): string {
  return `${sym}${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtInt(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

function fmtHours(n: number): string {
  return `${Math.round(n).toLocaleString("en-US")} hours`;
}

function signed(delta: number, fmt: (n: number) => string): string {
  if (delta === 0) return "same";
  return delta > 0 ? `+${fmt(delta)}` : `-${fmt(Math.abs(delta))}`;
}

function winnerOf(mine: number, theirs: number): DiffWinner {
  if (mine === theirs) return "tie";
  return mine > theirs ? "mine" : "theirs";
}

/** Builds a side-by-side stat diff from the clicker's ("mine") point of view. */
export function buildProfileDiff(
  mine: ProfileStatsLike,
  theirs: ProfileStatsLike,
  currencySymbol: string
): ProfileDiff {
  const money = (n: number) => fmtMoney(n, currencySymbol);
  const specs: Array<{ label: string; a: number; b: number; fmt: (n: number) => string }> = [
    { label: "All games, full price", a: mine.totalRawValue, b: theirs.totalRawValue, fmt: money },
    { label: "Games", a: mine.totalGames, b: theirs.totalGames, fmt: fmtInt },
    { label: "Games that can be shared", a: mine.shareableGames, b: theirs.shareableGames, fmt: fmtInt },
    { label: "Time played", a: mine.totalPlaytimeHours, b: theirs.totalPlaytimeHours, fmt: fmtHours },
    { label: "Average price of a game", a: mine.avgGameValue, b: theirs.avgGameValue, fmt: money },
  ];

  const rows: ProfileDiffRow[] = [];
  if (mine.steamLevel !== null && theirs.steamLevel !== null) {
    specs.unshift({ label: "Steam level", a: mine.steamLevel, b: theirs.steamLevel, fmt: fmtInt });
  }

  for (const s of specs) {
    const a = Number.isFinite(s.a) ? s.a : 0;
    const b = Number.isFinite(s.b) ? s.b : 0;
    const delta = Math.round((a - b) * 100) / 100;
    rows.push({
      label: s.label,
      mine: s.fmt(a),
      theirs: s.fmt(b),
      delta: signed(delta, s.fmt),
      winner: winnerOf(a, b),
    });
  }

  const myWins = rows.filter((r) => r.winner === "mine").length;
  const theirWins = rows.filter((r) => r.winner === "theirs").length;
  const verdict =
    myWins === theirWins
      ? `It is a tie: ${myWins} each.`
      : myWins > theirWins
        ? `You have the higher number ${myWins} times, ${theirs.personaName} ${theirWins} times.`
        : `${theirs.personaName} has the higher number ${theirWins} times, you ${myWins} times.`;

  return { rows, myWins, theirWins, verdict };
}
