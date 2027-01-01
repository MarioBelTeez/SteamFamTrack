import type { FamilyMemberInput, SteamRegion } from "./types";

/**
 * A family someone put together but hasn't saved yet, kept in their browser. Without it a
 * refresh, or leaving for Steam to sign in and save, would throw their work away.
 */
export interface UnsavedFamily {
  region: SteamRegion;
  members: FamilyMemberInput[];
  waitlist: FamilyMemberInput[];
  /** They left to sign in from the save window, so it opens again when they come back. */
  saving?: boolean;
}

/** Null when the browser blocks storage. */
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem"> | null;

const KEY = "sft_unsaved_family";
const MAX_AGE_MS = 14 * 86_400_000;

const isMemberList = (value: unknown): value is FamilyMemberInput[] =>
  Array.isArray(value) &&
  value.every((m) => typeof m?.id === "string" && typeof m.name === "string" && typeof m.steamUrlOrId === "string");

export function readUnsavedFamily(store: Store, now = Date.now()): UnsavedFamily | null {
  try {
    const saved = JSON.parse(store?.getItem(KEY) ?? "null");
    if (!saved || !(now - saved.at < MAX_AGE_MS)) return null;
    const { region, members, waitlist, saving } = saved.family;
    if (typeof region !== "string" || !isMemberList(members) || !isMemberList(waitlist)) return null;
    if (members.length === 0) return null;
    return { region: region as SteamRegion, members, waitlist, ...(saving === true && { saving }) };
  } catch {
    return null;
  }
}

export function keepUnsavedFamily(store: Store, family: UnsavedFamily, now = Date.now()): void {
  try {
    store?.setItem(KEY, JSON.stringify({ at: now, family }));
  } catch {
    // Storage blocked or full: it just isn't there after a refresh.
  }
}

export function forgetUnsavedFamily(store: Store): void {
  try {
    store?.removeItem(KEY);
  } catch {
    // Storage blocked: there is nothing to forget.
  }
}
