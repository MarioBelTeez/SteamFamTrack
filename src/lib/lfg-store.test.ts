import { describe, it } from "node:test";
import assert from "node:assert/strict";

const { SOLO_PROFILE_COLUMNS, FAMILY_PROFILE_COLUMNS, replaceIdsOf } = (await import(
  `./lfg-store${".ts"}`
)) as typeof import("./lfg-store");

describe("LFG profile column lists", () => {
  it("keeps the replace-member columns out of solo reads, so solo LFG works before migration 011 is applied", () => {
    assert.ok(!SOLO_PROFILE_COLUMNS.includes("replace_member_steam_id64"));
    assert.ok(!SOLO_PROFILE_COLUMNS.includes("replace_member_steam_ids"));
    assert.ok(SOLO_PROFILE_COLUMNS.includes("welcome_dm_at"));
  });

  it("selects the replace-member column only for family listings", () => {
    assert.ok(FAMILY_PROFILE_COLUMNS.includes("replace_member_steam_id64"));
    assert.ok(FAMILY_PROFILE_COLUMNS.startsWith(SOLO_PROFILE_COLUMNS));
  });
});

describe("replaceIdsOf", () => {
  it("reads the array column, deduplicated", () => {
    assert.deepEqual(replaceIdsOf({ replace_member_steam_ids: ["3", "4", "3"], replace_member_steam_id64: "3" }), ["3", "4"]);
  });

  it("falls back to the single column for older rows", () => {
    assert.deepEqual(replaceIdsOf({ replace_member_steam_ids: null, replace_member_steam_id64: "3" }), ["3"]);
    assert.deepEqual(replaceIdsOf({ replace_member_steam_id64: "3" }), ["3"]);
    assert.deepEqual(replaceIdsOf({ replace_member_steam_ids: [], replace_member_steam_id64: "3" }), ["3"]);
  });

  it("is empty for a plain open-seats listing", () => {
    assert.deepEqual(replaceIdsOf({ replace_member_steam_ids: null, replace_member_steam_id64: null }), []);
  });
});
