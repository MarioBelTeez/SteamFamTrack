import { describe, it } from "node:test";
import assert from "node:assert/strict";

const { authErrorMessage, shouldShowStartScreen } = (await import(
  `./start-screen${".ts"}`
)) as typeof import("./start-screen");

const BASE = {
  hasActiveRoster: false,
  hasInitialFamily: false,
  isDiscordActivity: false,
  startChoice: null,
  hasSavedFamilies: false,
} as const;

describe("shouldShowStartScreen", () => {
  it("shows for a visitor with nothing loaded", () => {
    assert.equal(shouldShowStartScreen(BASE), true);
  });
  it("hides when a roster is loaded", () => {
    assert.equal(shouldShowStartScreen({ ...BASE, hasActiveRoster: true }), false);
  });
  it("hides on a shared family page", () => {
    assert.equal(shouldShowStartScreen({ ...BASE, hasInitialFamily: true }), false);
  });
  it("hides inside the Discord Activity", () => {
    assert.equal(shouldShowStartScreen({ ...BASE, isDiscordActivity: true }), false);
  });
  it("hides once the visitor chose to track", () => {
    assert.equal(shouldShowStartScreen({ ...BASE, startChoice: "track" }), false);
  });
  it("hides for returning users with saved or waitlisted families", () => {
    assert.equal(shouldShowStartScreen({ ...BASE, hasSavedFamilies: true }), false);
  });
});

describe("authErrorMessage", () => {
  it("explains a cancelled Discord consent", () => {
    assert.match(authErrorMessage("discord_cancelled") ?? "", /cancel/i);
  });
  it("covers Steam and Discord failures", () => {
    assert.ok(authErrorMessage("steam_failed"));
    assert.ok(authErrorMessage("discord_failed"));
    assert.ok(authErrorMessage("discord_state_invalid"));
    assert.ok(authErrorMessage("discord_link_failed"));
    assert.ok(authErrorMessage("discord_rate_limited"));
    assert.ok(authErrorMessage("db_unavailable"));
  });
  it("returns null for no code and a generic message for unknown codes", () => {
    assert.equal(authErrorMessage(null), null);
    assert.ok(authErrorMessage("something_new"));
  });
  it("never uses em-dashes", () => {
    for (const c of ["discord_cancelled", "steam_failed", "x"]) {
      assert.ok(!(authErrorMessage(c) ?? "").includes("—"));
    }
  });
});
