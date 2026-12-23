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
  parsePickedForSteamId64,
  resolveCartPickActor,
  roundBudgetToStep,
  stepBudgetCents,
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

  it("keeps older budgets that are not multiples of 5 when reading", () => {
    assert.deepEqual(parseCartBudgets({ "76561198000000001": 2300 }), {
      "76561198000000001": 2300,
    });
  });

  it("rounds PATCH budgets to the nearest 5", () => {
    assert.deepEqual(parseBudgetPatch({ budgetCents: 2300 }), { budgetCents: 2500 });
    assert.deepEqual(parseBudgetPatch({ budgetCents: 2200 }), { budgetCents: 2000 });
    assert.deepEqual(
      parseBudgetPatch({ steamId64: "76561198000000001", budgetCents: 249 }),
      { steamId64: "76561198000000001", budgetCents: 0 }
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

// The owner's report: "if I add 100 to my budget I add 50, but if Adam adds 25 I still add
// just 50 and Adam picks his 12.5".
const MARIO = "76561198000000101";
const ADAM = "76561198000000102";
const OUTSIDER = "76561198000000999";
const FAMILY = [
  { memberId: "m-mario", steamId64: MARIO, name: "Mario" },
  { memberId: "m-adam", steamId64: ADAM, name: "Adam" },
];
const PICK_MEMBERS = FAMILY.map((m) => ({ steamId64: m.steamId64, name: m.name }));

function mario(summary: ReturnType<typeof summarizeCartBudgets>) {
  return summary.members.find((m) => m.steamId64 === MARIO)!;
}
function adam(summary: ReturnType<typeof summarizeCartBudgets>) {
  return summary.members.find((m) => m.steamId64 === ADAM)!;
}

describe("per-member wheel caps (Mario $100, Adam $25)", () => {
  const budgets = { [MARIO]: 10000, [ADAM]: 2500 };

  it("Mario can add up to $50 and Adam up to $12.50", () => {
    const summary = summarizeCartBudgets([], FAMILY, budgets);
    assert.equal(mario(summary).capCents, 5000);
    assert.equal(adam(summary).capCents, 1250);

    assert.deepEqual(canAddGameUnderBudget([], budgets, MARIO, makeGame(1, 5000)), {
      allowed: true,
    });
    assert.equal(canAddGameUnderBudget([], budgets, MARIO, makeGame(1, 5001)).allowed, false);
    assert.deepEqual(canAddGameUnderBudget([], budgets, ADAM, makeGame(2, 1250)), {
      allowed: true,
    });
    assert.equal(canAddGameUnderBudget([], budgets, ADAM, makeGame(2, 1251)).allowed, false);
  });

  it("Adam setting or raising his budget never changes Mario's cap", () => {
    for (const adamBudget of [0, 2500, 5000, 20000]) {
      const next = { [MARIO]: 10000, ...(adamBudget ? { [ADAM]: adamBudget } : {}) };
      const summary = summarizeCartBudgets([], FAMILY, next);
      assert.equal(mario(summary).capCents, 5000, `Adam at ${adamBudget}`);
      assert.equal(adam(summary).capCents, adamBudget / 2);
      // A $50 game still fits Mario, a $50.01 one still does not.
      assert.equal(canAddGameUnderBudget([], next, MARIO, makeGame(1, 5000)).allowed, true);
      assert.equal(canAddGameUnderBudget([], next, MARIO, makeGame(1, 5001)).allowed, false);
    }
  });

  it("a pick made for Adam counts against Adam only", () => {
    // Mario is at the screen and adds a $10 game for Adam.
    const actor = resolveCartPickActor({
      requesterSteamId64: MARIO,
      requesterName: "Mario",
      pickedForSteamId64: ADAM,
      members: PICK_MEMBERS,
    });
    assert.ok(actor.ok);
    assert.equal(actor.steamId64, ADAM);
    assert.equal(actor.pickedForOther, true);

    const game = makeGame(7, 1000);
    assert.equal(canAddGameUnderBudget([], budgets, actor.steamId64, game).allowed, true);
    const items = [makeItem(7, 1000, actor.steamId64, actor.name)];

    const summary = summarizeCartBudgets(items, FAMILY, budgets);
    assert.equal(adam(summary).usedCents, 1000);
    assert.equal(adam(summary).remainingCents, 250);
    assert.equal(mario(summary).usedCents, 0);
    assert.equal(mario(summary).remainingCents, 5000);

    // Adam has $2.50 left: a $5 pick for him is blocked, the same game for Mario is fine.
    assert.equal(canAddGameUnderBudget(items, budgets, ADAM, makeGame(8, 500)).allowed, false);
    assert.equal(canAddGameUnderBudget(items, budgets, MARIO, makeGame(8, 500)).allowed, true);
  });

  it("removing Adam's pick restores Adam's allowance", () => {
    const items = [
      makeItem(7, 1000, ADAM, "Adam"),
      makeItem(9, 2000, MARIO, "Mario"),
    ];
    const after = items.filter((item) => item.game.appid !== 7);
    const summary = summarizeCartBudgets(after, FAMILY, budgets);
    assert.equal(adam(summary).remainingCents, 1250);
    assert.equal(mario(summary).remainingCents, 3000);
  });
});

describe("resolveCartPickActor & parsePickedForSteamId64", () => {
  it("charges the signed-in user when nobody else is picked", () => {
    assert.deepEqual(
      resolveCartPickActor({
        requesterSteamId64: MARIO,
        requesterName: "Mario",
        members: PICK_MEMBERS,
      }),
      { ok: true, steamId64: MARIO, name: "Mario", pickedForOther: false }
    );
    assert.deepEqual(
      resolveCartPickActor({
        requesterSteamId64: MARIO,
        requesterName: "Mario",
        pickedForSteamId64: MARIO,
        members: [],
      }),
      { ok: true, steamId64: MARIO, name: "Mario", pickedForOther: false }
    );
  });

  it("rejects picking for someone who is not a member of the family", () => {
    const res = resolveCartPickActor({
      requesterSteamId64: MARIO,
      requesterName: "Mario",
      pickedForSteamId64: OUTSIDER,
      members: PICK_MEMBERS,
    });
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.status, 400);
      assert.match(res.error, /not a member/);
    }
  });

  it("parses the optional pickedForSteamId64 field", () => {
    assert.deepEqual(parsePickedForSteamId64({}), { ok: true });
    assert.deepEqual(parsePickedForSteamId64({ pickedForSteamId64: null }), { ok: true });
    assert.deepEqual(parsePickedForSteamId64({ pickedForSteamId64: ` ${ADAM} ` }), {
      ok: true,
      steamId64: ADAM,
    });
    assert.deepEqual(parsePickedForSteamId64({ pickedForSteamId64: "123" }), { ok: false });
    assert.deepEqual(parsePickedForSteamId64({ pickedForSteamId64: 76561198000000102 }), {
      ok: false,
    });
  });
});

describe("budget steps of 5", () => {
  it("rounds typed values to the nearest 5 and clamps at 0", () => {
    assert.equal(roundBudgetToStep(2300), 2500); // 23 -> 25
    assert.equal(roundBudgetToStep(2200), 2000); // 22 -> 20
    assert.equal(roundBudgetToStep(2250), 2500); // 22.50 -> 25
    assert.equal(roundBudgetToStep(0), 0);
    assert.equal(roundBudgetToStep(-700), 0);
    assert.equal(roundBudgetToStep(Number.NaN), 0);
    assert.equal(roundBudgetToStep(MAX_MEMBER_BUDGET_CENTS + 4000), MAX_MEMBER_BUDGET_CENTS);
  });

  it("arrows move by 5 and snap older off-step values onto the grid", () => {
    assert.equal(stepBudgetCents(0, 1), 500);
    assert.equal(stepBudgetCents(2500, 1), 3000);
    assert.equal(stepBudgetCents(2500, -1), 2000);
    assert.equal(stepBudgetCents(2300, 1), 2500);
    assert.equal(stepBudgetCents(2300, -1), 2000);
    assert.equal(stepBudgetCents(500, -1), 0);
    assert.equal(stepBudgetCents(0, -1), 0);
    assert.equal(stepBudgetCents(MAX_MEMBER_BUDGET_CENTS, 1), MAX_MEMBER_BUDGET_CENTS);
  });
});
