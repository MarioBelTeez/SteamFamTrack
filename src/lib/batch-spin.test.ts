import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { BatchGame, BatchMember } from "./batch-spin";

const { batchOdds, contributionFactors, spinBatch, summarizeBatch } = (await import(
  `./batch-spin${".ts"}`
)) as typeof import("./batch-spin");

const members: BatchMember[] = [
  { memberId: "a", name: "Amo", baseDelta: 0 },
  { memberId: "b", name: "Bilal", baseDelta: 0 },
  { memberId: "c", name: "Chadi", baseDelta: 0 },
];

function game(appid: number, priceCents: number, ownerIds: string[] = []): BatchGame {
  return { appid, name: `Game ${appid}`, priceCents, ownerIds };
}

/** Deterministic PRNG (mulberry32) so statistical checks are repeatable. */
function seeded(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

describe("contributionFactors", () => {
  it("falls evenly from 1 for the lowest contributor to 0.25 for the highest", () => {
    assert.deepEqual(
      contributionFactors([
        { ...members[0], baseDelta: -100 },
        { ...members[1], baseDelta: 0 },
        { ...members[2], baseDelta: 100 },
      ]),
      { a: 1, b: 0.625, c: 0.25 }
    );
  });

  it("is 1 for everyone when nobody stands out", () => {
    assert.deepEqual(contributionFactors(members), { a: 1, b: 1, c: 1 });
    assert.deepEqual(contributionFactors([]), {});
  });
});

describe("batchOdds", () => {
  it("gives equal odds to members with equal deltas", () => {
    const odds = batchOdds(members, { a: 0, b: 0, c: 0 }, 20);
    for (const id of ["a", "b", "c"]) {
      assert.ok(Math.abs(odds[id] - 1 / 3) < 1e-9);
    }
  });

  it("favours whoever has contributed least (lowest delta)", () => {
    const odds = batchOdds(members, { a: -20, b: 0, c: 20 }, 20);
    assert.ok(odds.a > odds.b && odds.b > odds.c);
    const sum = odds.a + odds.b + odds.c;
    assert.ok(Math.abs(sum - 1) < 1e-9);
  });

  it("never drops a member to zero odds", () => {
    const odds = batchOdds(members, { a: 0, b: 0, c: 10_000 }, 20);
    assert.ok(odds.c > 0);
  });
});

describe("spinBatch", () => {
  it("gives copies of the same game to different people", () => {
    for (const excludeOwners of [true, false]) {
      for (let seed = 1; seed <= 200; seed += 1) {
        const copies = [game(1, 500), game(1, 500), game(1, 500)];
        const result = spinBatch(copies, members, { excludeOwners, rng: seeded(seed) });
        assert.equal(new Set(result.map((r) => r.memberId)).size, 3);
      }
    }
  });

  it("leaves a copy over when everyone already has the game", () => {
    const result = spinBatch([game(1, 500, ["a"]), game(1, 500), game(1, 500, ["a", "b", "c"])], members, {
      excludeOwners: true,
      rng: () => 0,
    });
    assert.deepEqual(
      result.map((r) => r.memberId),
      ["b", "a", null]
    );
  });

  it("keeps who added each copy", () => {
    const [a, b] = spinBatch([{ ...game(1, 500), addedBy: "x" }, game(2, 100)], members, {
      excludeOwners: true,
    });
    assert.equal(a.addedBy, "x");
    assert.equal("addedBy" in b, false);
  });

  it("assigns the most expensive game first", () => {
    const games = [game(1, 999), game(2, 5999), game(3, 1999)];
    const result = spinBatch(games, members, { excludeOwners: true, rng: () => 0 });
    assert.deepEqual(
      result.map((r) => r.appid),
      [2, 3, 1]
    );
  });

  it("charges the winner the game's price, lowering their odds for the next game", () => {
    const games = [game(1, 6000), game(2, 6000)];
    const [first, second] = spinBatch(games, members, {
      excludeOwners: true,
      rng: () => 0,
    });
    assert.equal(first.memberId, "a");
    assert.ok(second.odds.a < first.odds.a);
    assert.ok(second.odds.b > first.odds.b);
  });

  it("skips owners of a game when excludeOwners is on", () => {
    const games = [game(1, 2000, ["a", "b"])];
    for (let i = 0; i < 20; i++) {
      const [r] = spinBatch(games, members, { excludeOwners: true, rng: seeded(i) });
      assert.equal(r.memberId, "c");
      assert.equal(r.odds.a, undefined);
    }
  });

  it("keeps owners in the draw when excludeOwners is off", () => {
    const games = [game(1, 2000, ["a", "b"])];
    const [r] = spinBatch(games, members, { excludeOwners: false, rng: () => 0 });
    assert.equal(r.memberId, "a");
  });

  it("leaves a game unassigned when everyone already owns it", () => {
    const games = [game(1, 2000, ["a", "b", "c"])];
    const [r] = spinBatch(games, members, { excludeOwners: true, rng: () => 0 });
    assert.equal(r.memberId, null);
    assert.equal(r.skipReason, "everyone-owns");
  });

  it("spreads spending more evenly than independent spins", () => {
    const games = [6000, 5000, 4000, 3000, 2000, 1000].map((p, i) => game(i + 1, p));
    let balancedSpread = 0;
    let naiveSpread = 0;
    const runs = 2000;
    const rng = seeded(42);
    for (let run = 0; run < runs; run++) {
      const result = spinBatch(games, members, { excludeOwners: true, rng });
      const totals = summarizeBatch(result, members).map((p) => p.totalCents);
      balancedSpread += Math.max(...totals) - Math.min(...totals);

      const naive: Record<string, number> = { a: 0, b: 0, c: 0 };
      for (const g of games) {
        const id = members[Math.floor(rng() * members.length)].memberId;
        naive[id] += g.priceCents;
      }
      const nt = Object.values(naive);
      naiveSpread += Math.max(...nt) - Math.min(...nt);
    }
    assert.ok(
      balancedSpread < naiveSpread * 0.8,
      `balanced ${balancedSpread / runs} vs naive ${naiveSpread / runs}`
    );
  });

  it("never charges anyone past their budget, and skips what nobody can afford", () => {
    const funded = [
      { ...members[0], budgetCents: 3000 },
      { ...members[1], budgetCents: 1000 },
      { ...members[2], budgetCents: 0 },
    ];
    // Twelve 5.00 games against 40.00: eight can be paid for, four cannot.
    const games = [game(1, 5000), ...Array.from({ length: 12 }, (_, i) => game(i + 2, 500))];
    for (let seed = 0; seed < 200; seed++) {
      const result = spinBatch(games, funded, { excludeOwners: true, rng: seeded(seed) });
      assert.equal(result[0].skipReason, "over-budget");
      const spent = funded.map((m) =>
        result.reduce((sum, r) => sum + (r.memberId === m.memberId ? r.priceCents : 0), 0)
      );
      assert.deepEqual(spent, [3000, 1000, 0]);
    }
  });

  it("gives odds by money left when everyone has contributed the same", () => {
    const funded = [
      { ...members[0], budgetCents: 9000 },
      { ...members[1], budgetCents: 3000 },
    ];
    const [r] = spinBatch([game(1, 500)], funded, { excludeOwners: true });
    assert.deepEqual(r.odds, { a: 0.75, b: 0.25 });
  });

  it("gives whoever contributed most a quarter of the pull, for the same budget", () => {
    const funded = [
      { ...members[0], baseDelta: -100, budgetCents: 9000 },
      { ...members[1], baseDelta: 100, budgetCents: 9000 },
    ];
    const [r] = spinBatch([game(1, 1000)], funded, { excludeOwners: true });
    assert.ok(Math.abs(r.odds.a - 0.8) < 1e-9);
    assert.ok(Math.abs(r.odds.b - 0.2) < 1e-9);
  });

  it("measures contribution over the whole family, also when some can't afford the game", () => {
    const funded = [
      { ...members[0], baseDelta: -100, budgetCents: 100 },
      { ...members[1], baseDelta: 0, budgetCents: 9000 },
      { ...members[2], baseDelta: 100, budgetCents: 9000 },
    ];
    const [r] = spinBatch([game(1, 1000)], funded, { excludeOwners: true });
    // Halfway up is 0.625, the top is 0.25.
    assert.equal(r.odds.a, undefined);
    assert.ok(Math.abs(r.odds.b - 0.625 / 0.875) < 1e-9);
  });

  it("splits a free game evenly once nobody has money left", () => {
    const broke = [
      { ...members[0], baseDelta: -50, budgetCents: 1000 },
      { ...members[1], baseDelta: 50, budgetCents: 0 },
    ];
    const free = spinBatch([game(1, 1000), game(2, 0)], broke, { excludeOwners: true })[1];
    assert.deepEqual(free.odds, { a: 0.5, b: 0.5 });
  });

  it("returns nothing for an empty family", () => {
    assert.deepEqual(spinBatch([game(1, 100)], [], { excludeOwners: true }), [
      {
        appid: 1,
        name: "Game 1",
        priceCents: 100,
        memberId: null,
        odds: {},
        skipReason: "no-members",
      },
    ]);
  });
});

describe("summarizeBatch", () => {
  it("groups games per member with totals, biggest spender first, and skips nobody", () => {
    const games = [game(1, 3000), game(2, 1000), game(3, 2000)];
    const result = [
      { ...games[0], memberId: "b", odds: {} },
      { ...games[1], memberId: "a", odds: {} },
      { ...games[2], memberId: "b", odds: {} },
    ];
    const summary = summarizeBatch(result, members);
    assert.deepEqual(
      summary.map((s) => [s.memberId, s.totalCents, s.games.map((g) => g.appid)]),
      [
        ["b", 5000, [1, 3]],
        ["a", 1000, [2]],
        ["c", 0, []],
      ]
    );
  });
});

describe("a free game when some people have no money left", () => {
  const members = [
    { memberId: "a", name: "A", baseDelta: 0, budgetCents: 2000 },
    { memberId: "b", name: "B", baseDelta: 0, budgetCents: 0 },
  ];
  const free = [{ appid: 1, name: "Free", priceCents: 0, ownerIds: [] }];
  it("leaves people without a chance off the wheel, and never picks them", () => {
    const [spin] = spinBatch(free, members, { excludeOwners: true, rng: () => 1 });
    assert.equal(spin.memberId, "a");
    assert.deepEqual(Object.keys(spin.odds), ["a"]);
  });
});
