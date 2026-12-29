import { describe, it } from "node:test";
import assert from "node:assert/strict";

const { NAV_GROUPS, TAB_LABELS, groupOfTab } = (await import(
  `./dashboard-nav${".ts"}`
)) as typeof import("./dashboard-nav");

const ALL_TABS = [
  "board",
  "overlap",
  "simulator",
  "history",
  "checker",
  "leaderboard",
  "themes",
] as const;

describe("dashboard navigation", () => {
  it("has five groups in order", () => {
    assert.deepEqual(
      NAV_GROUPS.map((g) => g.label),
      ["Family", "Games", "Buy together", "Ranking", "More"]
    );
  });

  it("puts each tab in exactly one group", () => {
    const grouped = NAV_GROUPS.flatMap((g) => g.tabs);
    assert.equal(grouped.length, ALL_TABS.length);
    assert.deepEqual([...grouped].sort(), [...ALL_TABS].sort());
    for (const tab of ALL_TABS) {
      assert.ok(groupOfTab(tab).tabs.includes(tab), tab);
    }
  });

  it("labels every tab", () => {
    assert.deepEqual(
      ALL_TABS.map((tab) => TAB_LABELS[tab]),
      [
        "Contribution board",
        "Library and overlap",
        "Swap simulator",
        "Monthly changes",
        "Cart and spin",
        "Family ranking",
        "Themes",
      ]
    );
  });
});
