import { describe, it } from "node:test";
import assert from "node:assert/strict";

const { FAMILIES_OPEN_AT, familyPagePath, familyPageState, isFamilyPublic, listableCovers, shownFamilyName } = (await import(
  `./family-page${".ts"}`
)) as typeof import("./family-page");

const before = new Date(Date.parse(FAMILIES_OPEN_AT) - 1);
const after = new Date(FAMILIES_OPEN_AT);
const plain = { owned: true, choice: null, hidden: false } as const;

describe("isFamilyPublic", () => {
  it("stays closed during the notice week and opens on the day", () => {
    assert.equal(isFamilyPublic(plain, before), false);
    assert.equal(isFamilyPublic(plain, after), true);
  });

  it("opens early only when the owner says so", () => {
    assert.equal(isFamilyPublic({ ...plain, choice: "open" }, before), true);
  });

  it("never opens a private, hidden or ownerless family", () => {
    assert.equal(isFamilyPublic({ ...plain, choice: "private" }, after), false);
    assert.equal(isFamilyPublic({ ...plain, hidden: true, choice: "open" }, after), false);
    assert.equal(isFamilyPublic({ ...plain, owned: false, choice: "open" }, after), false);
  });
});

it("shows whose family it is when nobody named it", () => {
  assert.equal(shownFamilyName("My Steam Family", "Alex"), "Alex's family");
  assert.equal(shownFamilyName("My Steam Family"), "My Steam Family");
  assert.equal(shownFamilyName("Teez Familia", "Alex"), "Teez Familia");
});

describe("familyPageState", () => {
  it("tells the family what visitors get", () => {
    assert.equal(familyPageState(plain, before), "soon");
    assert.equal(familyPageState(plain, after), "open");
    assert.equal(familyPageState({ ...plain, choice: "private" }, before), "private");
    assert.equal(familyPageState({ ...plain, owned: false }, before), "private");
  });
});

it("lists only games the store still answers for and that aren't adult only", () => {
  const assets = { asset_url_format: "steam/apps/1/${FILENAME}?t=2", library_capsule: "box.jpg" };
  const covers = listableCovers([
    { appid: 1, assets },
    { appid: 2 },
    { appid: 3, assets, content_descriptorids: [1, 3] },
    { appid: 4, assets, content_descriptorids: [4] },
    { appid: 5, assets, content_descriptorids: [2, 5] },
    { appid: 6, success: 15 },
  ]);
  assert.deepEqual([...covers.keys()], [1, 2, 5]);
  assert.match(covers.get(1) ?? "", /steam\/apps\/1\/box\.jpg\?t=2$/);
  assert.equal(covers.get(2), "");
});

it("keeps odd names in an address safe", () => {
  assert.equal(familyPagePath("a/b?c"), "/leaderboards/families/a%2Fb%3Fc");
});
