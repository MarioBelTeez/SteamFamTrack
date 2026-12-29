import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { LoadedMembers } from "./board-libraries";
import type { FamilyMemberInput, MemberLibrary } from "./types";

const { createBoardLoader } = (await import(
  `./board-libraries${".ts"}`
)) as typeof import("./board-libraries");

const person = (link: string, id = link): FamilyMemberInput => ({ id, name: id, steamUrlOrId: link });
const good = (m: FamilyMemberInput): LoadedMembers => ({
  libraries: [{ member: m, steamId64: m.steamUrlOrId, games: [] } as unknown as MemberLibrary],
  warnings: [],
  incomplete: false,
});
const bad = (reason: string): LoadedMembers => ({ libraries: [], warnings: [{ reason }], incomplete: false });

/** Answers from `script` in order for each person, repeating the last one. */
function setup(script: Record<string, Array<(m: FamilyMemberInput) => LoadedMembers>>) {
  const calls: string[] = [];
  const pauses: number[] = [];
  const load = createBoardLoader(
    async ([m]) => {
      const nth = calls.filter((c) => c === m.steamUrlOrId).length;
      calls.push(m.steamUrlOrId);
      const answers = script[m.steamUrlOrId];
      return answers[Math.min(nth, answers.length - 1)](m);
    },
    async (ms) => void pauses.push(ms)
  );
  return { load, calls, pauses };
}

describe("createBoardLoader", () => {
  it("asks again after a pause when Steam refuses or leaves something out", async () => {
    const { load, calls, pauses } = setup({
      a: [() => bad("Steam GetOwnedGames failed (429)"), (m) => ({ ...good(m), incomplete: true }), good],
    });
    assert.equal((await load([person("a")])).length, 1);
    assert.equal(calls.length, 3);
    assert.deepEqual(pauses, [2_000, 5_000]);
  });

  it("refuses the family when Steam keeps failing for one person, without naming them", async () => {
    const { load } = setup({
      a: [good],
      b: [() => bad("Steam GetOwnedGames failed (429)")],
      c: [() => bad("something about 76561198000000001")],
    });
    await assert.rejects(load([person("a"), person("b")]), { message: "Steam GetOwnedGames failed (429)" });
    await assert.rejects(load([person("c")]), { message: "Steam gave an incomplete answer" });
  });

  it("leaves private people out after asking twice, and counts the rest", async () => {
    const { load, calls } = setup({ a: [good], p: [() => bad("No games returned for 1.")] });
    const libraries = await load([person("p"), person("a")]);
    assert.deepEqual(libraries.map((l) => l.member.id), ["a"]);
    assert.equal(calls.filter((c) => c === "p").length, 2);
  });

  it("asks once for someone in several families, under each family's own member", async () => {
    const { load, calls } = setup({ a: [good] });
    await load([person("a", "first")]);
    const [again] = await load([person("a", "second")]);
    assert.equal(again.member.id, "second");
    assert.equal(calls.length, 1);
  });
});
