import { randomBytes } from "node:crypto";

// Pure rules for family member confirmation. Tracking stays open: an owner can
// put any Steam ID on a roster. LFG only trusts members who confirmed through
// the family's secret invite link. The owner counts as confirmed without a row.

const INVITE_TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export function generateInviteToken(): string {
  return randomBytes(32).toString("base64url");
}

export function isInviteTokenShape(v: unknown): v is string {
  return typeof v === "string" && INVITE_TOKEN_RE.test(v);
}

export interface RosterMember {
  steamId64: string | null;
  name: string;
}

export function splitByConfirmation<T extends RosterMember>(args: {
  ownerSteamId64: string | null;
  members: T[];
  confirmedSteamIds: string[];
}): { confirmed: T[]; pending: T[] } {
  const confirmedSet = new Set(args.confirmedSteamIds);
  const confirmed: T[] = [];
  const pending: T[] = [];
  for (const member of args.members) {
    const id = member.steamId64;
    if (id && (id === args.ownerSteamId64 || confirmedSet.has(id))) {
      confirmed.push(member);
    } else {
      pending.push(member);
    }
  }
  return { confirmed, pending };
}

export type ConfirmDecision =
  | { ok: true }
  | { ok: false; code: "invalid_link" | "not_on_roster" | "waitlisted"; error: string };

export function decideConfirm(args: {
  family: { ownerSteamId64: string | null } | null;
  viewerSteamId64: string;
  activeSteamIds: string[];
  waitlistSteamIds: string[];
}): ConfirmDecision {
  if (!args.family) {
    return {
      ok: false,
      code: "invalid_link",
      error: "This invite link is no longer valid. Ask the family owner for a new one.",
    };
  }
  if (args.activeSteamIds.includes(args.viewerSteamId64)) return { ok: true };
  if (args.waitlistSteamIds.includes(args.viewerSteamId64)) {
    return {
      ok: false,
      code: "waitlisted",
      error: "You are on this family's waitlist. Only members with a seat need to confirm.",
    };
  }
  return {
    ok: false,
    code: "not_on_roster",
    error: "This Steam account isn't on that family's roster.",
  };
}

export type DeclineDecision =
  | { ok: true }
  | { ok: false; code: "not_a_member" | "is_owner"; error: string };

export function decideDecline(args: {
  ownerSteamId64: string | null;
  viewerSteamId64: string;
  activeSteamIds: string[];
}): DeclineDecision {
  if (!args.activeSteamIds.includes(args.viewerSteamId64)) {
    return { ok: false, code: "not_a_member", error: "You are not a member of this family." };
  }
  if (args.ownerSteamId64 && args.viewerSteamId64 === args.ownerSteamId64) {
    return {
      ok: false,
      code: "is_owner",
      error: "You own this family. Delete it or hand it over instead.",
    };
  }
  return { ok: true };
}

export function pruneConfirmations(confirmedSteamIds: string[], activeSteamIds: string[]): string[] {
  const active = new Set(activeSteamIds);
  return confirmedSteamIds.filter((id) => !active.has(id));
}

/**
 * Roster saves re-resolve vanity inputs. When Steam fails to resolve one, reuse
 * the id stored for the same input, so a transient Steam error cannot look like
 * a removed member and drop their confirmation.
 */
export function keepPreviousSteamIds<T extends { steamUrlOrId: string; steamId64: string | null }>(
  resolved: T[],
  previousRows: Array<{ steam_input?: unknown; steam_id64?: unknown }>
): T[] {
  const byInput = new Map<string, string>();
  for (const row of previousRows) {
    if (typeof row.steam_input === "string" && typeof row.steam_id64 === "string" && row.steam_id64) {
      byInput.set(row.steam_input.trim(), row.steam_id64);
    }
  }
  return resolved.map((m) =>
    m.steamId64 ? m : { ...m, steamId64: byInput.get(m.steamUrlOrId.trim()) ?? null }
  );
}

/** Why an account may not join the solo LFG pool, or null when it may. */
export function soloPoolBlocker(args: {
  confirmedMember: boolean;
  unconfirmedFamilies: Array<{ familyId: string; familyName: string }>;
}): { code: "already_in_family" | "unconfirmed_family"; error: string } | null {
  if (args.confirmedMember) {
    return {
      code: "already_in_family",
      error:
        "You're already in a Steam Family. Family owners can list open seats from the dashboard instead.",
    };
  }
  if (args.unconfirmedFamilies.length > 0) {
    const names = args.unconfirmedFamilies.map((f) => `"${f.familyName}"`).join(", ");
    return {
      code: "unconfirmed_family",
      error: `You're on the roster of ${names}. If it's your family, ask the owner for the invite link and confirm. If not, remove yourself first.`,
    };
  }
  return null;
}
