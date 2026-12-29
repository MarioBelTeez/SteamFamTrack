export type TabId =
  | "board"
  | "overlap"
  | "simulator"
  | "history"
  | "checker"
  | "leaderboard"
  | "themes";

export type NavGroupId = "family" | "games" | "buy" | "ranking" | "more";

export interface NavGroup {
  id: NavGroupId;
  label: string;
  tabs: TabId[];
}

export const TAB_LABELS: Record<TabId, string> = {
  board: "Contribution board",
  history: "Monthly changes",
  overlap: "Library and overlap",
  checker: "Cart and spin",
  leaderboard: "Family ranking",
  simulator: "Swap simulator",
  themes: "Themes",
};

/** The five menu sections. A group opens on its first tab. */
export const NAV_GROUPS: NavGroup[] = [
  { id: "family", label: "Family", tabs: ["board", "history"] },
  { id: "games", label: "Games", tabs: ["overlap"] },
  { id: "buy", label: "Buy together", tabs: ["checker"] },
  { id: "ranking", label: "Ranking", tabs: ["leaderboard"] },
  { id: "more", label: "More", tabs: ["simulator", "themes"] },
];

export function groupOfTab(tab: TabId): NavGroup {
  return NAV_GROUPS.find((group) => group.tabs.includes(tab)) ?? NAV_GROUPS[0];
}

/** What comes after the site (or after `/f/<slug>`) for each page. */
export const TAB_SECTIONS: Record<TabId, string> = {
  board: "family",
  history: "family/changes",
  overlap: "games",
  checker: "buy",
  leaderboard: "ranking",
  simulator: "swap",
  themes: "themes",
};

/** The page for the address parts after the family, or null when there is none. */
export function tabFromSection(section: readonly string[] = []): TabId | null {
  const key = section.join("/");
  if (key === "") return "board";
  const match = Object.entries(TAB_SECTIONS).find(([, value]) => value === key);
  return match ? (match[0] as TabId) : null;
}

/** The address of a page; a family opened at `/f/<slug>` keeps that in front. */
export function pathForTab(tab: TabId, slug?: string): string {
  if (!slug) return `/${TAB_SECTIONS[tab]}`;
  const base = `/f/${encodeURIComponent(slug)}`;
  return tab === "board" ? base : `${base}/${TAB_SECTIONS[tab]}`;
}

/** The family named in an address, or undefined on the visitor's own pages. */
export function slugFromPath(pathname: string): string | undefined {
  const [first, slug] = pathname.split("/").filter(Boolean);
  if (first !== "f" || !slug) return undefined;
  try {
    return decodeURIComponent(slug);
  } catch {
    return slug;
  }
}

export function tabFromPath(pathname: string): TabId | null {
  const parts = pathname.split("/").filter(Boolean);
  return tabFromSection(parts[0] === "f" ? parts.slice(2) : parts);
}
