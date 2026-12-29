import type { BatchAssignment, BatchMember } from "./batch-spin";

const LIVE_SPIN_MAX_ITEMS = 50;

export type LiveSpinStatus = "active" | "claimed" | "closed";

export interface LiveSpinMember extends BatchMember {
  avatarUrl?: string;
}

export interface LiveSpinState {
  spinId: string;
  startedBySteamId64: string;
  startedByName: string;
  startedAt: string;
  modeLabel: string;
  members: LiveSpinMember[];
  assignments: BatchAssignment[];
  /** appid (as string key) -> Steam header image URL */
  headerImages: Record<string, string>;
  status: LiveSpinStatus;
}

export interface LiveSpinStartPayload {
  modeLabel: string;
  members: LiveSpinMember[];
  assignments: BatchAssignment[];
  headerImages: Record<string, string>;
}

/** Ignore spins older than 15 minutes so joining a VC later doesn't reopen an old wheel. */
export const LIVE_SPIN_MAX_AGE_MS = 15 * 60 * 1000;

/** Approximate wall-clock duration of one wheel spin + winner hold (3.6s + 2.4s). */
export const APPROX_PER_GAME_MS = 6000;

const STEAM_IMAGE_HOSTS = ["steamstatic.com", "steampowered.com", "akamaihd.net"];

function isAllowedImageUrl(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 500) return false;
  if (value === "") return true;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return false;
    return STEAM_IMAGE_HOSTS.some(
      (h) => url.hostname === h || url.hostname.endsWith(`.${h}`)
    );
  } catch {
    return false;
  }
}

function parseMember(raw: unknown): LiveSpinMember | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const m = raw as Record<string, unknown>;
  if (
    typeof m.memberId !== "string" ||
    !m.memberId.trim() ||
    m.memberId.length > 64 ||
    typeof m.name !== "string" ||
    !m.name.trim() ||
    m.name.length > 100 ||
    typeof m.baseDelta !== "number" ||
    !Number.isFinite(m.baseDelta)
  ) {
    return null;
  }
  const avatarUrl =
    typeof m.avatarUrl === "string" && isAllowedImageUrl(m.avatarUrl)
      ? m.avatarUrl
      : undefined;
  return {
    memberId: m.memberId.trim(),
    name: m.name.trim(),
    baseDelta: m.baseDelta,
    // Left out of spins saved before budgets were kept: those show amounts without bars.
    ...(typeof m.budgetCents === "number" && Number.isInteger(m.budgetCents) && m.budgetCents >= 0
      ? { budgetCents: m.budgetCents }
      : {}),
    ...(avatarUrl ? { avatarUrl } : {}),
  };
}

function parseAssignment(raw: unknown): BatchAssignment | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const a = raw as Record<string, unknown>;
  if (
    typeof a.appid !== "number" ||
    !Number.isInteger(a.appid) ||
    a.appid <= 0 ||
    typeof a.name !== "string" ||
    a.name.length > 200 ||
    typeof a.priceCents !== "number" ||
    !Number.isInteger(a.priceCents) ||
    a.priceCents < 0
  ) {
    return null;
  }
  const memberId =
    a.memberId === null
      ? null
      : typeof a.memberId === "string" && a.memberId.trim().length > 0 && a.memberId.length <= 64
        ? a.memberId.trim()
        : undefined;
  if (memberId === undefined) return null;

  const odds: Record<string, number> = {};
  if (a.odds && typeof a.odds === "object" && !Array.isArray(a.odds)) {
    for (const [k, v] of Object.entries(a.odds as Record<string, unknown>)) {
      if (
        k.length <= 64 &&
        typeof v === "number" &&
        Number.isFinite(v) &&
        v >= 0 &&
        v <= 1
      ) {
        odds[k] = v;
      }
    }
  }

  const skipReason =
    a.skipReason === "everyone-owns" || a.skipReason === "no-members" || a.skipReason === "over-budget"
      ? a.skipReason
      : undefined;

  const addedBy =
    typeof a.addedBy === "string" && /^\d{17}$/.test(a.addedBy) ? a.addedBy : undefined;

  return {
    appid: a.appid,
    name: a.name,
    priceCents: a.priceCents,
    memberId,
    odds,
    ...(skipReason ? { skipReason } : {}),
    ...(addedBy ? { addedBy } : {}),
  };
}

