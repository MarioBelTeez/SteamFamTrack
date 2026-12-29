import { describe, it } from "node:test";
import assert from "node:assert/strict";

const {
  isRecentActiveSpin,
  LIVE_SPIN_MAX_AGE_MS,
  parseLiveSpinStartPayload,
  parseLiveSpinState,
} = (await import(`./live-spin${".ts"}`)) as typeof import("./live-spin");

const samplePayload = {
  modeLabel: "Fairness odds, owners skipped",
  members: [
    {
      memberId: "m1",
      name: "Alice",
      baseDelta: -10,
      avatarUrl: "https://avatars.steamstatic.com/abc.jpg",
    },
    { memberId: "m2", name: "Bob", baseDelta: 10 },
  ],
  assignments: [
    {
      appid: 1245620,
      name: "Elden Ring",
      priceCents: 3599,
      memberId: "m1",
      odds: { m1: 0.7, m2: 0.3 },
    },
  ],
  headerImages: {
    "1245620": "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1245620/header.jpg",
    "999": "https://evil.example/x.png",
  },
};

describe("parseLiveSpinStartPayload", () => {
  it("accepts a valid payload and strips non-Steam image URLs", () => {
    const parsed = parseLiveSpinStartPayload(samplePayload);
    assert.ok(parsed);
    assert.equal(parsed.members.length, 2);
    assert.equal(parsed.assignments.length, 1);
    assert.deepEqual(parsed.headerImages, {
      "1245620":
        "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1245620/header.jpg",
    });
  });

  it("keeps two copies of one game apart by who added them", () => {
    const [first] = samplePayload.assignments;
    const parsed = parseLiveSpinStartPayload({
      ...samplePayload,
      assignments: [
        { ...first, addedBy: "76561198000000001" },
        { ...first, memberId: "m2", addedBy: "not-an-id" },
      ],
    });
    assert.deepEqual(
      parsed?.assignments.map((a) => a.addedBy),
      ["76561198000000001", undefined]
    );
  });

  it("rejects empty assignments or members", () => {
    assert.equal(
      parseLiveSpinStartPayload({ ...samplePayload, assignments: [] }),
      null
    );
    assert.equal(
      parseLiveSpinStartPayload({ ...samplePayload, members: [] }),
      null
    );
  });
});

describe("isRecentActiveSpin", () => {
  it("accepts fresh active spins and ignores closed or stale spins", () => {
    const now = Date.parse("2026-12-22T20:00:00.000Z");
    const fresh = parseLiveSpinState({
      ...samplePayload,
      spinId: "spin-1",
      startedBySteamId64: "76561198000000001",
      startedByName: "Alice",
      startedAt: "2026-12-22T19:59:30.000Z",
      status: "active",
    });
    assert.ok(fresh);
    assert.equal(isRecentActiveSpin(fresh, now), true);
    assert.equal(
      isRecentActiveSpin({ ...fresh, status: "closed" }, now),
      false
    );
    assert.equal(
      isRecentActiveSpin(fresh, now + LIVE_SPIN_MAX_AGE_MS + 1000),
      false
    );
  });
});

describe("member budgets in a live spin", () => {
  const withBudget = (budgetCents: unknown) =>
    parseLiveSpinStartPayload({
      ...samplePayload,
      members: [{ ...samplePayload.members[0], budgetCents }, samplePayload.members[1]],
    });

  it("keeps budgets, so everyone watching sees the money count down", () => {
    assert.equal(withBudget(9000)?.members[0].budgetCents, 9000);
    assert.equal(withBudget(0)?.members[0].budgetCents, 0);
  });

  it("loads spins saved without budgets, and drops amounts that make no sense", () => {
    const old = parseLiveSpinStartPayload(samplePayload);
    assert.ok(old);
    assert.equal("budgetCents" in old.members[0], false);
    for (const bad of [-5, 12.5, "9000", Number.NaN]) {
      const parsed = withBudget(bad);
      assert.ok(parsed);
      assert.equal("budgetCents" in parsed.members[0], false);
    }
  });
});
