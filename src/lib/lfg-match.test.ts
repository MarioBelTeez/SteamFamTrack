import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { MatchProfile } from "./lfg-match";

const {
  isPairAllowed,
  isFamilyRosterListable,
  libraryContributors,
  familyLibrary,
  gainsFor,
  scoreMatch,
  orderPair,
  selectNewMatches,
  decideResponse,
} = (await import(`./lfg-match${".ts"}`)) as typeof import("./lfg-match");

const TODAY = "2026-12-11";

function solo(overrides: Partial<MatchProfile> = {}): MatchProfile {
  return {
    id: "solo-1",
    kind: "solo",
    country: "FR",
    status: "active",
    seeking: "either",
    openSeats: null,
    ownedAppids: [1, 2],
    wishlistAppids: [3, 4],
    ...overrides,
  };
}

function family(overrides: Partial<MatchProfile> = {}): MatchProfile {
  return {
    id: "fam-1",
    kind: "family",
    country: "FR",
    status: "active",
    seeking: null,
    openSeats: [{ unlocksOn: null }],
    ownedAppids: [3, 4],
    wishlistAppids: [1, 2],
    ...overrides,
  };
}

describe("isPairAllowed", () => {
  it("allows solo join_family with a family that has a seat free now", () => {
    assert.equal(
      isPairAllowed(solo({ seeking: "join_family" }), family(), TODAY),
      true
    );
  });

  it("allows a family seat unlocking in 59 days and blocks 61 days", () => {
    // 2026-12-11 + 59 days = 2027-02-08; + 61 days = 2027-02-10
    assert.equal(
      isPairAllowed(
        solo({ seeking: "join_family" }),
        family({ openSeats: [{ unlocksOn: "2027-02-08" }] }),
        TODAY
      ),
      true
    );
    assert.equal(
      isPairAllowed(
        solo({ seeking: "join_family" }),
        family({ openSeats: [{ unlocksOn: "2027-02-10" }] }),
        TODAY
      ),
      false
    );
  });

  it("never allows family with family", () => {
    assert.equal(
      isPairAllowed(family({ id: "f1" }), family({ id: "f2" }), TODAY),
      false
    );
  });

  it("blocks different countries or paused profiles", () => {
    assert.equal(
      isPairAllowed(solo({ country: "US" }), family({ country: "FR" }), TODAY),
      false
    );
    assert.equal(
      isPairAllowed(solo({ status: "paused" }), family(), TODAY),
      false
    );
    assert.equal(
      isPairAllowed(solo(), family({ status: "dm_blocked" }), TODAY),
      false
    );
  });

  it("allows solo start_family with solo either, blocks solo join_family with join_family, and blocks solo start_family with family", () => {
    assert.equal(
      isPairAllowed(
        solo({ id: "s1", seeking: "start_family" }),
        solo({ id: "s2", seeking: "either" }),
        TODAY
      ),
      true
    );
    assert.equal(
      isPairAllowed(
        solo({ id: "s1", seeking: "join_family" }),
        solo({ id: "s2", seeking: "join_family" }),
        TODAY
      ),
      false
    );
    assert.equal(
      isPairAllowed(solo({ seeking: "start_family" }), family(), TODAY),
      false
    );
  });

  it("blocks self-matches and solo players already on the family roster", () => {
    assert.equal(
      isPairAllowed(
        solo({ id: "s1", contactSteamId64: "76561198000000001" }),
        family({ id: "f1", contactSteamId64: "76561198000000001" }),
        TODAY
      ),
      false
    );
    assert.equal(
      isPairAllowed(
        solo({ id: "s2", contactSteamId64: "76561198000000002" }),
        family({
          id: "f1",
          contactSteamId64: "76561198000000001",
          memberSteamIds: ["76561198000000001", "76561198000000002"],
        }),
        TODAY
      ),
      false
    );
  });
});

