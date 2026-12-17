// Pure rules for "replace a member" LFG listings. A full (6/6) family can list to
// replace one or more members; each seat opens one year after that member joined (Steam
// locks a vacated seat until then). No runtime imports: unit-tested with node --test.
import type { OpenSeat } from "./lfg";

export const FULL_FAMILY_SIZE = 6;
/** At least one member stays, so a listing can replace at most five. */
export const MAX_REPLACEMENTS = FULL_FAMILY_SIZE - 1;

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
 * Which replaced members saving this listing should send a notice to. Only when the owner
 * opted in, never the owner, and only members the listing did not already name: re-saving
 * the same listing (or editing only the country) never re-notifies, even after a member
 * dismissed the first notice.
 */
export function membersToNotify(args: {
  optedIn: boolean;
  targetIds: string[];
  previousTargetIds: string[];
  ownerId: string;
}): string[] {
  if (!args.optedIn) return [];
  return args.targetIds.filter((id) => id !== args.ownerId && !args.previousTargetIds.includes(id));
}

/** Validates a "replace members" request body against the current active roster. */
export function parseReplacementInput(
  raw: unknown,
  args: { activeMembers: Array<{ steamId64: string | null }> }
): { replaceSteamIds: string[]; notify: boolean } | { error: string } {
  if (args.activeMembers.length !== FULL_FAMILY_SIZE) {
    return { error: "Only a full family (6 members) can list to replace a member." };
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { error: "Invalid request payload." };
  }
  const body = raw as { replaceSteamIds?: unknown; replaceSteamId64?: unknown; notify?: unknown };
  // replaceSteamId64 is the single-member shape older clients still send.
  const rawIds = Array.isArray(body.replaceSteamIds)
    ? body.replaceSteamIds
    : body.replaceSteamId64 !== undefined
      ? [body.replaceSteamId64]
      : [];
  if (rawIds.length === 0) return { error: "Pick which member you want to replace." };
  if (!rawIds.every((id): id is string => typeof id === "string" && args.activeMembers.some((m) => m.steamId64 === id))) {
    return { error: "Pick members who are on your family roster." };
  }
  const ids = Array.from(new Set(rawIds));
  if (ids.length > MAX_REPLACEMENTS) {
    return { error: `You can replace at most ${MAX_REPLACEMENTS} members at once.` };
  }
  return { replaceSteamIds: ids, notify: body.notify === true };
}
