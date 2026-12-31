import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  CooldownTracker,
  PROFILE_CARD_TTL_MS,
  buildProfileDiff,
  canEditCard,
  decodeProfileCustomId,
  encodeProfileCustomId,
  isCardExpired,
  isProfileCustomId,
  type ProfileCardState,
} from "./profile-state";

const STATE: ProfileCardState = {
  ownerId: "123456789012345678",
  steamId64: "76561198012345678",
  region: "eu",
  view: "value",
};

describe("profile customId encoding", () => {
  it("round-trips every action within Discord's 100-char limit", () => {
    for (const action of ["v", "r", "c", "a"] as const) {
      const id = encodeProfileCustomId(action, STATE);
      assert.ok(id.length <= 100);
      assert.ok(isProfileCustomId(id));
      assert.deepEqual(decodeProfileCustomId(id), { action, ...STATE });
    }
  });

  it("rejects malformed or tampered ids", () => {
    const bad = [
      "pf:v:123456789012345678:76561198012345678:eu",
      "pf:x:123456789012345678:76561198012345678:eu:value",
      "pf:v:abc:76561198012345678:eu:value",
      "pf:v:123456789012345678:7656:eu:value",
      "pf:v:123456789012345678:76561198012345678:zz:value",
      "pf:v:123456789012345678:76561198012345678:eu:hacked",
      "kos:v:123456789012345678:76561198012345678:eu:value",
      `pf:v:${"1".repeat(120)}`,
    ];
    for (const id of bad) assert.equal(decodeProfileCustomId(id), null, id);
    assert.equal(isProfileCustomId("family:board"), false);
  });
});

describe("card guards", () => {
  it("only lets the card owner edit", () => {
    assert.equal(canEditCard(STATE.ownerId, STATE.ownerId), true);
    assert.equal(canEditCard("999999999999999999", STATE.ownerId), false);
  });

  it("expires controls after the TTL", () => {
    const now = 10_000_000;
    assert.equal(isCardExpired(now - 1000, now), false);
    assert.equal(isCardExpired(now - PROFILE_CARD_TTL_MS - 1, now), true);
  });

  it("enforces a per-key cooldown and reports retry time", () => {
    const cd = new CooldownTracker(5000);
    assert.deepEqual(cd.hit("u1", 0), { ok: true, retryInMs: 0 });
    assert.deepEqual(cd.hit("u1", 2000), { ok: false, retryInMs: 3000 });
    assert.equal(cd.hit("u2", 2000).ok, true);
    assert.equal(cd.hit("u1", 5000).ok, true);
  });

  it("prunes stale keys once over capacity", () => {
    const cd = new CooldownTracker(1000, 2);
    cd.hit("a", 0);
    cd.hit("b", 0);
    cd.hit("c", 0);
    // Over capacity → stale a/b/c pruned, so all are allowed again.
    assert.equal(cd.hit("a", 5000).ok, true);
    assert.equal(cd.hit("b", 5000).ok, true);
  });
});

describe("buildProfileDiff", () => {
  const mine = {
    personaName: "Mario",
    steamLevel: 42,
    totalGames: 300,
    shareableGames: 250,
    totalRawValue: 4000,
    avgGameValue: 13.33,
    totalPlaytimeHours: 1200,
  };
  const theirs = {
    personaName: "Totsukio",
    steamLevel: 50,
    totalGames: 200,
    shareableGames: 180,
    totalRawValue: 3000,
    avgGameValue: 15,
    totalPlaytimeHours: 1200,
  };

  it("diffs every stat from the clicker's point of view", () => {
    const diff = buildProfileDiff(mine, theirs, "$");
    const byLabel = Object.fromEntries(diff.rows.map((r) => [r.label, r]));
    assert.equal(byLabel["Steam level"].winner, "theirs");
    assert.equal(byLabel["Steam level"].delta, "-8");
    assert.equal(byLabel["All games, full price"].winner, "mine");
    assert.equal(byLabel["All games, full price"].delta, "+$1,000.00");
    assert.equal(byLabel["Time played"].winner, "tie");
    assert.equal(byLabel["Time played"].delta, "same");
    assert.equal(diff.myWins, 3);
    assert.equal(diff.theirWins, 2);
    assert.match(diff.verdict, /You have the higher number 3 times, Totsukio 2 times/);
  });

  it("omits Steam level when either side hides it", () => {
    const diff = buildProfileDiff({ ...mine, steamLevel: null }, theirs, "€");
    assert.equal(diff.rows.some((r) => r.label === "Steam level"), false);
    assert.equal(diff.rows.length, 5);
  });

  it("reports a tie verdict", () => {
    const diff = buildProfileDiff(mine, mine, "$");
    assert.equal(diff.myWins, 0);
    assert.match(diff.verdict, /It is a tie/);
  });
});
