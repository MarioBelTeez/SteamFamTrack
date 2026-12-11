import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { AppInfo } from "./lfg-games";

const { shareableGains } = (await import(
  `./lfg-games${".ts"}`
)) as typeof import("./lfg-games");

describe("shareableGains", () => {
  it("drops missing or non-shareable app IDs and preserves input order", () => {
    const info = new Map<number, AppInfo>([
      [10, { name: "Game A", shareable: true }],
      [20, { name: "Free Game", shareable: false }],
      [30, { name: "Game C", shareable: true }],
      [40, { name: null, shareable: true }],
    ]);

    assert.deepEqual(shareableGains([40, 99, 20, 10, 30], info), [40, 10, 30]);
  });
});