describe("isFamilyRosterListable", () => {
  it("accepts an under-capacity family whose open seats fit", () => {
    assert.equal(
      isFamilyRosterListable({
        ownerSteamId64: "owner",
        activeMemberSteamIds: ["owner", "m2", "m3", "m4"],
        openSeatsCount: 2,
        replaceMemberSteamIds: [],
      }),
      true
    );
  });

  it("does not need members to confirm, and counts unresolved members as seats", () => {
    assert.equal(
      isFamilyRosterListable({
        ownerSteamId64: "owner",
        activeMemberSteamIds: ["owner", "stranger", null],
        openSeatsCount: 3,
        replaceMemberSteamIds: [],
      }),
      true
    );
    assert.equal(
      isFamilyRosterListable({
        ownerSteamId64: "owner",
        activeMemberSteamIds: ["owner", "a", null, "b", "c"],
        openSeatsCount: 2,
        replaceMemberSteamIds: [],
      }),
      false
    );
  });

  it("rejects a missing owner or no open seats", () => {
    assert.equal(
      isFamilyRosterListable({
        ownerSteamId64: null,
        activeMemberSteamIds: ["m2"],
        openSeatsCount: 1,
        replaceMemberSteamIds: [],
      }),
      false
    );
    assert.equal(
      isFamilyRosterListable({
        ownerSteamId64: "owner",
        activeMemberSteamIds: ["owner"],
        openSeatsCount: 0,
        replaceMemberSteamIds: [],
      }),
      false
    );
  });

  it("rejects plain listings at 6/6", () => {
    assert.equal(
      isFamilyRosterListable({
        ownerSteamId64: "owner",
        activeMemberSteamIds: ["owner", "m2", "m3", "m4", "m5", "m6"],
        openSeatsCount: 1,
        replaceMemberSteamIds: [],
      }),
      false
    );
  });

  it("validates 6/6 replacement listings: targets on the roster, one seat each", () => {
    const six = ["owner", "m2", "m3", "m4", "m5", "m6"];
    const base = { ownerSteamId64: "owner", activeMemberSteamIds: six, openSeatsCount: 1 };
    assert.equal(isFamilyRosterListable({ ...base, replaceMemberSteamIds: ["m6"] }), true);
    assert.equal(isFamilyRosterListable({ ...base, replaceMemberSteamIds: ["gone"] }), false);
    assert.equal(isFamilyRosterListable({ ...base, openSeatsCount: 2, replaceMemberSteamIds: ["m6"] }), false);
    assert.equal(
      isFamilyRosterListable({ ...base, activeMemberSteamIds: six.slice(0, 5), replaceMemberSteamIds: ["m5"] }),
      false
    );
  });

  it("accepts several replacements when the seat count matches", () => {
    const six = ["owner", "m2", "m3", "m4", "m5", "m6"];
    const base = { ownerSteamId64: "owner", activeMemberSteamIds: six };
    assert.equal(isFamilyRosterListable({ ...base, openSeatsCount: 2, replaceMemberSteamIds: ["m5", "m6"] }), true);
    assert.equal(isFamilyRosterListable({ ...base, openSeatsCount: 1, replaceMemberSteamIds: ["m5", "m6"] }), false);
    assert.equal(isFamilyRosterListable({ ...base, openSeatsCount: 2, replaceMemberSteamIds: ["m5", "gone"] }), false);
    assert.equal(isFamilyRosterListable({ ...base, openSeatsCount: 2, replaceMemberSteamIds: ["m6", "m6"] }), false);
    assert.equal(isFamilyRosterListable({ ...base, openSeatsCount: 6, replaceMemberSteamIds: six }), false);
  });
});

describe("libraryContributors", () => {
  it("returns the owner plus confirmed members, never unconfirmed or unresolved ones", () => {
    assert.deepEqual(
      libraryContributors({
        ownerSteamId64: "owner",
        activeMemberSteamIds: ["owner", "m2", "m3", null],
        confirmedSteamIds: new Set(["m3", "outsider"]),
      }),
      ["owner", "m3"]
    );
  });

  it("includes the owner even without a roster row", () => {
    assert.deepEqual(
      libraryContributors({
        ownerSteamId64: "owner",
        activeMemberSteamIds: ["m2"],
        confirmedSteamIds: new Set(["m2"]),
      }),
      ["owner", "m2"]
    );
  });
});

describe("familyLibrary", () => {
  const pub = { profile: true, gameDetails: true, wishlist: true, allPublic: true };
  const priv = { profile: false, gameDetails: false, wishlist: false, allPublic: false };

  it("needs the owner fully public", () => {
    const res = familyLibrary("owner", [
      { steamId64: "owner", visibility: { ...pub, wishlist: false, allPublic: false }, ownedAppids: [1], wishlistAppids: [] },
      { steamId64: "m2", visibility: pub, ownedAppids: [2], wishlistAppids: [3] },
    ]);
    assert.equal(res.ownerPublic, false);
  });

  it("unions what each contributor shares and skips private ones", () => {
    const res = familyLibrary("owner", [
      { steamId64: "owner", visibility: pub, ownedAppids: [1, 2], wishlistAppids: [9] },
      { steamId64: "m2", visibility: { ...pub, wishlist: false, allPublic: false }, ownedAppids: [2, 3], wishlistAppids: [] },
      { steamId64: "m3", visibility: priv, ownedAppids: [], wishlistAppids: [] },
    ]);
    assert.equal(res.ownerPublic, true);
    assert.deepEqual(res.ownedAppids, [1, 2, 3]);
    assert.deepEqual(res.wishlistAppids, [9]);
    assert.deepEqual(res.sharingSteamIds, ["owner", "m2"]);
  });

  it("ignores a library Steam returned for a member whose game details are private", () => {
    const res = familyLibrary("owner", [
      { steamId64: "owner", visibility: pub, ownedAppids: [1], wishlistAppids: [9] },
      { steamId64: "m2", visibility: { ...priv, profile: true }, ownedAppids: [5], wishlistAppids: [6] },
    ]);
    assert.deepEqual(res.ownedAppids, [1]);
    assert.deepEqual(res.wishlistAppids, [9]);
    assert.deepEqual(res.sharingSteamIds, ["owner"]);
  });
});

