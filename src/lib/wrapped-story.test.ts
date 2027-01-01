import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { MemberLibrary } from "./types";
import type { FamilyWrappedData, PlayerWrappedData } from "./wrapped";

const { analyzeFamily } = (await import(`./analyzer${".ts"}`)) as typeof import("./analyzer");
const { computeFamilyWrapped, computePlayerWrapped } = (await import(`./wrapped${".ts"}`)) as typeof import("./wrapped");
const { buildScenes, sharePicture } = (await import(`./wrapped-story${".ts"}`)) as typeof import("./wrapped-story");

const game = (appid: number, name: string, rawPrice: number, hours: number) => ({
  appid,
  name,
  rawPrice,
  isFree: rawPrice === 0,
  familySharingExcluded: rawPrice === 0,
  headerImage: "",
  playtimeMinutes: hours * 60,
});

function person(n: number, name: string, games: MemberLibrary["games"]): MemberLibrary {
  const steamId64 = `7656119800000000${n}`;
  return {
    member: { id: `m${n}`, name, steamUrlOrId: steamId64 },
    steamId64,
    personaName: name,
    avatarUrl: "",
    profileUrl: "",
    excludedCount: 0,
    games,
  };
}

const ALEX = person(1, "Alex", [game(10, "Portal", 10, 50), game(20, "Hades", 25, 0), game(30, "Dota 2", 0, 900)]);
const SAM = person(2, "Sam", [game(10, "Portal", 10, 20), game(30, "Dota 2", 0, 100)]);

const family = (libraries: MemberLibrary[]): FamilyWrappedData =>
  computeFamilyWrapped({
    slug: "adhoc",
    familyName: "The Foxes",
    region: "us",
    libraries,
    analysis: analyzeFamily(libraries, "us"),
    year: 2026,
  });

const WON = {
  scannedGames: 2,
  totalUnlockedInYear: 30,
  perfectedGames: 0,
  monthlyUnlocks: [0, 0, 20, 0, 0, 0, 0, 10, 0, 0, 0, 0],
  rarestAchievement: null,
};

describe("Wrapped story", () => {
  it("counts free games in the family's top game", () => {
    const scene = buildScenes(family([ALEX, SAM])).find((s) => s.kind === "game");
    assert.equal(scene?.big, "Dota 2");
    assert.equal(scene?.kind === "game" && scene.tag, "1,000 hours");
  });

  it("names what nobody opened", () => {
    const pile = buildScenes(family([ALEX, SAM])).find((s) => s.kind === "pile");
    assert.equal(pile?.big, "$25");
    assert.match(pile?.line ?? "", /^1 game, like Hades\./);
  });

  it("says nothing is unopened when someone hides their hours", () => {
    const hidden = person(2, "Sam", [game(10, "Portal", 10, 0), game(40, "Celeste", 20, 0)]);
    assert.equal(buildScenes(family([ALEX, hidden])).some((s) => s.kind === "pile"), false);
  });

  it("only tells the year in achievements, and skips them when there are none", () => {
    const data = family([ALEX, SAM]);
    assert.equal(buildScenes({ ...data, achievements: null } as FamilyWrappedData).some((s) => s.kind === "won"), false);
    const won = buildScenes({ ...data, achievements: WON } as unknown as FamilyWrappedData).find((s) => s.kind === "won");
    assert.equal(won?.big, "30");
    assert.match(won?.line ?? "", /^March was the big one with 20\./);
  });

  it("puts everyone in the family's picture", () => {
    const picture = sharePicture(family([ALEX, SAM]));
    assert.equal(picture.title, "The Foxes 2026");
    assert.equal(picture.tag, "Alex carried");
    assert.deepEqual(picture.bands.map((b) => b.name), ["Alex", "Sam"]);
  });
});

describe("Wrapped of one person", () => {
  const solo: PlayerWrappedData = computePlayerWrapped(ALEX, "us", null, null, 2026);

  it("has no carry screen and doesn't show the top game twice in the picture", () => {
    assert.equal(buildScenes(solo).some((s) => s.kind === "carry"), false);
    const picture = sharePicture(solo);
    assert.equal(picture.appid, 30);
    assert.match(picture.line, /900 hours in Dota 2 alone$/);
    assert.equal(picture.bands.some((b) => b.appid === 30), false);
  });
});
