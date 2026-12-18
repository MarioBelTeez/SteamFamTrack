import { describe, it } from "node:test";
import assert from "node:assert/strict";

const { CART_MAX_ITEMS, canEditFamilyCart, parseCartItems, toggleCartItem } =
  (await import(`./family-cart${".ts"}`)) as typeof import("./family-cart");

type Game = Parameters<typeof toggleCartItem>[1];

function game(appid: number): Game {
  return {
    appid,
    name: `Game ${appid}`,
    headerImage: "",
    storeUrl: `https://store.steampowered.com/app/${appid}`,
    isFree: false,
    familySharingSupported: true,
    discountPercent: 0,
    initialFormatted: "$10.00",
    finalFormatted: "$10.00",
    finalPriceCents: 1000,
  };
}

function entry(appid: number) {
  return { game: game(appid), addedByName: "Mario", addedAt: "2026-12-18T10:00:00.000Z" };
}

describe("canEditFamilyCart", () => {
  it("lets owners and active members edit", () => {
    assert.equal(canEditFamilyCart("owner"), true);
    assert.equal(canEditFamilyCart("active"), true);
  });

  it("keeps waitlisted and signed-out viewers out", () => {
    assert.equal(canEditFamilyCart("waitlist"), false);
    assert.equal(canEditFamilyCart(undefined), false);
  });
});

describe("parseCartItems", () => {
  it("keeps a valid entry", () => {
    assert.deepEqual(parseCartItems([entry(10)]), [entry(10)]);
  });

  it("drops entries without a numeric appid", () => {
    const bad = { ...entry(1), game: { ...game(1), appid: "1" } };
    assert.deepEqual(parseCartItems([bad, entry(2)]), [entry(2)]);
  });

  it("keeps a duplicate appid once", () => {
    assert.equal(parseCartItems([entry(5), entry(5)]).length, 1);
  });

  it("returns an empty list for non-array input", () => {
    assert.deepEqual(parseCartItems({ not: "a list" }), []);
    assert.deepEqual(parseCartItems(null), []);
  });

  it("caps the list at the maximum", () => {
    const many = Array.from({ length: 60 }, (_, i) => entry(i + 1));
    assert.equal(parseCartItems(many).length, CART_MAX_ITEMS);
  });
});

describe("toggleCartItem", () => {
  it("adds a game that is not in the cart", () => {
    const out = toggleCartItem([], game(7), "Amo", "2026-12-18T11:00:00.000Z");
    assert.equal(out.added, true);
    assert.deepEqual(out.items, [
      { game: game(7), addedByName: "Amo", addedAt: "2026-12-18T11:00:00.000Z" },
    ]);
  });

  it("removes a game that is already in the cart", () => {
    const out = toggleCartItem([entry(7), entry(8)], game(7), "Amo");
    assert.equal(out.added, false);
    assert.deepEqual(out.items, [entry(8)]);
  });

  it("rejects a new game when the cart is full", () => {
    const full = Array.from({ length: CART_MAX_ITEMS }, (_, i) => entry(i + 1));
    const out = toggleCartItem(full, game(999), "Amo");
    assert.equal(out.rejected, "full");
    assert.equal(out.items.length, CART_MAX_ITEMS);
    assert.deepEqual(out.items, full);
  });

  it("still lets a full cart remove a game", () => {
    const full = Array.from({ length: CART_MAX_ITEMS }, (_, i) => entry(i + 1));
    const out = toggleCartItem(full, game(1), "Amo");
    assert.equal(out.added, false);
    assert.equal(out.items.length, CART_MAX_ITEMS - 1);
  });
});