describe("gainsFor", () => {
  it("returns sorted intersection and empty array on no overlap", () => {
    assert.deepEqual(gainsFor([4, 1, 2, 3], [5, 4, 3]), [3, 4]);
    assert.deepEqual(gainsFor([1, 2], [3, 4]), []);
  });
});

describe("scoreMatch", () => {
  it("returns 0 when either side has 0 gains and geometric mean otherwise", () => {
    assert.equal(scoreMatch(0, 5), 0);
    assert.equal(scoreMatch(5, 0), 0);
    assert.equal(scoreMatch(4, 9), 6);
  });
});

describe("orderPair", () => {
  it("orders lower string first", () => {
    assert.deepEqual(orderPair("b", "a"), ["a", "b"]);
    assert.deepEqual(orderPair("a", "b"), ["a", "b"]);
  });
});

describe("selectNewMatches", () => {
  it("enforces dailyCap and openCap on both sides, picking highest score first", () => {
    const candidates = [
      { aId: "p1", bId: "p2", score: 2 },
      { aId: "p1", bId: "p3", score: 10 },
      { aId: "p1", bId: "p4", score: 8 },
      { aId: "p1", bId: "p5", score: 6 },
      { aId: "p6", bId: "p7", score: 5 },
    ];
    const openCount = new Map<string, number>([["p6", 3]]);
    const createdToday = new Map<string, number>([["p3", 2]]);
    const picked = selectNewMatches({
      candidates,
      openCount,
      createdToday,
      dailyCap: 3,
      openCap: 3,
    });
    assert.deepEqual(picked, [
      { aId: "p1", bId: "p3", score: 10 },
      { aId: "p1", bId: "p4", score: 8 },
      { aId: "p1", bId: "p5", score: 6 },
    ]);
  });

  it("skips a candidate when the other side is already at dailyCap", () => {
    const picked = selectNewMatches({
      candidates: [
        { aId: "p1", bId: "p2", score: 10 },
        { aId: "p1", bId: "p3", score: 5 },
      ],
      openCount: new Map(),
      createdToday: new Map([["p2", 3]]),
      dailyCap: 3,
      openCap: 3,
    });
    assert.deepEqual(picked, [{ aId: "p1", bId: "p3", score: 5 }]);
  });
});

describe("decideResponse", () => {
  it("returns passed with revealNow false on pass", () => {
    assert.deepEqual(
      decideResponse({
        status: "notified",
        side: "a",
        response: "pass",
        aResponse: null,
        bResponse: null,
      }),
      { ok: true, nextStatus: "passed", revealNow: false }
    );
  });

  it("returns matched with revealNow true when the other side already accepted", () => {
    assert.deepEqual(
      decideResponse({
        status: "notified",
        side: "b",
        response: "accept",
        aResponse: "accept",
        bResponse: null,
      }),
      { ok: true, nextStatus: "matched", revealNow: true }
    );
  });

  it("returns notified with revealNow false on first accept", () => {
    assert.deepEqual(
      decideResponse({
        status: "notified",
        side: "a",
        response: "accept",
        aResponse: null,
        bResponse: null,
      }),
      { ok: true, nextStatus: "notified", revealNow: false }
    );
  });

  it("returns already_answered when the same side answers twice", () => {
    assert.deepEqual(
      decideResponse({
        status: "notified",
        side: "a",
        response: "pass",
        aResponse: "accept",
        bResponse: null,
      }),
      { ok: false, reason: "already_answered" }
    );
  });

  it("returns closed on matched, passed, or expired", () => {
    for (const status of ["matched", "passed", "expired"] as const) {
      assert.deepEqual(
        decideResponse({
          status,
          side: "a",
          response: "accept",
          aResponse: null,
          bResponse: null,
        }),
        { ok: false, reason: "closed" }
      );
    }
  });
});
