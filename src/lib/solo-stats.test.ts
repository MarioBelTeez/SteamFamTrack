import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { FamilyAnalysis, GameInfo, MemberLibrary } from "./types";

const { soloStats } = (await import(
  `./solo-stats${".ts"}`
)) as typeof import("./solo-stats");

const game = (appid: number, name: string, playtimeMinutes?: number): GameInfo => ({
  appid,
  name,
  rawPrice: 10,
  isFree: false,
  familySharingExcluded: false,
  headerImage: "",
  playtimeMinutes,
});

const member = (id: string, sharePercent: number) => ({
  memberId: id,
  name: id,
  steamId64: `765${id}`,
  totalGames: 4,
  exclusiveGames: 1,
  totalRawValue: 40,
  sharePercent,
});

const analysis = {
  members: [member("a", 20), member("b", 50), member("c", 30)],
  fairness: { expectedSharePercent: 33.3, upNextMemberId: "a" },
} as unknown as FamilyAnalysis;

const library = (id: string, games: GameInfo[]) =>
  ({ steamId64: `765${id}`, games }) as unknown as MemberLibrary;

describe("solo stats", () => {
  it("sums one person's own numbers", () => {
    const stats = soloStats(
      analysis,
      [
        library("b", [game(9, "Other", 9999)]),
        library("a", [game(1, "Short", 30), game(2, "Long", 600), game(3, "Unplayed", 0)]),
      ],
      "765a"
    );
    assert.deepEqual(stats, {
      games: 4,
      onlyYours: 1,
      value: 40,
      sharePercent: 20,
      equalSharePercent: 33.3,
      rank: 3,
      familySize: 3,
      isUpNext: true,
      hours: 11,
      neverPlayed: 1,
      mostPlayed: { name: "Long", hours: 10 },
    });
  });

  it("leaves playtime out when Steam hides it", () => {
    const stats = soloStats(analysis, [library("a", [game(1, "X"), game(2, "Y", 0)])], "765a");
    assert.equal(stats?.hours, null);
    assert.equal(stats?.neverPlayed, null);
    assert.equal(stats?.mostPlayed, null);
  });

  it("is empty for someone who is not in the family", () => {
    assert.equal(soloStats(analysis, [], "765z"), null);
    assert.equal(soloStats(null, [], "765a"), null);
    assert.equal(soloStats(analysis, [], undefined), null);
  });
});
