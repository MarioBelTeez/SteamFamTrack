import { describe, it } from "node:test";
import assert from "node:assert/strict";

const { NAV_GROUPS, TAB_LABELS, groupOfTab, pathForTab, slugFromPath, tabFromPath, tabFromSection } = (await import(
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

describe("page addresses", () => {
  it("gives every page its own address", () => {
    assert.deepEqual(
      ALL_TABS.map((tab) => pathForTab(tab)),
      ["/family", "/games", "/swap", "/family/changes", "/buy", "/ranking", "/themes"]
    );
  });

  it("reads the page back from its address", () => {
    for (const tab of ALL_TABS) {
      assert.equal(tabFromPath(pathForTab(tab)), tab);
      assert.equal(tabFromPath(pathForTab(tab, "my-crew")), tab);
      assert.equal(tabFromPath(`${pathForTab(tab)}/`), tab);
    }
  });

  it("keeps a shared family's own address in front", () => {
    assert.equal(pathForTab("board", "my-crew"), "/f/my-crew");
    assert.equal(pathForTab("overlap", "my-crew"), "/f/my-crew/games");
    assert.equal(pathForTab("overlap", "a b"), "/f/a%20b/games");
  });

  it("opens the board on the old home and family addresses", () => {
    assert.equal(tabFromPath("/"), "board");
    assert.equal(tabFromPath("/f/my-crew"), "board");
    // A family whose slug is also a page name is still that family's board.
    assert.equal(tabFromPath("/f/games"), "board");
  });

  it("reads the family back from its address", () => {
    assert.equal(slugFromPath("/games"), undefined);
    assert.equal(slugFromPath("/f"), undefined);
    assert.equal(slugFromPath("/f/my-crew/games"), "my-crew");
    assert.equal(slugFromPath(pathForTab("overlap", "a b")), "a b");
    assert.equal(slugFromPath("/f/%E0%A4%A"), "%E0%A4%A");
  });

  it("does not claim addresses it does not own", () => {
    assert.equal(tabFromPath("/lfg"), null);
    assert.equal(tabFromPath("/family/nope"), null);
    assert.equal(tabFromPath("/f/my-crew/nope"), null);
    assert.equal(tabFromSection(["constructor"]), null);
  });
});
