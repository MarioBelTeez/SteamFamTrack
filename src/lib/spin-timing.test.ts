import { describe, it } from "node:test";
import assert from "node:assert/strict";

const { gameTiming, spinPosition } = (await import(
  `./spin-timing${".ts"}`
)) as typeof import("./spin-timing");

function total(count: number): number {
  return Array.from({ length: count }, (_, i) => gameTiming(i, count)).reduce(
    (sum, t) => sum + t.spinMs + t.holdMs,
    0
  );
}

const all = (n: number) => Array.from({ length: n }, () => true);

describe("gameTiming", () => {
  it("spins the three most expensive games long and the rest short", () => {
    assert.deepEqual(gameTiming(0, 12), { spinMs: 5800, holdMs: 1500 });
    assert.deepEqual(gameTiming(2, 12), { spinMs: 5800, holdMs: 1500 });
    assert.deepEqual(gameTiming(3, 12), { spinMs: 2100, holdMs: 850 });
  });

  it("keeps normal carts around a minute, and huge ones watchable", () => {
    assert.ok(total(12) <= 60_000);
    assert.ok(total(20) <= 65_000);
    assert.equal(gameTiming(10, 50).spinMs, 900);
  });
});

describe("spinPosition", () => {
  it("waits before the start, then spins, then shows the winner", () => {
    assert.deepEqual(spinPosition(-400, all(3)), { stage: 0, phase: "ready", phaseElapsedMs: 0 });
    assert.deepEqual(spinPosition(0, all(3)), { stage: 0, phase: "spin", phaseElapsedMs: 0 });
    assert.deepEqual(spinPosition(6000, all(3)), { stage: 0, phase: "hold", phaseElapsedMs: 200 });
    assert.deepEqual(spinPosition(7300, all(3)), { stage: 1, phase: "spin", phaseElapsedMs: 0 });
  });

  it("gives skipped games no time, so people joining late land on the right one", () => {
    const played = [false, true, false, true];
    assert.equal(spinPosition(-1, played).stage, 1);
    assert.equal(spinPosition(0, played).stage, 1);
    assert.equal(spinPosition(7300, played).stage, 3);
    assert.equal(spinPosition(14600, played).phase, "done");
  });

  it("ends on the results", () => {
    assert.deepEqual(spinPosition(10_000_000, all(3)), { stage: 3, phase: "done", phaseElapsedMs: 0 });
    assert.equal(spinPosition(0, [false, false]).phase, "done");
    assert.equal(spinPosition(0, []).phase, "done");
  });
});
