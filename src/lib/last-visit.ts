import type { FamilyAnalysis, MemberLibrary, SavedFamilyData } from "./types";

/**
 * What the visitor's own dashboard showed last time, kept in their browser. A returning visitor
 * sees it at once while the fresh numbers load.
 */
export interface LastVisit {
  family: SavedFamilyData;
  analysis: FamilyAnalysis;
  activeLibraries: MemberLibrary[];
  waitlistLibraries: MemberLibrary[];
}

/** Null when the browser blocks storage. */
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem"> | null;

const KEY = "sft_last_visit";
/** Browsers keep about 5 MB per site; a family bigger than this just loads the slow way. */
const MAX_CHARS = 2_000_000;
const MAX_AGE_MS = 14 * 86_400_000;

/** `build` changes with every release, so old data never meets code that expects something else. */
export function readLastVisit(store: Store, build: string, now = Date.now()): LastVisit | null {
  try {
    const saved = JSON.parse(store?.getItem(KEY) ?? "null");
    if (!saved || saved.build !== build || !(now - saved.at < MAX_AGE_MS)) return null;
    return saved.visit.family.members.length > 0 && saved.visit.analysis ? saved.visit : null;
  } catch {
    return null;
  }
}

export function saveLastVisit(store: Store, build: string, visit: LastVisit, now = Date.now()): void {
  try {
    const text = JSON.stringify({ build, at: now, visit });
    if (text.length <= MAX_CHARS) store?.setItem(KEY, text);
    else store?.removeItem(KEY);
  } catch {
    // Storage blocked or full: the next visit loads the slow way.
  }
}

export function forgetLastVisit(store: Store): void {
  try {
    store?.removeItem(KEY);
  } catch {
    // Storage blocked: there is nothing to forget.
  }
}

/** Whether two copies of a family give the same numbers: same family, people and prices. */
export function sameNumbers(a: SavedFamilyData, b: SavedFamilyData): boolean {
  const key = (f: SavedFamilyData) => JSON.stringify([f.slug, f.region, f.members, f.waitlist]);
  return key(a) === key(b);
}
