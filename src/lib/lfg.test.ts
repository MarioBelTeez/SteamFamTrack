import { describe, it } from "node:test";
import assert from "node:assert/strict";

const {
  evaluateVisibility,
  normalizeCountry,
  parseOpenSeats,
  parseSoloProfileInput,
  BELTEEZ_GUILD_ID,
  COUNTRY_CODES,
  countryName,
  isCountryCode,
  seatsComplete,
} = (await import(`./lfg${".ts"}`)) as typeof import("./lfg");

describe("countries", () => {
  it("includes common ISO codes and rejects junk", () => {
    assert.ok(COUNTRY_CODES.includes("MA"));
    assert.ok(COUNTRY_CODES.includes("US"));
    assert.ok(COUNTRY_CODES.length >= 240);
    assert.equal(isCountryCode("FR"), true);
    assert.equal(isCountryCode("XX"), false);
    assert.equal(isCountryCode("fr"), false);
  });

  it("names countries in English", () => {
    assert.equal(countryName("MA"), "Morocco");
  });
});

describe("evaluateVisibility", () => {
  it("is all public when profile, games and a non-empty wishlist are readable", () => {
    assert.deepEqual(
      evaluateVisibility({
        communityVisibilityState: 3,
        ownedAppids: [10],
        wishlistAppids: [20],
      }),
      { profile: true, gameDetails: true, wishlist: true, allPublic: true }
    );
  });

  it("fails the profile when visibility state is not 3", () => {
    const v = evaluateVisibility({
      communityVisibilityState: 1,
      ownedAppids: [10],
      wishlistAppids: [20],
    });
    assert.equal(v.profile, false);
    assert.equal(v.allPublic, false);
  });

  it("fails game details when owned games are unreadable", () => {
    const v = evaluateVisibility({
      communityVisibilityState: 3,
      ownedAppids: null,
      wishlistAppids: [20],
    });
    assert.equal(v.gameDetails, false);
    assert.equal(v.allPublic, false);
  });

  it("treats an empty wishlist as not readable", () => {
    const v = evaluateVisibility({
      communityVisibilityState: 3,
      ownedAppids: [10],
      wishlistAppids: [],
    });
    assert.equal(v.wishlist, false);
    assert.equal(v.allPublic, false);
  });

  it("fails the wishlist when it is unreadable", () => {
    const v = evaluateVisibility({
      communityVisibilityState: 3,
      ownedAppids: [10],
      wishlistAppids: null,
    });
    assert.equal(v.wishlist, false);
  });

  it("fails the profile when the state is unknown", () => {
    const v = evaluateVisibility({
      communityVisibilityState: null,
      ownedAppids: [10],
      wishlistAppids: [20],
    });
    assert.equal(v.profile, false);
  });
});

describe("normalizeCountry", () => {
  it("trims and uppercases valid codes", () => {
    assert.equal(normalizeCountry(" ma "), "MA");
  });
  it("rejects unknown codes, 3-letter codes and non-strings", () => {
    assert.equal(normalizeCountry("XX"), null);
    assert.equal(normalizeCountry("usa"), null);
    assert.equal(normalizeCountry(42), null);
  });
});

describe("parseOpenSeats", () => {
  const opts = { activeMembers: 4, today: "2026-12-09" };

  it("accepts free and future seats within the 6-member cap", () => {
    assert.deepEqual(
      parseOpenSeats([{ unlocksOn: null }, { unlocksOn: "2027-01-15" }], opts),
      { seats: [{ unlocksOn: null }, { unlocksOn: "2027-01-15" }] }
    );
  });

  it("rejects more seats than the cap leaves", () => {
    const r = parseOpenSeats(
      [{ unlocksOn: null }, { unlocksOn: null }, { unlocksOn: null }],
      opts
    );
    assert.ok("error" in r);
  });

  it("rejects an empty list", () => {
    assert.ok("error" in parseOpenSeats([], opts));
  });

  it("normalises past unlock dates to free now", () => {
    assert.deepEqual(parseOpenSeats([{ unlocksOn: "2026-11-01" }], opts), {
      seats: [{ unlocksOn: null }],
    });
  });

  it("treats today's unlock date as free now", () => {
    assert.deepEqual(parseOpenSeats([{ unlocksOn: "2026-12-09" }], opts), {
      seats: [{ unlocksOn: null }],
    });
  });

  it("rejects invalid dates", () => {
    assert.ok("error" in parseOpenSeats([{ unlocksOn: "2026-13-40" }], opts));
    assert.ok("error" in parseOpenSeats([{ unlocksOn: "2027-02-30" }], opts));
    assert.ok("error" in parseOpenSeats([{ unlocksOn: "soon" }], opts));
  });

  it("rejects unlock dates more than a year and a day ahead", () => {
    assert.ok("error" in parseOpenSeats([{ unlocksOn: "2028-12-10" }], opts));
    assert.deepEqual(parseOpenSeats([{ unlocksOn: "2027-12-10" }], opts), {
      seats: [{ unlocksOn: "2027-12-10" }],
    });
  });

  it("rejects any seat when the family is full", () => {
    assert.ok(
      "error" in
        parseOpenSeats([{ unlocksOn: null }], { activeMembers: 6, today: "2026-12-09" })
    );
  });

  it("rejects non-array input and malformed entries", () => {
    assert.ok("error" in parseOpenSeats("2", opts));
    assert.ok("error" in parseOpenSeats([null], opts));
    assert.ok("error" in parseOpenSeats([{}], opts));
  });
});

describe("parseSoloProfileInput", () => {
  it("normalises a valid body", () => {
    assert.deepEqual(parseSoloProfileInput({ country: "fr", seeking: "either" }), {
      country: "FR",
      seeking: "either",
    });
  });
  it("rejects a bad seeking value", () => {
    assert.ok("error" in parseSoloProfileInput({ country: "FR", seeking: "any" }));
  });
  it("rejects a missing country", () => {
    assert.ok("error" in parseSoloProfileInput({ seeking: "either" }));
  });
  it("rejects non-objects", () => {
    assert.ok("error" in parseSoloProfileInput(null));
    assert.ok("error" in parseSoloProfileInput([]));
  });
});

describe("BELTEEZ_GUILD_ID", () => {
  it("is the BelTeez Studio guild", () => {
    assert.equal(BELTEEZ_GUILD_ID, "1330555292806811648");
  });
});

describe("seatsComplete", () => {
  it("is true when every seat is free now or has a date", () => {
    assert.equal(seatsComplete([{ unlocksOn: null }, { unlocksOn: "2027-01-01" }]), true);
  });
  it("is false when a seat has an empty date or there are no seats", () => {
    assert.equal(seatsComplete([{ unlocksOn: "" }]), false);
    assert.equal(seatsComplete([]), false);
  });
});
