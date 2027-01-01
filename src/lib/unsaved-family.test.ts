import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { UnsavedFamily } from "./unsaved-family";

const { forgetUnsavedFamily, keepUnsavedFamily, readUnsavedFamily } = (await import(
  `./unsaved-family${".ts"}`
)) as typeof import("./unsaved-family");

const store = () => {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
};
const family: UnsavedFamily = {
  region: "eu",
  members: [{ id: "1", name: "Sam", steamUrlOrId: "76561190000000001" }],
  waitlist: [],
};

describe("unsaved family", () => {
  it("comes back after a refresh, and remembers that it was being saved", () => {
    const s = store();
    keepUnsavedFamily(s, family);
    assert.deepEqual(readUnsavedFamily(s), family);
    keepUnsavedFamily(s, { ...family, saving: true });
    assert.equal(readUnsavedFamily(s)?.saving, true);
    forgetUnsavedFamily(s);
    assert.equal(readUnsavedFamily(s), null);
  });
  it("is gone after two weeks, and never comes back empty", () => {
    const s = store();
    keepUnsavedFamily(s, family, 0);
    assert.equal(readUnsavedFamily(s, 15 * 86_400_000), null);
    keepUnsavedFamily(s, { ...family, members: [] });
    assert.equal(readUnsavedFamily(s), null);
  });
  it("survives broken and blocked storage", () => {
    const s = store();
    for (const bad of ["{oops", "1", '{"at":9e15,"family":{"region":"eu","members":[{}],"waitlist":[]}}']) {
      s.map.set("sft_unsaved_family", bad);
      assert.equal(readUnsavedFamily(s), null);
    }
    const fail = () => {
      throw new Error("blocked");
    };
    const blocked = { getItem: fail, setItem: fail, removeItem: fail };
    assert.equal(readUnsavedFamily(blocked), null);
    assert.doesNotThrow(() => keepUnsavedFamily(blocked, family));
    assert.doesNotThrow(() => forgetUnsavedFamily(blocked));
  });
});
