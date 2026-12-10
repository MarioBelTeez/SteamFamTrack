import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
const { SAMPLE_FAMILY, barTone } = (await import(`./sample-family${".ts"}`)) as typeof import("./sample-family");

test("sample family is the Abou Ali family in ranking order", () => {
  assert.deepEqual(
    SAMPLE_FAMILY.map(({ name, games }) => [name, games]),
    [
      ["MarioBelTeez", 68],
      ["adam_bel_khara", 48],
      ["hello33368", 43],
      ["Smoky", 28],
      ["Amo", 23],
      ["Rocker6600", 20],
    ],
  );
});

test("sample family counts strictly descend", () => {
  for (let i = 1; i < SAMPLE_FAMILY.length; i++) {
    assert.ok(SAMPLE_FAMILY[i].games < SAMPLE_FAMILY[i - 1].games);
  }
});

test("every sample avatar is a local file under public/sample-family", () => {
  for (const { avatar } of SAMPLE_FAMILY) {
    assert.ok(avatar.startsWith("/sample-family/"), avatar);
    assert.ok(existsSync(path.join(process.cwd(), "public", avatar)), avatar);
  }
});

test("barTone: first is mvp, last two slack, the rest mid", () => {
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5].map((i) => barTone(i, 6)),
    ["mvp", "mid", "mid", "mid", "slack", "slack"],
  );
});