function parseHeaderImages(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const result: Record<string, string> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^\d+$/.test(k)) continue;
    if (!isAllowedImageUrl(v) || !v) continue;
    result[k] = v;
    count += 1;
    if (count >= LIVE_SPIN_MAX_ITEMS) break;
  }
  return result;
}

/** Validates the POST body used to start a live synced spin. */
export function parseLiveSpinStartPayload(
  raw: unknown
): LiveSpinStartPayload | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const body = raw as Record<string, unknown>;
  if (typeof body.modeLabel !== "string" || body.modeLabel.length > 120) {
    return null;
  }
  if (!Array.isArray(body.members) || body.members.length === 0 || body.members.length > 12) {
    return null;
  }
  if (
    !Array.isArray(body.assignments) ||
    body.assignments.length === 0 ||
    body.assignments.length > LIVE_SPIN_MAX_ITEMS
  ) {
    return null;
  }

  const members: LiveSpinMember[] = [];
  for (const rawMember of body.members) {
    const m = parseMember(rawMember);
    if (!m) return null;
    members.push(m);
  }

  const assignments: BatchAssignment[] = [];
  for (const rawAssignment of body.assignments) {
    const a = parseAssignment(rawAssignment);
    if (!a) return null;
    assignments.push(a);
  }

  return {
    modeLabel: body.modeLabel.trim() || "Live spin",
    members,
    assignments,
    headerImages: parseHeaderImages(body.headerImages),
  };
}

/** Validates a LiveSpinState coming back from the API or database. */
export function parseLiveSpinState(raw: unknown): LiveSpinState | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const row = raw as Record<string, unknown>;
  if (
    typeof row.spinId !== "string" ||
    !row.spinId.trim() ||
    typeof row.startedBySteamId64 !== "string" ||
    typeof row.startedByName !== "string" ||
    typeof row.startedAt !== "string"
  ) {
    return null;
  }
  const status =
    row.status === "active" || row.status === "claimed" || row.status === "closed"
      ? row.status
      : null;
  if (!status) return null;

  const payload = parseLiveSpinStartPayload({
    modeLabel: row.modeLabel,
    members: row.members,
    assignments: row.assignments,
    headerImages: row.headerImages,
  });
  if (!payload) return null;

  return {
    spinId: row.spinId.trim(),
    startedBySteamId64: row.startedBySteamId64,
    startedByName: row.startedByName,
    startedAt: row.startedAt,
    status,
    ...payload,
  };
}

/** True when a spin is active (or recently claimed) and within the freshness window. */
export function isRecentActiveSpin(
  spin: LiveSpinState | null,
  nowMs: number = Date.now(),
  maxAgeMs: number = LIVE_SPIN_MAX_AGE_MS
): boolean {
  if (!spin || spin.status !== "active") return false;
  const startedMs = Date.parse(spin.startedAt);
  if (!Number.isFinite(startedMs)) return false;
  return nowMs - startedMs <= maxAgeMs;
}

/**
 * Computes which game index a viewer joining mid-spin should start at so everyone
 * stays roughly aligned with the host's wheel. Returns `gameCount` (results screen)
 * once all wheels have elapsed.
 */
export function computeSyncedGameIndex(
  startedAtIso: string,
  nowMs: number,
  gameCount: number,
  perGameMs: number = APPROX_PER_GAME_MS
): number {
  if (gameCount <= 0) return 0;
  const startedMs = Date.parse(startedAtIso);
  if (!Number.isFinite(startedMs) || nowMs <= startedMs) return 0;
  const elapsed = nowMs - startedMs;
  const idx = Math.floor(elapsed / Math.max(1000, perGameMs));
  return Math.min(gameCount, Math.max(0, idx));
}
