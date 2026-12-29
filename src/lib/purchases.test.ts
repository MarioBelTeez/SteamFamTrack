import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { LiveSpinState } from "./live-spin";
import type { Purchase } from "./purchases";

const {
  boughtByAnother,
  checkResult,
  countOwed,
  draftsFromSpin,
  groupPurchases,
  needsCheck,
  owedByBuyer,
  parsePriceInput,
  parsePurchasePatch,
  PURCHASE_CHECK_EVERY_MS,
} = (await import(`./purchases${".ts"}`)) as typeof import("./purchases");

const A = "76561198000000001";
const B = "76561198000000002";
const C = "76561198000000003";

const purchase = (over: Partial<Purchase> = {}): Purchase => ({
  id: "p1",
  spinId: "s1",
  appid: 10,
  name: "Hades",
  headerImage: "",
  buyerSteamId64: A,
  buyerName: "Alex",
  priceCents: 1249,
  currency: "USD",
  status: "owed",
  statusLocked: false,
  editedByOwner: false,
  ownedBefore: [],
  check: "pending",
  checkedAt: null,
  boughtAt: null,
  createdAt: "2026-12-30T10:00:00Z",
  ...over,
});

describe("draftsFromSpin", () => {
  it("keeps only the paid games somebody got", () => {
    const spin = {
      members: [
        { memberId: "m1", name: "Alex", baseDelta: 0 },
        { memberId: "m2", name: "Sam", baseDelta: 0 },
      ],
      assignments: [
        { appid: 10, name: "Hades", priceCents: 1249, memberId: "m1", odds: {}, currency: "EUR" },
        { appid: 11, name: "Free", priceCents: 0, memberId: "m1", odds: {} },
        { appid: 12, name: "Nobody", priceCents: 500, memberId: null, odds: {} },
        { appid: 10, name: "Hades", priceCents: 1249, memberId: "m2", odds: {} },
      ],
      headerImages: { "10": "https://shared.fastly.steamstatic.com/10.jpg" },
    } as unknown as LiveSpinState;
    const drafts = draftsFromSpin(spin, new Map([["m1", A]]), "USD");
    assert.deepEqual(
      drafts.map((d) => [d.slot, d.appid, d.buyerSteamId64, d.buyerName, d.currency]),
      [
        [0, 10, A, "Alex", "EUR"],
        [3, 10, null, "Sam", "USD"],
      ]
    );
  });
});

describe("checking Steam", () => {
  const now = Date.parse("2026-12-30T12:00:00Z");

  it("asks only about unbought games the owner hasn't set, and not too often", () => {
    assert.equal(needsCheck(purchase(), now), true);
    assert.equal(needsCheck(purchase({ status: "bought" }), now), false);
    assert.equal(needsCheck(purchase({ statusLocked: true }), now), false);
    assert.equal(needsCheck(purchase({ buyerSteamId64: null }), now), false);
    const at = (ms: number) => new Date(now - ms).toISOString();
    assert.equal(needsCheck(purchase({ checkedAt: at(1000) }), now), false);
    assert.equal(needsCheck(purchase({ checkedAt: at(PURCHASE_CHECK_EVERY_MS) }), now), true);
  });

  it("ticks off games in the library and says when it can't look", () => {
    assert.deepEqual(checkResult(purchase(), new Set([10])), { status: "bought", check: "ok" });
    assert.deepEqual(checkResult(purchase(), new Set([11])), { status: "owed", check: "ok" });
    assert.deepEqual(checkResult(purchase(), null), { status: "owed", check: "private" });
  });
});

describe("owner corrections", () => {
  it("accepts a status, a price and a new buyer", () => {
    assert.deepEqual(parsePurchasePatch({ status: "bought", priceCents: 999, buyerSteamId64: B }), {
      status: "bought",
      priceCents: 999,
      buyerSteamId64: B,
    });
  });

  it("refuses anything else", () => {
    for (const bad of [
      null,
      [],
      {},
      { status: "paid" },
      { priceCents: -1 },
      { priceCents: 1.5 },
      { priceCents: "5" },
      { buyerSteamId64: "me" },
      { status: "bought", priceCents: Number.NaN },
    ]) {
      assert.equal(parsePurchasePatch(bad), null);
    }
  });

  it("reads a typed price", () => {
    assert.equal(parsePriceInput(" 12.49 "), 1249);
    assert.equal(parsePriceInput("12,5"), 1250);
    assert.equal(parsePriceInput("0"), 0);
    assert.equal(parsePriceInput("12.499"), null);
    assert.equal(parsePriceInput("free"), null);
    assert.equal(parsePriceInput(""), null);
  });
});

describe("what people still owe", () => {
  const list = [
    purchase(),
    purchase({ id: "p2", appid: 11, priceCents: 1000 }),
    purchase({ id: "p3", appid: 12, priceCents: 700, currency: "EUR" }),
    purchase({ id: "p4", appid: 13, status: "bought", buyerSteamId64: B, buyerName: "Sam" }),
    purchase({ id: "p5", appid: 14, priceCents: 9000, buyerSteamId64: C, buyerName: "Robin" }),
  ];

  it("adds up per person in one currency", () => {
    assert.deepEqual([...owedByBuyer(list, "USD")], [
      [A, 2249],
      [C, 9000],
    ]);
  });

  it("groups by person, biggest debt first and settled people last", () => {
    const groups = groupPurchases(list);
    assert.deepEqual(
      groups.map((g) => [g.name, g.owed.length, g.bought.length]),
      [
        ["Robin", 1, 0],
        ["Alex", 3, 0],
        ["Sam", 0, 1],
      ]
    );
    assert.deepEqual(groups[1].totals, [
      { currency: "USD", cents: 2249 },
      { currency: "EUR", cents: 700 },
    ]);
  });

  it("counts in the next spin as if already paid", () => {
    const member = { memberId: "m1", name: "Alex", baseDelta: -30, budgetCents: 4000 };
    assert.deepEqual(countOwed(member, 2500, true), { ...member, baseDelta: -5, budgetCents: 1500 });
    assert.deepEqual(countOwed(member, 9000, false), { ...member, baseDelta: -30, budgetCents: 0 });
    assert.equal(countOwed(member, 0, true), member);
  });
});

describe("boughtByAnother", () => {
  const libs = [
    { steamId64: A, name: "Alex", appids: new Set<number>() },
    { steamId64: B, name: "Sam", appids: new Set([10]) },
  ];

  it("names who bought it instead", () => {
    assert.equal(boughtByAnother(purchase(), libs), "Sam");
  });

  it("stays quiet when they already had it, or when nobody knows", () => {
    assert.equal(boughtByAnother(purchase({ ownedBefore: [B] }), libs), null);
    assert.equal(boughtByAnother(purchase({ ownedBefore: null }), libs), null);
    assert.equal(boughtByAnother(purchase({ status: "bought" }), libs), null);
  });
});
