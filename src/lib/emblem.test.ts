import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cleanTag, firstEmblem, keepInPicture, parseEmblem, pictureBox, randomEmblem, startPlace, tagInk } from "./emblem.ts";

const game = {
  appid: 3241660,
  cover: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/3241660/a/library_600x900.jpg?t=1",
};
const good = firstEmblem(game, "Teez Familia");

describe("parseEmblem", () => {
  it("keeps a good emblem as it is, and drops what isn't part of it", () => {
    assert.deepEqual(parseEmblem({ ...good, extra: "<script>" }), good);
    assert.equal(good.tag, "TEEZ");
  });

  it("refuses anything that isn't one of ours", () => {
    for (const bad of [
      null,
      "text",
      [],
      {},
      { ...good, shape: "Heart" },
      { ...good, frame: 3 },
      { ...good, color: "url(https://example.com)" },
      { ...good, top: "constructor" },
      { ...good, appid: "3241660" },
      { ...good, appid: -1 },
      { ...good, cover: "https://example.com/a.jpg" },
      { ...good, cover: undefined },
      { ...good, x: NaN },
      { ...good, zoom: null },
    ]) {
      assert.equal(parseEmblem(bad), null);
    }
  });

  it("brings a picture that was moved too far back", () => {
    const parsed = parseEmblem({ ...good, x: 9, y: -9, zoom: 0 });
    assert.ok(parsed);
    assert.equal(parsed.zoom, 0.25);
    assert.ok(parsed.x < 1 && parsed.y > 0);
  });
});

it("cleans the tag", () => {
  assert.equal(cleanTag("te-ez <b>!"), "TEEZB");
  assert.equal(cleanTag("семья"), "СЕМЬЯ");
  assert.equal(cleanTag("😀"), "");
});

it("always covers the whole emblem with the picture", () => {
  for (const zoom of [0.25, 0.6, 1]) {
    for (const x of [0, 0.5, 1]) {
      for (const y of [0, 0.5, 1]) {
        const box = pictureBox(keepInPicture({ x, y, zoom }));
        assert.ok(box.x <= 10 && box.x + box.width >= 190 - 1e-6);
        assert.ok(box.y <= 34 && box.y + box.height >= 236 - 1e-6);
      }
    }
  }
});

it("makes random emblems that can be saved", () => {
  for (let i = 0; i < 200; i++) {
    const emblem = randomEmblem([game, { ...game, appid: 5 }], "TEEZ");
    assert.deepEqual(parseEmblem(emblem), emblem);
  }
  assert.deepEqual(startPlace(1), startPlace(2));
});

it("keeps the tag readable", () => {
  assert.equal(tagInk("#FFC400"), "#08060a");
  assert.equal(tagInk("#E50000"), "#ffffff");
});
