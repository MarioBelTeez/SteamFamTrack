import { describe, it } from "node:test";
import assert from "node:assert/strict";

const { wheelSlices, landingRotation, sliceAtRotation, oddsChanges, polar, slicePath, SPIN_EASING } =
  (await import(`./wheel${".ts"}`)) as typeof import("./wheel");

const ODDS = { amo: 0.79, rocker: 0.15, smoky: 0.06 };
const ORDER = ["amo", "rocker", "smoky"];

describe("wheelSlices", () => {
  it("gives each member a slice sized by their odds, covering the full circle", () => {
    const slices = wheelSlices(ODDS, ORDER);
    assert.deepEqual(
      slices.map((s) => s.memberId),
      ORDER
    );
    assert.equal(slices[0].startDeg, 0);
    assert.ok(Math.abs(slices[0].endDeg - 0.79 * 360) < 1e-9);
    assert.ok(Math.abs(slices[2].endDeg - 360) < 1e-9);
    for (let i = 1; i < slices.length; i++) {
      assert.equal(slices[i].startDeg, slices[i - 1].endDeg);
    }
  });

  it("skips members who are not on the wheel and keeps the given order", () => {
    const slices = wheelSlices({ a: 0.5, b: 0.5 }, ["x", "b", "a"]);
    assert.deepEqual(
      slices.map((s) => s.memberId),
      ["b", "a"]
    );
  });

  it("still covers 360 degrees when the odds do not add up to exactly 1", () => {
    const slices = wheelSlices({ a: 2, b: 2 }, ["a", "b"]);
    assert.ok(Math.abs(slices[1].endDeg - 360) < 1e-9);
    assert.ok(Math.abs(slices[0].endDeg - 180) < 1e-9);
  });

  it("returns no slices for an empty wheel", () => {
    assert.deepEqual(wheelSlices({}, ["a"]), []);
  });
});

describe("landingRotation", () => {
  it("stops the pointer inside the winner's slice, wherever in the slice it lands", () => {
    const slices = wheelSlices(ODDS, ORDER);
    for (const winner of ORDER) {
      for (const fraction of [0.1, 0.5, 0.9]) {
        const rotation = landingRotation(slices, winner, { turns: 6, fraction });
        assert.equal(sliceAtRotation(slices, rotation), winner);
      }
    }
  });

  it("spins at least the asked number of full turns", () => {
    const slices = wheelSlices(ODDS, ORDER);
    assert.ok(landingRotation(slices, "smoky", { turns: 6, fraction: 0.5 }) >= 6 * 360);
  });

  it("carries on from where the last spin stopped", () => {
    const slices = wheelSlices(ODDS, ORDER);
    for (const from of [0, 90, 1234.5, 100_000]) {
      for (const winner of ORDER) {
        const rotation = landingRotation(slices, winner, { turns: 2, fraction: 0.5, from });
        assert.ok(rotation >= from + 720 && rotation < from + 1080);
        assert.equal(sliceAtRotation(slices, rotation), winner);
      }
    }
  });

  it("lands on the only person left", () => {
    const slices = wheelSlices({ amo: 1 }, ORDER);
    const rotation = landingRotation(slices, "amo", { turns: 2, fraction: 0.5, from: 77 });
    assert.equal(sliceAtRotation(slices, rotation), "amo");
  });

  it("refuses a winner that is not on the wheel", () => {
    const slices = wheelSlices(ODDS, ORDER);
    assert.throws(() => landingRotation(slices, "nobody", { turns: 6, fraction: 0.5 }));
  });
});

describe("SPIN_EASING", () => {
  it("runs from start to stop without ever turning back", () => {
    const points = SPIN_EASING.replace("linear(", "").replace(")", "").split(",").map(Number);
    assert.equal(points.length, 81);
    assert.equal(points[0], 0);
    assert.equal(points[80], 1);
    for (let i = 1; i < points.length; i++) assert.ok(points[i] >= points[i - 1]);
  });
});

describe("sliceAtRotation", () => {
  it("reads the slice under the top pointer for an unrotated wheel", () => {
    const slices = wheelSlices(ODDS, ORDER);
    assert.equal(sliceAtRotation(slices, 0), "amo");
  });

  it("returns null when there are no slices", () => {
    assert.equal(sliceAtRotation([], 123), null);
  });
});

describe("oddsChanges", () => {
  it("reports each member's change in percentage points since the last wheel", () => {
    assert.deepEqual(oddsChanges({ a: 0.5, b: 0.5 }, { a: 0.8, b: 0.2 }), { a: 30, b: -30 });
  });

  it("reports null for someone who was not on the previous wheel", () => {
    assert.deepEqual(oddsChanges({ a: 1 }, { a: 0.6, b: 0.4 }), { a: -40, b: null });
  });

  it("reports null for everyone on the first wheel", () => {
    assert.deepEqual(oddsChanges(undefined, { a: 1 }), { a: null });
  });
});

describe("polar", () => {
  it("measures degrees clockwise from the top", () => {
    const top = polar(0, 10);
    assert.ok(Math.abs(top.x) < 1e-9 && Math.abs(top.y + 10) < 1e-9);
    const right = polar(90, 10);
    assert.ok(Math.abs(right.x - 10) < 1e-9 && Math.abs(right.y) < 1e-9);
  });
});

describe("slicePath", () => {
  it("uses the small arc for a slice under half the circle", () => {
    assert.match(slicePath(0, 90, 100), /A 100 100 0 0 1/);
  });

  it("uses the large arc for a slice over half the circle", () => {
    assert.match(slicePath(0, 284.4, 100), /A 100 100 0 1 1/);
  });
});
