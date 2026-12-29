import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { StoreFacts } from "./collections";

const { buildCollections, cleanCompany, filterCollections, labelInSeries, seriesTitle, sortByWorth } = (await import(
  `./collections${".ts"}`
)) as typeof import("./collections");

type Row = [name: string, devs: string[], pubs: string[], franchises: string[], released: number];

/** Copied from Steam's store on 2026-12-29. */
const FROM = ["FromSoftware, Inc."];
const BANDAI = "Bandai Namco Entertainment";
const SOULS: Row[] = [
  ["ELDEN RING", FROM, [...FROM, BANDAI], [], 1645744078],
  ["DARK SOULS™ III", FROM, [...FROM, BANDAI], ["Dark Souls"], 1460397600],
  [
    "Sekiro™: Shadows Die Twice - GOTY Edition",
    FROM,
    ["Activision (Excluding Japan and Asia)", "FromSoftware, Inc. (Japan)"],
    [],
    1553187600,
  ],
  ["DARK SOULS™: REMASTERED", ["QLOC", ...FROM], [...FROM, BANDAI], [], 1527116040],
  ["DARK SOULS™ II: Scholar of the First Sin", FROM, [BANDAI, ...FROM], [], 1427925660],
];

function shelves(rows: Row[]) {
  const games = rows.map(([name], i) => ({ appid: i + 1, name }));
  const facts = new Map<number, StoreFacts>(
    rows.map(([, developers, publishers, franchises, released], i) => [
      i + 1,
      { appid: i + 1, developers, publishers, franchises, released, cover: "" },
    ])
  );
  return buildCollections(games, facts);
}
const outline = (rows: Row[]) =>
  shelves(rows).map((s) => [s.name, s.series.map((x) => [x.name, x.games.map((g) => g.label)])]);

describe("buildCollections", () => {
  it("puts Dark Souls 1, 2, 3 in order under FromSoftware, then the one-offs", () => {
    assert.deepEqual(outline(SOULS), [
      [
        "FromSoftware",
        [
          ["Dark Souls", ["REMASTERED", "II: Scholar of the First Sin", "III"]],
          [null, ["Sekiro: Shadows Die Twice - GOTY Edition"]],
          [null, ["ELDEN RING"]],
        ],
      ],
    ]);
  });

  it("keeps Rockstar together, and fills in a series Steam forgot", () => {
    const R = ["Rockstar Games"];
    assert.deepEqual(
      outline([
        ["Red Dead Redemption 2", R, R, ["Red Dead Redemption"], 1575565200],
        ["Grand Theft Auto V Legacy", ["Rockstar North"], R, ["Grand Theft Auto"], 1428966000],
        [
          "Grand Theft Auto IV: The Complete Edition",
          ["Rockstar North", "Rockstar Toronto"],
          R,
          [],
          1585072800,
        ],
      ]),
      [
        [
          "Rockstar Games",
          [
            ["Grand Theft Auto", ["IV: The Complete Edition", "V Legacy"]],
            [null, ["Red Dead Redemption 2"]],
          ],
        ],
      ]
    );
  });

  it("places unnumbered games by date, also from another studio with the same publisher", () => {
    const B = ["Bethesda Softworks"];
    assert.deepEqual(
      outline([
        ["Fallout 4", ["Bethesda Game Studios"], B, ["Fallout"], 1447131600],
        ["Fallout: New Vegas", ["Obsidian Entertainment"], B, ["Fallout"], 1287464400],
        ["Fallout 3: Game of the Year Edition", ["Bethesda Game Studios"], B, ["Fallout"], 1255755600],
      ])[0][1],
      [["Fallout", ["3: Game of the Year Edition", "New Vegas", "4"]]]
    );
  });

  it("keeps same-named games from unrelated companies apart", () => {
    const out = shelves([
      ["Prey", ["Human Head"], ["2K"], [], 1],
      ["Prey", ["Arkane Studios"], ["Bethesda Softworks"], [], 2],
    ]);
    assert.equal(out.length, 1);
    assert.equal(out[0].name, null);
    assert.equal(out[0].series.length, 2);
  });

  it("joins a longer title to its series only within one company", () => {
    const V = ["Valve"];
    assert.deepEqual(
      outline([
        ["Portal", V, V, [], 1],
        ["Portal 2", V, V, ["Portal"], 3],
        ["Portal Stories: Mel", ["Prism Studios"], ["Prism Studios"], [], 2],
        ["Counter-Strike", V, V, [], 0],
        ["Counter-Strike Source", V, V, [], 1],
      ]),
      [
        [
          "Valve",
          [
            ["Counter-Strike", ["Counter-Strike", "Source"]],
            ["Portal", ["Portal", "2"]],
          ],
        ],
        [null, [[null, ["Portal Stories: Mel"]]]],
      ]
    );
  });

  it("still shows every game when Steam says nothing", () => {
    const out = buildCollections(
      [
        { appid: 1, name: "A" },
        { appid: 2, name: "B 2" },
      ],
      new Map()
    );
    assert.equal(out.flatMap((s) => s.series.flatMap((x) => x.games)).length, 2);
  });

  it("puts a many-studio game under its publisher", () => {
    const out = shelves([
      [
        "Call of Duty®",
        ["Treyarch", "Raven Software", "Beenox", "Infinity Ward"],
        ["Activision"],
        ["Call of Duty", "Modern Warfare"],
        1,
      ],
      ["Crash", ["Activision"], ["Activision"], [], 3],
    ]);
    assert.equal(out[0].name, "Activision");
  });
});

