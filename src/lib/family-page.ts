// Family pages that anyone can open from the leaderboards. Pure rules and shapes; the database
// side is in family-page-store.ts.
import type { Emblem } from "./emblem";
import type { StoreArtItem } from "./universal-board";

/** Families get a week's notice before strangers can open them. */
export const FAMILIES_OPEN_AT = "2027-01-07T12:00:00Z";
/** The same day in words, for the notices. */
export const FAMILIES_OPEN_DAY = "7 January";

/** What the owner picked. Null is no choice, so the general date counts. */
export type FamilyPageChoice = "open" | "private" | null;

export interface FamilyPageRules {
  /** Without an owner nobody could close the page, so it never opens. */
  owned: boolean;
  choice: FamilyPageChoice;
  /** Taken off the leaderboards by the owner. */
  hidden: boolean;
}

export function isFamilyPublic({ owned, choice, hidden }: FamilyPageRules, now = new Date()): boolean {
  if (!owned || hidden || choice === "private") return false;
  return choice === "open" || now.getTime() >= Date.parse(FAMILIES_OPEN_AT);
}

/** What the family itself is told: open now, open soon, or closed. */
export function familyPageState(rules: FamilyPageRules, now = new Date()): "open" | "soon" | "private" {
  if (isFamilyPublic(rules, now)) return "open";
  return !rules.owned || rules.hidden || rules.choice === "private" ? "private" : "soon";
}

/** The name setup fills in. Several families keep it, so visitors see whose family it is instead. */
export function shownFamilyName(name: string, ownerName?: string): string {
  return ownerName && /^my (steam )?family$/i.test(name.trim()) ? `${ownerName}'s family` : name;
}

export const familyPagePath = (slug: string) => `/leaderboards/families/${encodeURIComponent(slug)}`;

const ART_ROOT = "https://shared.fastly.steamstatic.com/store_item_assets/";
/** Steam's marks for adult-only games and for frequent nudity. */
const NOT_SHOWN = [3, 4];

/** Box pictures of the games that may be listed in public. Games the store no longer answers for are left out. */
export function listableCovers(items: readonly StoreArtItem[]): Map<number, string> {
  return new Map(
    items.flatMap((item) => {
      const appid = item.appid ?? item.id;
      if (!appid || (item.success ?? 1) !== 1) return [];
      if (item.content_descriptorids?.some((d) => NOT_SHOWN.includes(d))) return [];
      const { asset_url_format: format, library_capsule: file } = item.assets ?? {};
      return [[appid, format && file ? ART_ROOT + format.replace("${FILENAME}", file) : ""] as const];
    })
  );
}

export interface FamilyPageMember {
  id: string;
  name: string;
  avatarUrl: string;
  profileUrl: string;
  value: number;
  sharePercent: number;
  /** Above or below an equal share, in dollars. */
  delta: number;
  buysNext: boolean;
}

export interface FamilyPageGame {
  appid: number;
  name: string;
  /** Tall box picture; empty when Steam has none. */
  cover: string;
  /** Positions in the member list. */
  owners: number[];
}

/** What /api/leaderboards/families/[slug] answers. */
export interface FamilyPagePayload {
  name: string;
  /** The family's link today, which changes when it is renamed. */
  slug: string;
  state: "open" | "soon" | "private";
  /** The visitor is in this family. */
  mine: boolean;
  emblem: Emblem | null;
  average: number;
  worth: number;
  /** Every game, also the ones that aren't listed. */
  gameCount: number;
  members: FamilyPageMember[];
  games: FamilyPageGame[];
}
