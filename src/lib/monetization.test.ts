import { describe, it } from "node:test";
import assert from "node:assert/strict";
const {
  getAffiliateDeals,
  getTipJarUrl,
  hasAffiliatePartners,
  safeHttpsUrl,
} = (await import(`./monetization${".ts"}`)) as typeof import("./monetization");

describe("safeHttpsUrl", () => {
  it("accepts valid https URLs and rejects http/javascript/empty", () => {
    assert.equal(
      safeHttpsUrl("https://ko-fi.com/belteez"),
      "https://ko-fi.com/belteez"
    );
    assert.equal(safeHttpsUrl("http://ko-fi.com/belteez"), "");
    assert.equal(safeHttpsUrl("javascript:alert(1)"), "");
    assert.equal(safeHttpsUrl("  ", "https://fallback.test"), "https://fallback.test");
  });
});

describe("getTipJarUrl", () => {
  it("returns validated Ko-fi URL when configured", () => {
    assert.equal(getTipJarUrl({}), "");
    assert.equal(
      getTipJarUrl({ NEXT_PUBLIC_KOFI_URL: " https://ko-fi.com/steamft " }),
      "https://ko-fi.com/steamft"
    );
  });
});

describe("getAffiliateDeals", () => {
  it("returns only configured partners with encoded game query", () => {
    assert.deepEqual(getAffiliateDeals("Elden Ring", {}), []);
    assert.equal(hasAffiliatePartners({}), false);

    const deals = getAffiliateDeals("Elden Ring", {
      NEXT_PUBLIC_FANATICAL_REF: "steamft",
      NEXT_PUBLIC_HUMBLE_PARTNER: "belteez",
    });

    assert.equal(deals.length, 2);
    assert.equal(deals[0].id, "fanatical");
    assert.match(deals[0].url, /search=Elden\+Ring/);
    assert.match(deals[0].url, /ref=steamft/);
    assert.equal(deals[1].id, "humble");
    assert.match(deals[1].url, /partner=belteez/);
    assert.equal(
      hasAffiliatePartners({ NEXT_PUBLIC_GMG_REF: "12345" }),
      true
    );
  });

  it("returns empty array when game name is blank", () => {
    assert.deepEqual(
      getAffiliateDeals("   ", { NEXT_PUBLIC_FANATICAL_REF: "steamft" }),
      []
    );
  });
});
