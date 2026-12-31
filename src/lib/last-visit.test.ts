import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { LastVisit } from "./last-visit";

const { forgetLastVisit, readLastVisit, sameNumbers, saveLastVisit } = (await import(
  `./last-visit${".ts"}`
)) as typeof import("./last-visit");

const store = () => {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
};
const visit = {
  family: { slug: "a", region: "us", members: [{ id: "1" }], waitlist: [] },
  analysis: { region: "us" },
  activeLibraries: [],
  waitlistLibraries: [],
} as unknown as LastVisit;

describe("last visit", () => {
  it("comes back as it was saved, until it is forgotten", () => {
    const s = store();
    saveLastVisit(s, "b1", visit);
    assert.deepEqual(readLastVisit(s, "b1"), visit);
    forgetLastVisit(s);
    assert.equal(readLastVisit(s, "b1"), null);
  });
  it("is ignored after a release and after two weeks", () => {
    const s = store();
    saveLastVisit(s, "b1", visit, 0);
    assert.equal(readLastVisit(s, "b2", 1), null);
    assert.equal(readLastVisit(s, "b1", 15 * 86_400_000), null);
  });
  it("survives broken, missing and blocked storage", () => {
    const s = store();
    s.map.set("sft_last_visit", "{oops");
    assert.equal(readLastVisit(s, "b1"), null);
    const blocked = {
      getItem: () => { throw new Error("blocked"); },
      setItem: () => { throw new Error("full"); },
      removeItem: () => { throw new Error("blocked"); },
    };
    assert.equal(readLastVisit(blocked, "b1"), null);
    assert.doesNotThrow(() => saveLastVisit(blocked, "b1", visit));
    assert.doesNotThrow(() => forgetLastVisit(blocked));
  });
  it("drops a family that is too big instead of keeping an old one", () => {
    const s = store();
    saveLastVisit(s, "b1", visit);
    const big = { ...visit, analysis: { x: "y".repeat(2_000_001) } } as unknown as LastVisit;
    saveLastVisit(s, "b1", big);
    assert.equal(s.map.size, 0);
  });
  it("tells apart another roster or price region, not another name", () => {
    const f = visit.family;
    assert.ok(sameNumbers(f, { ...f, name: "New name" }));
    assert.ok(!sameNumbers(f, { ...f, region: "ma" }));
    assert.ok(!sameNumbers(f, { ...f, members: [] }));
  });
});
