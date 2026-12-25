import { describe, it } from "node:test";
import assert from "node:assert/strict";

const {
  CART_MAX_ITEMS,
  canEditFamilyCart,
  canRemoveCartItem,
  normalizeGame,
  isAddedBy,
  parseCartCopies,
  parseCartItems,
  parseCartMutation,
  removeCartCopies,
  toggleCartItem,
} = (await import(`./family-cart${".ts"}`)) as typeof import("./family-cart");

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

const ALI = "76561198000000001";
const MARIO = "76561198000000002";

function copy(appid: number, addedBySteamId64: string) {
  return {
    game: game(appid),
    addedBySteamId64,
    addedByName: addedBySteamId64 === ALI ? "Ali" : "Mario",
    addedAt: "2026-12-18T10:00:00.000Z",
  };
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

describe("canRemoveCartItem", () => {
  const ali = "76561198000000001";
  const mario = "76561198000000002";

  it("lets members remove only the games they added", () => {
    const member = { steamId64: ali, isOwner: false };
    assert.equal(canRemoveCartItem({ addedBySteamId64: ali }, member), true);
    assert.equal(canRemoveCartItem({ addedBySteamId64: mario }, member), false);
  });

  it("lets the owner remove anyone's game", () => {
    const owner = { steamId64: mario, isOwner: true };
    assert.equal(canRemoveCartItem({ addedBySteamId64: ali }, owner), true);
    assert.equal(canRemoveCartItem({}, owner), true);
  });

  it("never matches a missing account to a missing account", () => {
    assert.equal(canRemoveCartItem({}, { isOwner: false }), false);
    assert.equal(canRemoveCartItem({}, { steamId64: ali, isOwner: false }), false);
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

  it("keeps one copy of a game per adder", () => {
    assert.equal(parseCartItems([entry(5), entry(5)]).length, 1);
    const both = [copy(5, ALI), copy(5, MARIO)];
    assert.deepEqual(parseCartItems([...both, copy(5, ALI)]), both);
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

  it("adds a second copy when only someone else has the game", () => {
    const at = "2026-12-18T10:00:00.000Z";
    const out = toggleCartItem([copy(7, ALI)], game(7), "Mario", at, MARIO);
    assert.equal(out.added, true);
    assert.deepEqual(out.items, [copy(7, ALI), copy(7, MARIO)]);
  });

  it("takes out only this person's copy", () => {
    const both = [copy(7, ALI), copy(7, MARIO)];
    const out = toggleCartItem(both, game(7), "Mario", undefined, MARIO);
    assert.equal(out.added, false);
    assert.deepEqual(out.items, [copy(7, ALI)]);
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

const REAL_IMAGE =
  "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/10/header.jpg";

function realGame(appid: number): Game {
  return {
    ...game(appid),
    headerImage: REAL_IMAGE,
    storeUrl: `https://store.steampowered.com/app/${appid}/`,
  };
}

describe("normalizeGame", () => {
  it("keeps a real Steam store game unchanged", () => {
    assert.deepEqual(normalizeGame(realGame(10)), realGame(10));
  });

  it("allows a game with no header image", () => {
    assert.equal(normalizeGame({ ...realGame(10), headerImage: "" })?.headerImage, "");
  });

  it("drops fields that are not plain Steam data", () => {
    const extra = { ...realGame(10), evil: "x" };
    assert.equal("evil" in (normalizeGame(extra) as object), false);
  });

  it("rejects a price label that is not text", () => {
    assert.equal(normalizeGame({ ...realGame(10), finalFormatted: {} }), null);
  });

  it("rejects a price that is not a whole non-negative number", () => {
    assert.equal(normalizeGame({ ...realGame(10), finalPriceCents: NaN }), null);
    assert.equal(normalizeGame({ ...realGame(10), finalPriceCents: -5 }), null);
    assert.equal(normalizeGame({ ...realGame(10), finalPriceCents: 9.5 }), null);
  });

  it("rejects an appid that is not a positive whole number", () => {
    assert.equal(normalizeGame({ ...realGame(10), appid: 1.5 }), null);
    assert.equal(normalizeGame({ ...realGame(10), appid: 0 }), null);
  });

  it("rejects pictures and links that point outside Steam", () => {
    assert.equal(
      normalizeGame({ ...realGame(10), headerImage: "https://evil.example/pixel.png" }),
      null
    );
    assert.equal(
      normalizeGame({ ...realGame(10), storeUrl: "https://evil.example/app/10" }),
      null
    );
    assert.equal(normalizeGame({ ...realGame(10), headerImage: "javascript:alert(1)" }), null);
  });

  it("rejects an absurdly long name", () => {
    assert.equal(normalizeGame({ ...realGame(10), name: "x".repeat(500) }), null);
  });

  it("rejects anything that is not an object", () => {
    assert.equal(normalizeGame(null), null);
    assert.equal(normalizeGame("game"), null);
  });
});

describe("parseCartItems with bad field types", () => {
  it("drops an entry whose price label is an object so it cannot crash the page", () => {
    const bad = { ...entry(1), game: { ...game(1), finalFormatted: {} } };
    assert.deepEqual(parseCartItems([bad, entry(2)]), [entry(2)]);
  });
});

describe("parseCartMutation", () => {
  it("reads an explicit add", () => {
    assert.deepEqual(parseCartMutation({ game: realGame(10), inCart: true }), {
      game: realGame(10),
      inCart: true,
    });
  });

  it("reads an explicit remove", () => {
    assert.equal(parseCartMutation({ game: realGame(10), inCart: false })?.inCart, false);
  });

  it("rejects a request that does not say add or remove", () => {
    assert.equal(parseCartMutation({ game: realGame(10) }), null);
  });

  it("rejects a bad game or a non-object body", () => {
    assert.equal(parseCartMutation({ game: { appid: 1 }, inCart: true }), null);
    assert.equal(parseCartMutation(null), null);
  });
});

describe("isAddedBy", () => {
  it("matches by account, never by a shared name", () => {
    assert.equal(isAddedBy(copy(1, ALI), ALI, "Ali"), true);
    assert.equal(isAddedBy(copy(1, ALI), MARIO, "Ali"), false);
    assert.equal(isAddedBy(copy(1, ALI), undefined, "Ali"), false);
  });

  it("matches an item without an account by name", () => {
    assert.equal(isAddedBy(entry(1), MARIO, " mario "), true);
    assert.equal(isAddedBy(entry(1), ALI, "Ali"), false);
    assert.equal(isAddedBy(entry(1)), true);
  });
});

describe("parseCartCopies", () => {
  it("reads copies and the older plain list of ids", () => {
    const copies = [{ appid: 1, addedBySteamId64: ALI }, { appid: 2 }];
    assert.deepEqual(parseCartCopies({ copies }), copies);
    assert.deepEqual(parseCartCopies({ appids: [1, 2] }), [{ appid: 1 }, { appid: 2 }]);
  });

  it("rejects anything malformed instead of widening the removal", () => {
    for (const bad of [
      null,
      {},
      { appids: ["1"] },
      { copies: "all" },
      { copies: [1] },
      { copies: [{ appid: 0 }] },
      { copies: [{ appid: 1, addedBySteamId64: "ali" }] },
      { copies: [{ appid: 1, addedBySteamId64: null }] },
      { appids: Array.from({ length: CART_MAX_ITEMS + 1 }, (_, i) => i + 1) },
    ]) {
      assert.equal(parseCartCopies(bad), null);
    }
  });
});

describe("removeCartCopies", () => {
  it("removes only the listed games and keeps ones added meanwhile", () => {
    const out = removeCartCopies([entry(1), entry(2), entry(3)], [{ appid: 1 }, { appid: 3 }]);
    assert.deepEqual(out, [entry(2)]);
  });

  it("ignores appids that are not in the cart", () => {
    assert.deepEqual(removeCartCopies([entry(1)], [{ appid: 99 }]), [entry(1)]);
  });

  it("removes one member's copy, or every copy when no adder is given", () => {
    const both = [copy(1, ALI), copy(1, MARIO)];
    assert.deepEqual(removeCartCopies(both, [{ appid: 1, addedBySteamId64: ALI }]), [
      copy(1, MARIO),
    ]);
    assert.deepEqual(removeCartCopies(both, [{ appid: 1 }]), []);
  });
});
