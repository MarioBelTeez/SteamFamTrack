import { describe, it } from "node:test";
import assert from "node:assert/strict";

const { gameTiming, isSpinOnAir, msUntilNextPhase, spinPosition } = (await import(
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

  it("says how long until the next change", () => {
    const played = [false, true, true];
    assert.equal(msUntilNextPhase(-400, played), 400);
    assert.equal(msUntilNextPhase(800, played), 5000);
    assert.equal(msUntilNextPhase(6000, played), 1300);
    assert.equal(msUntilNextPhase(99_999, played), 0);
  });

  it("ends on the results", () => {
    assert.deepEqual(spinPosition(10_000_000, all(3)), { stage: 3, phase: "done", phaseElapsedMs: 0 });
    assert.equal(spinPosition(0, [false, false]).phase, "done");
    assert.equal(spinPosition(0, []).phase, "done");
  });
});

describe("isSpinOnAir", () => {
  const start = 1_000_000;
  // Lead 2.5 s + one long game 7.3 s + 30 s to look at the results.
  it("opens a live spin by itself while it runs and shortly after", () => {
    assert.equal(isSpinOnAir(start, [true], start), true);
    assert.equal(isSpinOnAir(start, [true], start + 39_000), true);
  });
  it("leaves an old spin closed", () => {
    assert.equal(isSpinOnAir(start, [true], start + 40_000), false);
    assert.equal(isSpinOnAir(NaN, [true], start), false);
  });
});

describe("a live spin where nobody can buy anything", () => {
  it("still opens for the family, on the receipt", () => {
    assert.equal(isSpinOnAir(1_000_000, [false, false], 1_005_000), true);
    assert.equal(isSpinOnAir(1_000_000, [false, false], 1_040_000), false);
  });
});
