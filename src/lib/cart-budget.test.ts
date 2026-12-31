import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { FamilyCartItem } from "./family-cart";
import type { EnrichedStoreGame } from "./steam-check";

const {
  canAddGameUnderBudget,
  decideCartAdd,
  gameBudgetBlock,
  gameBudgetBlockLabel,
  MAX_MEMBER_BUDGET_CENTS,
  NOT_ON_ROSTER_MESSAGE,
  memberPickCapCents,
  parseBudgetPatch,
  parseCartBudgets,
  parsePickedForSteamId64,
  resolveCartPickActor,
  clampBudgetCents,
  stepBudgetCents,
  summarizeCartBudgets,
} = (await import(`./cart-budget${".ts"}`)) as typeof import("./cart-budget");
const { steamIdFromDiscordLinkRow } = (await import(
  `./discord-links${".ts"}`
)) as typeof import("./discord-links");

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

describe("gameBudgetBlock (greying out games that no longer fit)", () => {
  const me = "76561198000000001";
  const other = "76561198000000002";

  it("blocks nothing while no member has a budget", () => {
    assert.equal(gameBudgetBlock([], {}, me, makeGame(1, 5999)), null);
  });

  it("greys out a game once the remaining budget is below its price", () => {
    // $20 budget -> $10 cap; $6 already picked -> $4 left.
    const items = [makeItem(1, 600, me, "Me")];
    const budgets = { [me]: 2000 };
    assert.equal(gameBudgetBlock(items, budgets, me, makeGame(2, 400)), null); // exactly fits
    assert.deepEqual(gameBudgetBlock(items, budgets, me, makeGame(3, 401)), {
      reason: "over-budget-cap",
      remainingCents: 400,
      gamePriceCents: 401,
      shortCents: 2, // 1 over the cap; the cap is half, so the budget needs 2 more
    });
  });

  it("keeps games already picked and free games normal", () => {
    const items = [makeItem(1, 900, me, "Me")];
    const budgets = { [me]: 1000 }; // $5 cap, already $9 used
    assert.equal(gameBudgetBlock(items, budgets, me, makeGame(1, 900)), null);
    assert.equal(gameBudgetBlock(items, budgets, me, makeGame(4, 0, true)), null);
  });

  it("updates live as picks are removed and the budget moves in 5-unit steps", () => {
    const game = makeGame(5, 1200); // $12
    const pick = makeItem(6, 500, me, "Me");
    assert.equal(gameBudgetBlock([pick], { [me]: 3000 }, me, game)?.reason, "over-budget-cap"); // $15 cap, $10 left
    assert.equal(gameBudgetBlock([], { [me]: 3000 }, me, game), null); // pick removed: $15 left
    assert.equal(gameBudgetBlock([pick], { [me]: 3500 }, me, game), null); // +$5 budget: $12.50 left
  });

  it("only counts the actor's own picks against their own budget", () => {
    const items = [makeItem(1, 1000, other, "Amo")];
    const budgets = { [me]: 2000, [other]: 2000 };
    assert.equal(gameBudgetBlock(items, budgets, me, makeGame(2, 1000)), null);
    assert.equal(gameBudgetBlock(items, budgets, other, makeGame(2, 1000))?.reason, "over-budget-cap");
  });

  it("flags members without a budget once budgets are in use", () => {
    const block = gameBudgetBlock([], { [other]: 2000 }, me, makeGame(2, 100));
    assert.equal(block?.reason, "no-budget");
  });

  it("labels the hint for yourself or for the member you add for", () => {
    const over = gameBudgetBlock([], { [me]: 100 }, me, makeGame(2, 100))!;
    const none = gameBudgetBlock([], { [other]: 2000 }, me, makeGame(2, 100))!;
    assert.equal(gameBudgetBlockLabel(over), "Over budget");
    assert.equal(gameBudgetBlockLabel(over, "Amo"), "Over Amo's budget");
    assert.equal(gameBudgetBlockLabel(none), "No budget set");
    assert.equal(gameBudgetBlockLabel(none, "Amo"), "No budget set for Amo");
  });

  it("adding exactly the shortfall to the budget unlocks the game, one cent less does not", () => {
    const items = [makeItem(1, 633, me, "Me")];
    const game = makeGame(2, 1149);
    const budget = 1731; // odd cents: the cap rounds down
    const short = gameBudgetBlock(items, { [me]: budget }, me, game)!.shortCents;
    assert.equal(gameBudgetBlock(items, { [me]: budget + short }, me, game), null);
    assert.notEqual(gameBudgetBlock(items, { [me]: budget + short - 1 }, me, game), null);
  });
});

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
  it("charges a second copy to whoever adds it", () => {
    const [ali, mario] = ["76561198000000001", "76561198000000002"];
    const budgets = { [ali]: 10000, [mario]: 1000 }; // Mario's cap: $5
    const alisCopy = [makeItem(1, 600, ali, "Ali")];

    // Ali already has his copy, so it costs him nothing more.
    assert.equal(canAddGameUnderBudget(alisCopy, budgets, ali, makeGame(1, 600)).allowed, true);
    // Mario's own copy has to fit his own cap.
    const mine = canAddGameUnderBudget(alisCopy, budgets, mario, makeGame(1, 600));
    assert.equal(mine.allowed, false);
    assert.equal(canAddGameUnderBudget(alisCopy, budgets, mario, makeGame(1, 500)).allowed, true);
  });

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

  it("saves PATCH budgets to the cent", () => {
    assert.deepEqual(parseBudgetPatch({ budgetCents: 173 }), { budgetCents: 173 });
    assert.deepEqual(
      parseBudgetPatch({ steamId64: "76561198000000001", budgetCents: 249 }),
      { steamId64: "76561198000000001", budgetCents: 249 }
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

  it("a pick the owner adds for Adam counts against Adam only", () => {
    // Mario (the family owner) is at the screen and adds a $10 game for Adam, who isn't
    // signed in.
    const actor = resolveCartPickActor({
      requesterSteamId64: MARIO,
      requesterName: "Mario",
      requesterIsOwner: true,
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
        requesterIsOwner: false,
        members: PICK_MEMBERS,
      }),
      { ok: true, steamId64: MARIO, name: "Mario", pickedForOther: false }
    );
    assert.deepEqual(
      resolveCartPickActor({
        requesterSteamId64: MARIO,
        requesterName: "Mario",
        requesterIsOwner: false,
        pickedForSteamId64: MARIO,
        members: [],
      }),
      { ok: true, steamId64: MARIO, name: "Mario", pickedForOther: false }
    );
  });

  it("rejects the owner adding for someone who is not a member of the family", () => {
    const res = resolveCartPickActor({
      requesterSteamId64: MARIO,
      requesterName: "Mario",
      requesterIsOwner: true,
      pickedForSteamId64: OUTSIDER,
      members: PICK_MEMBERS,
    });
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.status, 400);
      assert.equal(res.rejected, "not-a-member");
      assert.match(res.error, /not a member/);
    }
  });

  it("refuses a non-owner naming another member, with 400 (never a local-fallback status)", () => {
    const res = resolveCartPickActor({
      requesterSteamId64: ADAM,
      requesterName: "Adam",
      requesterIsOwner: false,
      pickedForSteamId64: MARIO,
      members: PICK_MEMBERS,
    });
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.status, 400);
      assert.equal(res.rejected, "owner-only");
      assert.match(res.error, /Only the family owner/);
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

describe("budget amounts", () => {
  it("keeps typed decimals exactly and clamps to the allowed range", () => {
    assert.equal(clampBudgetCents(173), 173); // 1.73
    assert.equal(clampBudgetCents(2300), 2300);
    assert.equal(clampBudgetCents(0), 0);
    assert.equal(clampBudgetCents(-700), 0);
    assert.equal(clampBudgetCents(Number.NaN), 0);
    assert.equal(clampBudgetCents(MAX_MEMBER_BUDGET_CENTS + 4000), MAX_MEMBER_BUDGET_CENTS);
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

// Picks follow the login: the requester is whoever the session cookie says (web Steam or
// Discord login, or the Discord Activity participant), never a member chosen on screen.
describe("decideCartAdd: picks follow the login", () => {
  const budgets = { [MARIO]: 10000, [ADAM]: 2500 };
  const mario_ = { steamId64: MARIO, name: "Mario", isOwner: true };
  const adam_ = { steamId64: ADAM, name: "Adam", isOwner: false };

  it("a signed-in member's add is charged to them", () => {
    const decision = decideCartAdd({
      requester: adam_,
      members: PICK_MEMBERS,
      items: [],
      budgets,
      game: makeGame(1, 1000),
    });
    assert.deepEqual(decision, {
      ok: true,
      steamId64: ADAM,
      name: "Adam",
      pickedForOther: false,
    });
  });

  it("checks the signed-in member's own cap: Adam is held to $12.50, Mario to $50", () => {
    const adamOver = decideCartAdd({
      requester: adam_,
      members: PICK_MEMBERS,
      items: [],
      budgets,
      game: makeGame(1, 1251),
    });
    assert.equal(adamOver.ok, false);
    if (!adamOver.ok) {
      assert.equal(adamOver.status, 409);
      assert.equal(adamOver.rejected, "over-budget-cap");
      assert.match(adamOver.error, /your 50% wheel cap \(12\.50 max on 25\.00/);
    }
    // The same game is fine for Mario, and his $50 is untouched by Adam's $25.
    const marioOk = decideCartAdd({
      requester: mario_,
      members: PICK_MEMBERS,
      items: [],
      budgets,
      game: makeGame(1, 5000),
    });
    assert.equal(marioOk.ok, true);
  });

  it("a non-owner sending pickedForSteamId64 is rejected and nothing is charged", () => {
    const decision = decideCartAdd({
      requester: adam_,
      pickedForSteamId64: MARIO,
      members: PICK_MEMBERS,
      items: [],
      budgets,
      game: makeGame(1, 100),
    });
    assert.equal(decision.ok, false);
    if (!decision.ok) {
      assert.equal(decision.status, 400);
      assert.equal(decision.rejected, "owner-only");
    }
  });

  it("the owner can add for a member, charged to that member's cap", () => {
    const decision = decideCartAdd({
      requester: mario_,
      pickedForSteamId64: ADAM,
      members: PICK_MEMBERS,
      items: [],
      budgets,
      game: makeGame(1, 1000),
    });
    assert.deepEqual(decision, {
      ok: true,
      steamId64: ADAM,
      name: "Adam",
      pickedForOther: true,
    });
    // ...and Adam's cap, not Mario's, limits it.
    const tooMuch = decideCartAdd({
      requester: mario_,
      pickedForSteamId64: ADAM,
      members: PICK_MEMBERS,
      items: [makeItem(1, 1000, ADAM, "Adam")],
      budgets,
      game: makeGame(2, 500),
    });
    assert.equal(tooMuch.ok, false);
    if (!tooMuch.ok) assert.match(tooMuch.error, /Adam's 50% wheel cap/);
  });

  it("a signed-in account that is not on the roster is told how to link, not silently refused", () => {
    const decision = decideCartAdd({
      requester: { steamId64: OUTSIDER, name: "Stranger", isOwner: false },
      members: PICK_MEMBERS,
      items: [],
      budgets,
      game: makeGame(1, 100),
    });
    assert.equal(decision.ok, false);
    if (!decision.ok) {
      assert.equal(decision.rejected, "no-budget");
      assert.equal(decision.error, NOT_ON_ROSTER_MESSAGE);
      assert.match(decision.error, /link that Steam account/);
    }
  });

  it("free games and carts without budgets never need a budget", () => {
    assert.equal(
      decideCartAdd({
        requester: { steamId64: OUTSIDER, name: "Stranger", isOwner: false },
        members: PICK_MEMBERS,
        items: [],
        budgets: {},
        game: makeGame(1, 999),
      }).ok,
      true
    );
  });
});

describe("Discord Activity: a participant's add is charged to the participant", () => {
  // Stand-in for steamfam.discord_links: Discord user -> linked SteamID64.
  const LAUNCHER_DISCORD = "100000000000000001"; // Mario launched the Activity
  const PARTICIPANT_DISCORD = "100000000000000002"; // Adam joined it
  const verified_at = "2026-12-31T00:00:00Z";
  const discordLinks: Record<string, { steam_id64: string; verified_at: string }> = {
    [LAUNCHER_DISCORD]: { steam_id64: MARIO, verified_at },
    [PARTICIPANT_DISCORD]: { steam_id64: ` ${ADAM} `, verified_at },
  };
  // The Activity auth route signs each participant's own session from their own link row;
  // the cart route then uses only that session as the requester.
  function sessionForDiscordUser(discordUserId: string) {
    const steamId64 = steamIdFromDiscordLinkRow(discordLinks[discordUserId] ?? null);
    return steamId64 ? { steamId64, personaName: steamId64 === ADAM ? "Adam" : "Mario" } : null;
  }

  it("resolves the participant's own SteamID64 from their Discord link", () => {
    assert.equal(steamIdFromDiscordLinkRow(discordLinks[PARTICIPANT_DISCORD]), ADAM);
    assert.equal(steamIdFromDiscordLinkRow(null), null);
    assert.equal(steamIdFromDiscordLinkRow({ steam_id64: "", verified_at }), null);
    assert.equal(steamIdFromDiscordLinkRow({ steam_id64: "not-a-sid", verified_at }), null);
  });

  it("ignores a link that was never confirmed through Steam", () => {
    assert.equal(steamIdFromDiscordLinkRow({ steam_id64: ADAM, verified_at: null }), null);
    // Before migration 025 the column isn't there at all.
    assert.equal(steamIdFromDiscordLinkRow({ steam_id64: ADAM }), null);
  });

  it("charges Adam's cap when Adam adds from inside Mario's Activity", () => {
    const session = sessionForDiscordUser(PARTICIPANT_DISCORD);
    assert.ok(session);
    const decision = decideCartAdd({
      requester: { steamId64: session.steamId64, name: session.personaName, isOwner: false },
      members: PICK_MEMBERS,
      items: [],
      budgets: { [MARIO]: 10000, [ADAM]: 2500 },
      game: makeGame(3, 1000),
    });
    assert.ok(decision.ok);
    assert.equal(decision.steamId64, ADAM);
    assert.notEqual(decision.steamId64, MARIO);

    const summary = summarizeCartBudgets(
      [makeItem(3, 1000, decision.steamId64, decision.name)],
      FAMILY,
      { [MARIO]: 10000, [ADAM]: 2500 }
    );
    assert.equal(adam(summary).remainingCents, 250);
    assert.equal(mario(summary).remainingCents, 5000);
  });

  it("an unlinked participant gets no session, so nothing can be charged to anyone", () => {
    assert.equal(sessionForDiscordUser("100000000000000003"), null);
  });
});
