import type { FamilyMemberInput, LockedSlot } from "./types";

export const MAX_FAMILY_SEATS = 6;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function toUtcDate(iso: string): Date | null {
  const m = ISO_DATE.exec(iso.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== mo - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return dt;
}

function formatUtcIso(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function todayUtcIso(now: Date = new Date()): string {
  return formatUtcIso(
    new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  );
}

/**
 * Steam Family slot cooldown: 1 calendar year from the departing member's
 * original join date. Leap-day joins (Feb 29) unlock on Mar 1 the next year.
 */
export function unlockDateFromJoinDate(joinDate: string): string | null {
  const dt = toUtcDate(joinDate);
  if (!dt) return null;
  const unlock = new Date(
    Date.UTC(dt.getUTCFullYear() + 1, dt.getUTCMonth(), dt.getUTCDate())
  );
  return formatUtcIso(unlock);
}

/** True while `unlocksAt` is strictly in the future compared to `now`. */
export function isSlotStillLocked(
  unlocksAt: string,
  now: Date = new Date()
): boolean {
  const unlockDt = toUtcDate(unlocksAt);
  if (!unlockDt) return false;
  const todayDt = toUtcDate(todayUtcIso(now));
  if (!todayDt) return false;
  return unlockDt.getTime() > todayDt.getTime();
}

/** Whole days remaining until `unlocksAt` (0 if already unlocked). */
export function daysUntilUnlock(
  unlocksAt: string,
  now: Date = new Date()
): number {
  const unlockDt = toUtcDate(unlocksAt);
  const todayDt = toUtcDate(todayUtcIso(now));
  if (!unlockDt || !todayDt) return 0;
  const diff = Math.ceil((unlockDt.getTime() - todayDt.getTime()) / 86_400_000);
  return Math.max(0, diff);
}

/** Keeps only slots whose unlock date is still in the future. */
export function activeLockedSlots(
  slots: readonly LockedSlot[] | null | undefined,
  now: Date = new Date()
): LockedSlot[] {
  if (!slots || slots.length === 0) return [];
  return slots.filter((s) => isSlotStillLocked(s.unlocksAt, now));
}

/** Number of open (unoccupied and unlocked) seats out of 6. */
export function remainingSeatCount(
  activeMemberCount: number,
  slots: readonly LockedSlot[] | null | undefined,
  now: Date = new Date()
): number {
  const locked = activeLockedSlots(slots, now).length;
  return Math.max(0, MAX_FAMILY_SEATS - Math.max(0, activeMemberCount) - locked);
}

/**
 * Creates a locked slot for a member being kicked. Returns null if the member
 * has no valid join date or has already been in the family for 1+ year (seat is
 * immediately free on Steam).
 */
export function lockedSlotFromMember(
  member: Pick<FamilyMemberInput, "id" | "name" | "joinDate">,
  steamId64?: string,
  now: Date = new Date()
): LockedSlot | null {
  const joinDate = member.joinDate?.trim();
  if (!joinDate) return null;
  const unlocksAt = unlockDateFromJoinDate(joinDate);
  if (!unlocksAt || !isSlotStillLocked(unlocksAt, now)) return null;
  const cleanName = member.name.trim() || "Former member";
  const cleanSid =
    steamId64 && /^\d{17}$/.test(steamId64.trim()) ? steamId64.trim() : undefined;
  return {
    id: `lock-${member.id}-${Date.now()}`,
    formerName: cleanName.slice(0, 80),
    ...(cleanSid ? { formerSteamId64: cleanSid } : {}),
    joinDate,
    unlocksAt,
  };
}

/** Sanitizes untrusted lockedSlots JSON, capped at MAX_FAMILY_SEATS. */
export function parseLockedSlots(raw: unknown): LockedSlot[] {
  if (!Array.isArray(raw)) return [];
  const out: LockedSlot[] = [];
  for (let i = 0; i < raw.length && out.length < MAX_FAMILY_SEATS; i++) {
    const entry = raw[i];
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const obj = entry as Record<string, unknown>;
    const formerName =
      typeof obj.formerName === "string" && obj.formerName.trim()
        ? obj.formerName.trim().slice(0, 80)
        : null;
    const joinDate =
      typeof obj.joinDate === "string" && toUtcDate(obj.joinDate)
        ? obj.joinDate.trim()
        : null;
    if (!formerName || !joinDate) continue;
    const computedUnlock = unlockDateFromJoinDate(joinDate);
    if (!computedUnlock) continue;
    const id =
      typeof obj.id === "string" && obj.id.trim()
        ? obj.id.trim().slice(0, 80)
        : `lock-${i + 1}`;
    const formerSteamId64 =
      typeof obj.formerSteamId64 === "string" &&
      /^\d{17}$/.test(obj.formerSteamId64.trim())
        ? obj.formerSteamId64.trim()
        : undefined;
    out.push({
      id,
      formerName,
      ...(formerSteamId64 ? { formerSteamId64 } : {}),
      joinDate,
      unlocksAt: computedUnlock,
    });
  }
  return out;
}
