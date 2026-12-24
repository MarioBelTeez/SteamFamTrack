import { describe, it } from "node:test";
import assert from "node:assert/strict";
const { decideServerCart, BUDGET_SAVE_DELAY_MS } = (await import(
  `./cart-sync${".ts"}`
)) as typeof import("./cart-sync");

describe("decideServerCart", () => {
  it("applies a reply when nothing changed locally and nothing else is running", () => {
    assert.equal(decideServerCart({ inflight: 0, pendingSaves: 0, versionNow: 7, versionAtStart: 7 }), "apply");
  });

  it("skips a reply from an older click while a newer save is still on its way (no jumping back)", () => {
    // +5 to 30, then +5 to 35: the reply for 30 lands while the 35 request is in flight.
    assert.equal(decideServerCart({ inflight: 1, pendingSaves: 0, versionNow: 9, versionAtStart: 8 }), "skip");
  });

  it("skips while a budget save is waiting for the user to stop clicking", () => {
    assert.equal(decideServerCart({ inflight: 0, pendingSaves: 1, versionNow: 7, versionAtStart: 7 }), "skip");
  });

  it("fetches again when the last reply is stale and nothing else is coming", () => {
    // The newest request finished first; the older one finished last.
    assert.equal(decideServerCart({ inflight: 0, pendingSaves: 0, versionNow: 9, versionAtStart: 8 }), "reconcile");
  });

  it("waits a moment for the next click before saving a budget", () => {
    assert.ok(BUDGET_SAVE_DELAY_MS >= 200 && BUDGET_SAVE_DELAY_MS <= 800);
  });
});
