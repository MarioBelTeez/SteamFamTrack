import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { FamilyCartItem } from "./family-cart";
import type { EnrichedStoreGame } from "./steam-check";

const {
  canAddGameUnderBudget,
  MAX_MEMBER_BUDGET_CENTS,
  memberPickCapCents,
  parseBudgetPatch,
  parseCartBudgets,
  summarizeCartBudgets,
} = (await import(`./cart-budget${".ts"}`)) as typeof import("./cart-budget");

function makeGame(
  appid: number,
  priceCents: number,
  isFree = false
): EnrichedStoreGame {
  return {
    appid,
    name: `Game ${appid}`,
    headerImage: `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appid}/header.jpg`,
    storeUrl: `https://store.steampowered.com/app/${appid}`,
    isFree,
    familySharingSupported: true,
    discountPercent: 50,
    initialFormatted: "$20.00",
    finalFormatted: `$${(priceCents / 100).toFixed(2)}`,
    finalPriceCents: priceCents,
  };
}

function makeItem(
  appid: number,
  priceCents: number,
  addedBySteamId64: string,
  addedByName: string
): FamilyCartItem {
  return {
    game: makeGame(appid, priceCents),
    addedBySteamId64,
    addedByName,
    addedAt: "2026-12-22T18:00:00.000Z",
  };
}

describe("memberPickCapCents", () => {
  it("caps wheel additions at 50% of budget contribution", () => {
    assert.equal(memberPickCapCents(2000), 1000); // $20 -> $10
    assert.equal(memberPickCapCents(5000), 2500); // $50 -> $25
    assert.equal(memberPickCapCents(10000), 5000); // $100 -> $50
  });

  it("rounds odd cents down and clamps non-positive values to 0", () => {
    assert.equal(memberPickCapCents(101), 50);
    assert.equal(memberPickCapCents(0), 0);
    assert.equal(memberPickCapCents(-500), 0);
  });
});

describe("canAddGameUnderBudget", () => {
  it("allows everything when no budgets are set yet", () => {
    const res = canAddGameUnderBudget([], {}, "76561198000000001", makeGame(1, 5999));
    assert.deepEqual(res, { allowed: true });
  });

  it("allows additions up to 50% of the member's budget and blocks going over", () => {
    const budgets = { "76561198000000001": 2000 }; // $20 budget -> $10 cap
    const existing = [makeItem(1, 600, "76561198000000001", "Alice")]; // $6 used

    assert.deepEqual(
      canAddGameUnderBudget(existing, budgets, "76561198000000001", makeGame(2, 400)),
      { allowed: true }
    );

    assert.deepEqual(
      canAddGameUnderBudget(existing, budgets, "76561198000000001", makeGame(3, 401)),
      {
        allowed: false,
        reason: "over-budget-cap",
        budgetCents: 2000,
        capCents: 1000,
        usedCents: 600,
        remainingCents: 400,
        gamePriceCents: 401,
      }
    );
  });

  it("requires a budget contribution before adding paid games once pot budgets are active", () => {
    const budgets = { "76561198000000001": 5000 };
    assert.deepEqual(
      canAddGameUnderBudget([], budgets, "76561198000000002", makeGame(10, 500)),
      {
        allowed: false,
        reason: "no-budget",
        budgetCents: 0,
        capCents: 0,
        usedCents: 0,
        remainingCents: 0,
        gamePriceCents: 500,
      }
    );
  });

  it("always allows free games even with $0 budget", () => {
    const budgets = { "76561198000000001": 5000 };
    assert.deepEqual(
      canAddGameUnderBudget([], budgets, "76561198000000002", makeGame(10, 0, true)),
      { allowed: true }
    );
  });
});

describe("summarizeCartBudgets", () => {
  it("computes total pot, 50% cap, protected half, and per-member remaining allowance", () => {
    const members = [
      { memberId: "m1", steamId64: "76561198000000001", name: "Alice" },
      { memberId: "m2", steamId64: "76561198000000002", name: "Bob" },
      { memberId: "m3", steamId64: "76561198000000003", name: "Cara" },
    ];
    const budgets = {
      "76561198000000001": 2000, // $20 -> $10 cap
      "76561198000000002": 5000, // $50 -> $25 cap
      "76561198000000003": 10000, // $100 -> $50 cap
    };
    const items = [
      makeItem(1, 999, "76561198000000001", "Alice"),
      makeItem(2, 1500, "76561198000000002", "Bob"),
      makeItem(3, 2000, "76561198000000003", "Cara"),
    ];

    const summary = summarizeCartBudgets(items, members, budgets);
    assert.equal(summary.active, true);
    assert.equal(summary.totalPotCents, 17000);
    assert.equal(summary.totalCapCents, 8500);
    assert.equal(summary.totalAddedCents, 4499);
    assert.equal(summary.protectedPotCents, 12501);

    assert.equal(summary.members[0].capCents, 1000);
    assert.equal(summary.members[0].usedCents, 999);
    assert.equal(summary.members[0].remainingCents, 1);
    assert.equal(summary.members[1].capCents, 2500);
    assert.equal(summary.members[1].remainingCents, 1000);
    assert.equal(summary.members[2].capCents, 5000);
    assert.equal(summary.members[2].remainingCents, 3000);
  });
});

describe("parseCartBudgets & parseBudgetPatch", () => {
  it("drops invalid entries and zero values", () => {
    assert.deepEqual(
      parseCartBudgets({
        "76561198000000001": 2500,
        "76561198000000002": 0,
        bad: -10,
        tooBig: MAX_MEMBER_BUDGET_CENTS + 1,
        float: 12.5,
      }),
      { "76561198000000001": 2500 }
    );
  });

  it("validates PATCH payloads", () => {
    assert.deepEqual(parseBudgetPatch({ budgetCents: 5000 }), { budgetCents: 5000 });
    assert.deepEqual(
      parseBudgetPatch({ steamId64: "76561198000000001", budgetCents: 0 }),
      { steamId64: "76561198000000001", budgetCents: 0 }
    );
    assert.equal(parseBudgetPatch({ steamId64: "not-a-sid", budgetCents: 500 }), null);
    assert.equal(parseBudgetPatch({ budgetCents: -1 }), null);
  });
});
