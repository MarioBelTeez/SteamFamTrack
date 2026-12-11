// Pure rules for "replace a member" LFG listings. A full (6/6) family can list to
// replace one member; the seat opens one year after that member joined (Steam locks
// a vacated seat until then). No runtime imports: unit-tested with node --test.
import type { OpenSeat } from "./lfg";

export const FULL_FAMILY_SIZE = 6;

/**
 * The seat a replacement opens: join date plus one year, or "free now" once that day
 * is today or earlier. `joinDate` and `today` are YYYY-MM-DD.
 */
export function replacementSeat(joinDate: string, today: string): OpenSeat {
  const [y, m, d] = joinDate.split("-").map(Number);
  const anniversary = new Date(Date.UTC(y + 1, m - 1, d)).toISOString().slice(0, 10);
  return { unlocksOn: anniversary <= today ? null : anniversary };
}

/**
 * The active member contributing the least, from a monthly snapshot's member
 * breakdown. Null when fewer than two active members have a share, since "lowest"
 * means nothing without a comparison. Ties go to the earlier member in roster order.
 */
export function suggestWeakest(
  breakdown: Array<{ steamId64?: string | null; sharePercent?: number | null }>,
  activeSteamIds: string[]
): string | null {
  const shares = new Map<string, number>();
  for (const entry of breakdown) {
    const id = entry.steamId64;
    if (typeof id === "string" && activeSteamIds.includes(id) && typeof entry.sharePercent === "number") {
      shares.set(id, entry.sharePercent);
    }
  }
  if (shares.size < 2) return null;

  let weakest: string | null = null;
  for (const id of activeSteamIds) {
    const share = shares.get(id);
    if (share === undefined) continue;
    if (weakest === null || share < (shares.get(weakest) as number)) weakest = id;
  }
  return weakest;
}

/**
 * Whether saving this listing should send the replaced member a notice. Only when the
 * owner opted in, the member is not the owner, and they were not already the listing's
 * target: re-saving the same listing (or editing only the country) never re-notifies,
 * even after the member dismissed the first notice.
 */
export function shouldNotifyMember(args: {
  optedIn: boolean;
  targetId: string;
  previousTargetId: string | null;
  ownerId: string;
}): boolean {
  return args.optedIn && args.targetId !== args.ownerId && args.targetId !== args.previousTargetId;
}

/** Validates a "replace a member" request body against the current active roster. */
export function parseReplacementInput(
  raw: unknown,
  args: { activeMembers: Array<{ steamId64: string | null }> }
): { replaceSteamId64: string; notify: boolean } | { error: string } {
  if (args.activeMembers.length !== FULL_FAMILY_SIZE) {
    return { error: "Only a full family (6 members) can list to replace a member." };
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { error: "Invalid request payload." };
  }
  const body = raw as { replaceSteamId64?: unknown; notify?: unknown };
  const id = body.replaceSteamId64;
  if (typeof id !== "string" || !args.activeMembers.some((m) => m.steamId64 === id)) {
    return { error: "Pick which member you want to replace." };
  }
  return { replaceSteamId64: id, notify: body.notify === true };
}
