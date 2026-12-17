import { describe, it } from "node:test";
import assert from "node:assert/strict";

const { getActiveSteamSale } = (await import(
  `./steam-sales${".ts"}`
)) as typeof import("./steam-sales");

describe("getActiveSteamSale", () => {
  it("is null before the Winter Sale starts (10:00 PT = 18:00 UTC)", () => {
    assert.equal(getActiveSteamSale(new Date("2026-12-17T17:59:00Z")), null);
  });

  it("returns the Winter Sale while it runs, with whole days left", () => {
    const sale = getActiveSteamSale(new Date("2026-12-17T18:00:00Z"));
    assert.ok(sale);
    assert.equal(sale.name, "Steam Winter Sale");
    assert.equal(sale.daysLeft, 18);
    assert.equal(sale.endsAt.toISOString(), "2027-01-04T18:00:00.000Z");
  });

  it("counts the last partial day as 1 day left", () => {
    const sale = getActiveSteamSale(new Date("2027-01-04T09:00:00Z"));
    assert.equal(sale?.daysLeft, 1);
  });

  it("is null once the sale has ended", () => {
    assert.equal(getActiveSteamSale(new Date("2027-01-04T18:00:00Z")), null);
  });
});
