// Loads Steam libraries for the public leaderboards, slowly enough that Steam keeps answering.
// A family with someone Steam failed on is refused, so half a family is never published.
import type { FamilyMemberInput, MemberLibrary } from "./types";

export interface LoadedMembers {
  libraries: MemberLibrary[];
  warnings: Array<{ reason: string }>;
  /** Steam gave the games, but not every price, the name and picture, or the free game hours. */
  incomplete: boolean;
}

type Load = (members: FamilyMemberInput[]) => Promise<LoadedMembers>;

const PAUSES_MS = [2_000, 5_000, 10_000];
const AT_ONCE = 2;

/** The answer won't change by asking again: a private library, or a custom link that is gone. */
const isUnreadable = (reason: string) => /^(No games returned|Could not resolve)/.test(reason);

/** What went wrong, without the Steam ID or link the message may hold. */
const plainReason = (reason: string) =>
  reason.match(/^Steam \w+ failed \(\d+\)/)?.[0] ?? "Steam gave an incomplete answer";

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * One loader per run: someone who is in several families is only asked for once. Resolves to the
 * readable libraries, and throws when Steam kept failing for anyone.
 */
export function createBoardLoader(load: Load, wait: (ms: number) => Promise<void> = sleep) {
  const seen = new Map<string, MemberLibrary | null>();

  async function loadOne(member: FamilyMemberInput): Promise<MemberLibrary | null> {
    const key = member.steamUrlOrId.trim();
    const known = seen.get(key);
    if (known !== undefined) return known && { ...known, member };

    let reason = "";
    for (let attempt = 0; attempt <= PAUSES_MS.length; attempt += 1) {
      if (attempt > 0) await wait(PAUSES_MS[attempt - 1]);
      const { libraries, warnings, incomplete } = await load([member]);
      if (libraries[0] && !incomplete) {
        seen.set(key, libraries[0]);
        return libraries[0];
      }
      reason = warnings[0]?.reason ?? "";
      // Asked twice, in case Steam sent an empty answer because it was busy.
      if (attempt > 0 && isUnreadable(reason)) {
        seen.set(key, null);
        return null;
      }
    }
    throw new Error(plainReason(reason));
  }

  return async (members: FamilyMemberInput[]): Promise<MemberLibrary[]> => {
    const libraries: MemberLibrary[] = [];
    for (let i = 0; i < members.length; i += AT_ONCE) {
      const part = await Promise.all(members.slice(i, i + AT_ONCE).map(loadOne));
      libraries.push(...part.filter((l) => l !== null));
    }
    return libraries;
  };
}

export type BoardLoader = ReturnType<typeof createBoardLoader>;