describe("filterCollections", () => {
  it("drops empty series and studios", () => {
    const out = filterCollections(shelves(SOULS), (g) => /sekiro/i.test(g.name));
    assert.equal(out.length, 1);
    assert.equal(out[0].series.length, 1);
    assert.deepEqual(filterCollections(shelves(SOULS), () => false), []);
  });
});

describe("sortByWorth", () => {
  it("puts the most valuable first, but keeps 1, 2, 3 and leaves the one-offs last", () => {
    const prices: Record<string, number> = { "ELDEN RING": 60, "DARK SOULS™ III": 60, Pricey: 500 };
    const V = ["Valve"];
    const out = sortByWorth(
      shelves([
        ...SOULS,
        ["Portal", V, V, [], 1],
        ["Portal 2", V, V, [], 2],
        ["Pricey", ["Solo"], ["Solo"], [], 1],
      ]),
      (g) => prices[g.name] ?? (g.name.startsWith("Portal") ? 100 : 10)
    );
    assert.deepEqual(out.map((s) => s.name), ["Valve", "FromSoftware", null]);
    assert.deepEqual(
      out[1].series.map((s) => s.games.map((g) => g.label)),
      [
        ["REMASTERED", "II: Scholar of the First Sin", "III"],
        ["ELDEN RING"],
        ["Sekiro: Shadows Die Twice - GOTY Edition"],
      ]
    );
  });
});

describe("names", () => {
  it("finds the series in a title", () => {
    for (const [name, want] of [
      ["Half-Life 2: Episode One", "Half-Life"],
      ["The Witcher: Enhanced Edition Director's Cut", "The Witcher"],
      ["Left 4 Dead 2", "Left 4 Dead"],
      ["Sid Meier’s Civilization® VI", "Sid Meier's Civilization"],
      ["DARK SOULS™: Prepare To Die™ Edition", "DARK SOULS"],
      ["1942", "1942"],
      ["ELDEN RING", "ELDEN RING"],
    ]) {
      assert.equal(seriesTitle(name), want);
    }
  });

  it("shortens labels only at a word", () => {
    assert.equal(labelInSeries("Hades II", "Hades"), "II");
    assert.equal(labelInSeries("Hades", "Hades"), "Hades");
    assert.equal(labelInSeries("Doomsday", "Doom"), "Doomsday");
    assert.equal(labelInSeries("DOOM + DOOM II", "DOOM"), "DOOM + DOOM II");
  });

  it("cleans company names", () => {
    assert.equal(cleanCompany("CAPCOM Co., Ltd."), "CAPCOM");
    assert.equal(cleanCompany("FromSoftware, Inc. (Japan)"), "FromSoftware");
    assert.equal(cleanCompany("Aspyr (Mac)"), null);
    assert.equal(cleanCompany("Iron Gate AB"), "Iron Gate");
  });
});
