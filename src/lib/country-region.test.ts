import { describe, it } from "node:test";
import assert from "node:assert/strict";

const { regionForCountry } = (await import(`./country-region${".ts"}`)) as typeof import("./country-region");

describe("prices for a visitor's country", () => {
  it("starts everyone on the prices they really pay", () => {
    const expected = { MA: "ma", LB: "ma", FR: "eu", it: "eu", GB: "gb", BR: "br", JP: "jp", US: "us", SE: "us" };
    for (const [country, region] of Object.entries(expected)) assert.equal(regionForCountry(country), region, country);
  });
  it("says nothing when the country is unknown", () => {
    for (const bad of [null, undefined, "", "XX", "T1", "FRA"]) assert.equal(regionForCountry(bad), null);
  });
});
