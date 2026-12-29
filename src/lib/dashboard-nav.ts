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
