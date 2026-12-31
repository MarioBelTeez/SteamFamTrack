import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { BoardRow } from "./universal-board";

const { boardNumber, buildBoard, climbText, copiedFamilies, gapText, mostPlayed, ordinal, showableGames, sortBoard } = (await import(
  `./universal-board${".ts"}`
)) as typeof import("./universal-board");

const row = (subjectId: string, week: string, value: number, games = value, hours = 0): BoardRow => ({
  subjectId,
  week,
  name: `Name ${subjectId}`,
  avatarUrl: "",
  games,
  value,
  hours,
  topGame: null,
  profileUrl: null,
  faces: [],
  family: null,
  signedIn: false,
  emblem: null,
});
const all = (...ids: string[]) => new Set(ids);
const none = new Set<string>();

describe("gapText and climbText", () => {
  const top = (values: number[]) =>
    buildBoard(
      values.map((v, i) => row(String(i), "2026-W53", v)),
      { known: all("0", "1"), hidden: none, mine: none }
    ).entries;

  it("says what second place is missing, rounded up so it is always enough", () => {
    const [a, b] = top([100.4, 90]);
    assert.equal(gapText(a, b, "value"), "Name 1 needs $11 to take the top spot");
    const [c, d] = top([91, 90]);
    assert.equal(gapText(c, d, "games"), "Name 1 needs 1 more game to take the top spot");
  });

  it("handles a shared first place and a board of one", () => {
    const [a, b] = top([90, 90]);
    assert.equal(gapText(a, b, "value"), "Name 0 and Name 1 share the top spot");
    assert.equal(gapText(top([90])[0], undefined, "value"), "Name 0 is on top");
  });

  it("only speaks up when someone moved", () => {
    assert.deepEqual([2, -1, 0, null].map(climbText), ["up 2", "down 1", "", ""]);
  });
});

describe("most played game", () => {
  it("adds up hours over a family, free games included", () => {
    const list = mostPlayed(
      [
        { games: [{ appid: 1, playtimeMinutes: 60 }, { appid: 2, playtimeMinutes: 90 }] },
        { games: [{ appid: 1, playtimeMinutes: 60 }, { appid: 3, playtimeMinutes: 0 }], freeGamesPlayed: [{ appid: 4, playtimeMinutes: 600 }] },
      ],
      2
    );
    assert.deepEqual(list, [{ appid: 4, hours: 10 }, { appid: 1, hours: 2 }]);
  });

  it("never shows software, adult games or games without a picture", () => {
    const assets = { asset_url_format: "steam/apps/1/${FILENAME}?t=1", library_hero: "hero.jpg" };
    const games = showableGames([
      { appid: 1, name: "Fine", type: 0, assets, content_descriptorids: [2, 5] },
      { appid: 2, name: "Wallpapers", type: 6, assets },
      { appid: 3, name: "Adult", type: 0, assets, content_descriptorids: [3] },
      { appid: 4, name: "No picture", type: 0 },
    ]);
    assert.deepEqual([...games], [
      [1, { name: "Fine", image: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1/hero.jpg?t=1" }],
    ]);
  });
});

describe("copiedFamilies", () => {
  const people = (familyId: string, ...ids: Array<string | null>) =>
    ids.map((steamId) => ({ familyId, steamId }));

  it("keeps one family per group of people, the owned one first", () => {
    const copies = copiedFamilies(
      [{ id: "old", owned: false }, { id: "test", owned: false }, { id: "real", owned: true }, { id: "other", owned: false }],
      [...people("old", "1", "2"), ...people("test", "2", "1"), ...people("real", "1", "2"), ...people("other", "1", "2", "3")]
    );
    assert.deepEqual([...copies].sort(), ["old", "test"]);
  });

  it("never calls a family with someone unknown a copy", () => {
    const copies = copiedFamilies(
      [{ id: "a", owned: false }, { id: "b", owned: false }],
      [...people("a", "1", null), ...people("b", "1", null)]
    );
    assert.equal(copies.size, 0);
  });
});

describe("buildBoard", () => {
  it("ranks the newest count and shares a place between equals", () => {
    const board = buildBoard(
      [row("a", "2026-W52", 5), row("a", "2026-W53", 50), row("b", "2026-W53", 80), row("c", "2026-W53", 50), row("d", "2026-W53", 10)],
      { known: all("a", "b", "c", "d"), hidden: none, mine: all("d") }
    );
    assert.equal(board.total, 4);
    assert.deepEqual(
      board.entries.map((e) => [e.name, e.rank.value, e.mine]),
      [["Name b", 1, false], ["Name a", 2, false], ["Name c", 2, false], ["Name d", 4, true]]
    );
  });

  it("leaves out whoever is hidden or gone, and closes the gap", () => {
    const rows = [row("a", "2026-W53", 90), row("b", "2026-W53", 80), row("c", "2026-W53", 70)];
    const board = buildBoard(rows, { known: all("b", "c"), hidden: all("b"), mine: none });
    assert.equal(board.total, 1);
    assert.deepEqual(board.entries.map((e) => [e.name, e.rank.value]), [["Name c", 1]]);
  });

  it("counts places climbed without newcomers, across a new year", () => {
    const board = buildBoard(
      [row("a", "2026-W53", 30), row("b", "2026-W53", 20), row("a", "2027-W01", 30), row("b", "2027-W01", 40), row("new", "2027-W01", 99)],
      { known: all("a", "b", "new"), hidden: none, mine: none }
    );
    const climbed = Object.fromEntries(board.entries.map((e) => [e.name, e.climbed.value]));
    assert.deepEqual(climbed, { "Name new": null, "Name b": 1, "Name a": -1 });
  });

  it("never sends an id", () => {
    const board = buildBoard([row("76561198000000001", "2026-W53", 1)], {
      known: all("76561198000000001"),
      hidden: none,
      mine: none,
    });
    const [entry] = board.entries;
    assert.ok(!JSON.stringify({ ...entry, name: "" }).includes("76561198000000001"));
  });

  it("sends the top of every ranking, and yourself wherever you are", () => {
    const rows = Array.from({ length: 250 }, (_, i) => row(`p${i}`, "2026-W53", 1000 - i, i, 0));
    const board = buildBoard(rows, {
      known: new Set(rows.map((r) => r.subjectId)),
      hidden: none,
      mine: all("p120"),
    });
    assert.equal(board.total, 250);
    // Everyone has the same hours, so all share first place there.
    assert.equal(board.entries.length, 250);
    const spread = buildBoard(rows.map((r, i) => ({ ...r, hours: 1000 - i })), {
      known: new Set(rows.map((r) => r.subjectId)),
      hidden: none,
      mine: all("p120"),
    });
    // 100 by value and hours, 100 by games, and p120.
    assert.equal(spread.entries.length, 201);
    assert.equal(sortBoard(spread.entries, "games")[0].name, "Name p249");
  });

  it("is fine with nobody on it", () => {
    assert.deepEqual(buildBoard([], { known: none, hidden: none, mine: none }), { total: 0, entries: [] });
  });
});

describe("board text", () => {
  it("writes places and numbers", () => {
    assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 112, 1002].map(ordinal), [
      "1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "112th", "1,002nd",
    ]);
    assert.equal(boardNumber(1141.7, "value"), "$1,142");
    assert.equal(boardNumber(2742.2, "hours"), "2,742");
  });
});
