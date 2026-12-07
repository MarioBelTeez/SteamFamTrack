import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { MemberLibrary } from "./types";

const { analyzeFamily } = (await import(
  `./analyzer${".ts"}`
)) as typeof import("./analyzer");
const {
  computeFamilyWrapped,
  computePlayerWrapped,
  isTouchedInYear,
  signWrappedFamilyToken,
  summarizeFamilyAchievements,
  summarizePlayerAchievements,
  verifyWrappedFamilyToken,
} = (await import(`./wrapped${".ts"}`)) as typeof import("./wrapped");

const JAN_1_2026 = Date.UTC(2026, 0, 1, 0, 0, 0) / 1000;
const JUN_15_2026 = Date.UTC(2026, 5, 15, 12, 0, 0) / 1000;
const DEC_31_2025 = Date.UTC(2025, 11, 31, 23, 59, 59) / 1000;
const JAN_1_2027 = Date.UTC(2027, 0, 1, 0, 0, 0) / 1000;

function sampleLib(overrides: Partial<MemberLibrary> = {}): MemberLibrary {
  return {
    member: { id: "m1", name: "Mario", steamUrlOrId: "76561198000000001" },
    steamId64: "76561198000000001",
    personaName: "MarioBelTeez",
    avatarUrl: "https://avatars.steamstatic.com/a.jpg",
    profileUrl: "https://steamcommunity.com/profiles/76561198000000001",
    excludedCount: 1,
    games: [
      {
        appid: 1245620,
        name: "ELDEN RING",
        rawPrice: 59.99,
        isFree: false,
        familySharingExcluded: false,
        headerImage: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1245620/header.jpg",
        playtimeMinutes: 9000, // 150h
        lastPlayedUnix: JUN_15_2026,
      },
      {
        appid: 1091500,
        name: "Cyberpunk 2077",
        rawPrice: 59.99,
        isFree: false,
        familySharingExcluded: false,
        headerImage: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1091500/header.jpg",
        playtimeMinutes: 2400, // 40h
        lastPlayedUnix: DEC_31_2025,
      },
      {
        appid: 1172470,
        name: "Apex Legends",
        rawPrice: 0,
        isFree: true,
        familySharingExcluded: true,
        headerImage: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1172470/header.jpg",
        playtimeMinutes: 0,
        lastPlayedUnix: 0,
      },
    ],
    ...overrides,
  };
}

describe("isTouchedInYear", () => {
  it("checks exact UTC year boundaries", () => {
    assert.equal(isTouchedInYear(0, 2026), false);
    assert.equal(isTouchedInYear(DEC_31_2025, 2026), false);
    assert.equal(isTouchedInYear(JAN_1_2026, 2026), true);
    assert.equal(isTouchedInYear(JUN_15_2026, 2026), true);
    assert.equal(isTouchedInYear(JAN_1_2027, 2026), false);
  });
});

describe("computePlayerWrapped", () => {
  it("counts 2026-touched games, prioritizes them in spotlight, and computes archetype", () => {
    const res = computePlayerWrapped(sampleLib(), "ma", 22, {
      familyName: "BelTeez Squad",
      memberCount: 5,
      uniqueFamilyGames: 310,
      familyCatalogValue: 4200,
      playerSharePercent: 34.5,
    });

    assert.equal(res.hasLastPlayedData, true);
    assert.equal(res.gamesTouchedInYear, 1);
    assert.equal(res.totalGames, 3);
    assert.equal(res.shareableGames, 2);
    assert.equal(res.unplayedGames, 1);
    assert.equal(res.totalLifetimeHours, 190);
    assert.equal(res.spotlightGames[0].name, "ELDEN RING");
    assert.equal(res.spotlightGames[1].name, "Cyberpunk 2077");
    assert.equal(res.archetype.code, "FAMILY_PILLAR");
  });

  it("flags hasLastPlayedData=false when Steam hides rtime_last_played", () => {
    const lib = sampleLib({
      games: sampleLib().games.map((g) => ({ ...g, lastPlayedUnix: 0 })),
    });
    const res = computePlayerWrapped(lib, "ma", 10, null);
    assert.equal(res.hasLastPlayedData, false);
    assert.equal(res.gamesTouchedInYear, 0);
    assert.equal(res.spotlightGames[0].name, "ELDEN RING");
    assert.equal(res.archetype.code, "ONE_GAME_LOYALIST");
  });
});

