import { describe, it } from "node:test";
import assert from "node:assert/strict";

const { SOLO_PROFILE_COLUMNS, FAMILY_PROFILE_COLUMNS } = (await import(
  `./lfg-store${".ts"}`
)) as typeof import("./lfg-store");

describe("LFG profile column lists", () => {
  it("keeps the replace-member column out of solo reads, so solo LFG works before migration 011 is applied", () => {
    assert.ok(!SOLO_PROFILE_COLUMNS.includes("replace_member_steam_id64"));
    assert.ok(SOLO_PROFILE_COLUMNS.includes("welcome_dm_at"));
  });

  it("selects the replace-member column only for family listings", () => {
    assert.ok(FAMILY_PROFILE_COLUMNS.includes("replace_member_steam_id64"));
    assert.ok(FAMILY_PROFILE_COLUMNS.startsWith(SOLO_PROFILE_COLUMNS));
  });
});
