// Pure rules for the SteamFT inbox. The inbox is the record of "someone needs to
// answer this" prompts; Discord only DMs a generic pointer to it. Database access
// lives in inbox-store.ts, never here.

import type { OpenSeat } from "./lfg";
import type { Side } from "./lfg-match";

export type InboxItemType =
  | "waitlist_added"
  | "replacement_notice"
  | "match_offer"
  | "match_revealed"
  | "family_public";
export type InboxState = "new" | "seen" | "done";

export interface MatchGainSummary {
  count: number;
  examples: string[];
}

export type InboxItemView =
  | {
      id: string;
      type: "waitlist_added" | "replacement_notice";
      state: InboxState;
      createdAt: string;
      family: { id: string; name: string };
    }
  | {
      id: string;
      type: "family_public";
      state: InboxState;
      createdAt: string;
      family: { id: string; name: string; slug: string; isOwner: boolean; isOpen: boolean };
    }
  | {
      id: string;
      type: "match_offer";
      state: InboxState;
      createdAt: string;
      match: {
        id: string;
        country: string;
        otherKind: "solo" | "family";
        seats: OpenSeat[] | null;
        youGain: MatchGainSummary;
        theyGain: { count: number };
      };
    }
  | {
      id: string;
      type: "match_revealed";
      state: InboxState;
      createdAt: string;
      match: {
        id: string;
        country: string;
        contactDiscord: string | null;
        steamProfileUrl: string;
        canResume: boolean;
      };
    };

export function orientCard(
  viewerSide: Side,
  aGains: MatchGainSummary,
  bGains: MatchGainSummary
): { youGain: MatchGainSummary; theyGain: { count: number } } {
  const own = viewerSide === "a" ? aGains : bGains;
  const other = viewerSide === "a" ? bGains : aGains;
  return {
    youGain: own,
    theyGain: { count: other.count },
  };
}

/**
 * Steam IDs an owner has newly put on a waitlist. Someone already on it, the owner
 * themselves, anyone with an active seat, and entries whose Steam ID did not
 * resolve are never notified, so saving the same roster twice stays silent.
 */
export function newWaitlistSteamIds(args: {
  previousWaitlistIds: string[];
  nextWaitlistIds: Array<string | null>;
  ownerSteamId64: string | null;
  activeSteamIds: string[];
}): string[] {
  const skip = new Set<string>([...args.previousWaitlistIds, ...args.activeSteamIds]);
  if (args.ownerSteamId64) skip.add(args.ownerSteamId64);

  const result: string[] = [];
  for (const id of args.nextWaitlistIds) {
    if (!id || skip.has(id)) continue;
    skip.add(id);
    result.push(id);
  }
  return result;
}

/** Splits items into those still worth showing and those whose family or waitlist spot is gone. */
export function filterRelevantItems<T extends { familyId: string }>(
  items: T[],
  waitlistedFamilyIds: Set<string>
): { keep: T[]; stale: T[] } {
  const keep: T[] = [];
  const stale: T[] = [];
  for (const item of items) {
    (waitlistedFamilyIds.has(item.familyId) ? keep : stale).push(item);
  }
  return { keep, stale };
}

/** Generic on purpose: no family name, owner or library data in a DM. */
export function inboxDmText(type: InboxItemType): string {
  switch (type) {
    case "family_public":
      return "Your Steam Family's page on SteamFT opens to everyone on 7 January, unless its owner keeps it private. Open the site to see it: https://steamft.com";
    case "waitlist_added":
      return "Someone added you to a Steam Family waitlist on SteamFT. Open the site to review it or remove yourself: https://steamft.com";
    case "replacement_notice":
      return "You have a new notice about your Steam Family on SteamFT. Open the site to read it: https://steamft.com";
    case "match_offer":
      return "You have a new LFG match on SteamFT. Open the site to see it and answer: https://steamft.com";
    case "match_revealed":
      return "Both of you said yes on SteamFT. Open the site to see how to reach each other: https://steamft.com";
  }
}