describe("computeFamilyWrapped", () => {
  it("aggregates squad 2026 games, MVP contributor, and pool value", () => {
    const lib1 = sampleLib();
    const lib2: MemberLibrary = {
      member: { id: "m2", name: "Raf", steamUrlOrId: "76561198000000002" },
      steamId64: "76561198000000002",
      personaName: "Raf",
      avatarUrl: "",
      profileUrl: "https://steamcommunity.com/profiles/76561198000000002",
      excludedCount: 0,
      games: [
        {
          appid: 1245620,
          name: "ELDEN RING",
          rawPrice: 59.99,
          isFree: false,
          familySharingExcluded: false,
          headerImage: "",
          playtimeMinutes: 3600,
          lastPlayedUnix: JUN_15_2026,
        },
      ],
    };

    const analysis = analyzeFamily([lib1, lib2], "ma", false);
    const wrapped = computeFamilyWrapped({
      slug: "belteez-abcd",
      familyName: "BelTeez Family",
      region: "ma",
      libraries: [lib1, lib2],
      analysis,
    });

    assert.equal(wrapped.memberCount, 2);
    assert.equal(wrapped.gamesTouchedInYear, 1);
    assert.equal(wrapped.sharedObsessionsCount, 1);
    assert.equal(wrapped.mvpContributor?.name, "Mario");
    assert.equal(wrapped.memberStandings[0]?.roleBadge, "THE CARRY");
    assert.equal(wrapped.archetype.code, "ONE_CARRY_DYNASTY");
    assert.equal(wrapped.valueSplit.activeYearValue, 59.99);
    assert.equal(wrapped.valueSplit.dormantPlayedValue, 59.99);
    assert.equal(wrapped.valueSplit.unplayedValue, 0);
    assert.equal(wrapped.spotlightGames[0].appid, 1245620);
    assert.equal(wrapped.spotlightGames[0].touchedInYearCount, 2);
    assert.equal(wrapped.combinedLifetimeHours, 250);
  });
});

describe("wrapped family HMAC token", () => {
  const secret = "0123456789abcdef0123456789abcdef";

  it("verifies matching slug and rejects wrong slug, tamper, or expiry", () => {
    const token = signWrappedFamilyToken("squad-1234", secret, 60_000);
    assert.ok(token);
    assert.equal(verifyWrappedFamilyToken(token, "squad-1234", secret), true);
    assert.equal(verifyWrappedFamilyToken(token, "other-slug", secret), false);
    assert.equal(
      verifyWrappedFamilyToken(`${token}x`, "squad-1234", secret),
      false
    );

    const expired = signWrappedFamilyToken("squad-1234", secret, -1000);
    assert.equal(verifyWrappedFamilyToken(expired, "squad-1234", secret), false);
  });
});

describe("summarizePlayerAchievements & valueSplit", () => {
  it("computes monthly unlocks, rarest 2026 achievement, and perfected games", () => {
    const mar2026 = Math.floor(Date.UTC(2026, 2, 15, 12, 0, 0) / 1000);
    const nov2026 = Math.floor(Date.UTC(2026, 10, 20, 12, 0, 0) / 1000);
    const dec2025 = Math.floor(Date.UTC(2025, 11, 10, 12, 0, 0) / 1000);

    const summary = summarizePlayerAchievements(
      [
        {
          appid: 1245620,
          gameName: "ELDEN RING",
          achievements: [
            { apiname: "A1", achieved: 1, unlocktime: mar2026, name: "Shardbearer" },
            { apiname: "A2", achieved: 1, unlocktime: nov2026, name: "Elden Lord" },
          ],
          globalPercentages: { A1: 24.5, A2: 1.44 },
        },
        {
          appid: 413150,
          gameName: "Stardew Valley",
          achievements: [
            { apiname: "S1", achieved: 1, unlocktime: dec2025, name: "Old Trophy" },
            { apiname: "S2", achieved: 0, unlocktime: 0, name: "Locked" },
          ],
          globalPercentages: { S1: 0.5, S2: 10 },
        },
      ],
      2026
    );

    assert.ok(summary);
    assert.equal(summary.scannedGames, 2);
    assert.equal(summary.totalUnlockedInYear, 2);
    assert.equal(summary.perfectedGames, 1);
    assert.equal(summary.monthlyUnlocks[2], 1);
    assert.equal(summary.monthlyUnlocks[10], 1);
    assert.equal(summary.rarestAchievement?.name, "Elden Lord");
    assert.equal(summary.rarestAchievement?.globalPercent, 1.4);
  });

  it("attributes rarest squad 2026 achievement to the unlocking family member", () => {
    const jul2026 = Math.floor(Date.UTC(2026, 6, 10, 12, 0, 0) / 1000);
    const oct2026 = Math.floor(Date.UTC(2026, 9, 5, 12, 0, 0) / 1000);

    const squad = summarizeFamilyAchievements(
      [
        {
          memberName: "Mario",
          appid: 1245620,
          gameName: "ELDEN RING",
          achievements: [
            { apiname: "A1", achieved: 1, unlocktime: jul2026, name: "Shardbearer" },
          ],
          globalPercentages: { A1: 18.2 },
        },
        {
          memberName: "Raf",
          appid: 553850,
          gameName: "HELLDIVERS 2",
          achievements: [
            { apiname: "H1", achieved: 1, unlocktime: oct2026, name: "Gone in 360 Seconds!" },
          ],
          globalPercentages: { H1: 0.9 },
        },
      ],
      2026
    );

    assert.ok(squad);
    assert.equal(squad.totalUnlockedInYear, 2);
    assert.equal(squad.rarestAchievement?.name, "Gone in 360 Seconds!");
    assert.equal(squad.rarestAchievement?.unlockedBy, "Raf");
    assert.equal(squad.rarestAchievement?.globalPercent, 0.9);
  });
});
