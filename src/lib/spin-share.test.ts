import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { BatchAssignment, BatchMember } from "./batch-spin";
import type { Box, SpinShareFormat } from "./spin-share";

const { summarizeBatch } = (await import(
  `./batch-spin${".ts"}`
)) as typeof import("./batch-spin");
const {
  SPIN_SHARE_SIZES,
  buildSpinShareModel,
  cardRows,
  cleanLabel,
  fitText,
  graphemes,
  initialOf,
  layoutGames,
  layoutSpinShare,
  shareImageUrl,
  spinShareFilename,
  textDirection,
  wrapText,
} = (await import(`./spin-share${".ts"}`)) as typeof import("./spin-share");

const FORMATS: SpinShareFormat[] = ["landscape", "story"];

function member(memberId: string, name = memberId.toUpperCase()): BatchMember {
  return { memberId, name, baseDelta: 0 };
}

function won(appid: number, memberId: string | null, priceCents = 1000): BatchAssignment {
  return { appid, name: `Game ${appid}`, priceCents, memberId, odds: {} };
}

function model(assignments: BatchAssignment[], members: BatchMember[]) {
  return buildSpinShareModel({
    assignments,
    summary: summarizeBatch(assignments, members),
    people: new Map(members.map((m) => [m.memberId, { name: m.name }])),
    headerImages: new Map(),
    formatPrice: (cents) => `$${(cents / 100).toFixed(2)}`,
  });
}

describe("buildSpinShareModel", () => {
  it("lists winners by spend, with prices and a total, and names who pays nothing", () => {
    const m = model(
      [won(1, "a", 500), won(2, "b", 3000), won(3, "a", 700)],
      [member("a"), member("b"), member("c")]
    )!;
    assert.deepEqual(
      m.people.map((p) => [p.name, p.total]),
      [
        ["B", "$30.00"],
        ["A", "$12.00"],
      ]
    );
    assert.equal(m.total, "$42.00");
    assert.equal(m.headline, "Who buys what");
    assert.equal(m.subline, "The wheel picked for 3 games");
    assert.equal(m.footnote, "Pays nothing: \u2068C\u2069");
  });

  it("says so when one person wins everything", () => {
    const all = [won(1, "a"), won(2, "a")];
    assert.equal(model(all, [member("a"), member("b")])!.headline, "One person buys it all");
    // With nobody else on the wheel that is no news.
    assert.equal(model(all, [member("a")])!.headline, "Who buys what");
    assert.equal(model([won(1, "a")], [member("a"), member("b")])!.headline, "Who buys it");
  });

  it("gives each winner their own copy of the same game", () => {
    const m = model([won(7, "a"), won(7, "b")], [member("a"), member("b")])!;
    assert.deepEqual(
      m.people.map((p) => p.games.map((g) => g.appid)),
      [[7], [7]]
    );
    assert.equal(m.total, "$20.00");
  });

  it("calls free games free, in the total too", () => {
    const m = model([won(1, "a", 0)], [member("a")])!;
    assert.equal(m.total, "Free");
    assert.equal(m.people[0].total, "Free");
    assert.equal(m.people[0].games[0].price, "Free");
  });

  it("counts skipped games and has no picture when nobody won anything", () => {
    assert.equal(
      model([won(1, "a"), won(2, null)], [member("a")])!.subline,
      "The wheel picked for 1 game, 1 skipped"
    );
    assert.equal(model([won(1, null)], [member("a")]), null);
    assert.equal(model([], []), null);
  });

  it("never carries member or Steam IDs", () => {
    const id = "76561198000000001";
    const m = model([won(1, id)], [member(id, "Amo")]);
    assert.ok(!JSON.stringify(m).includes(id));
  });

  it("keeps six people and says how many more there are", () => {
    const members = "abcdefgh".split("").map((c) => member(c));
    const m = model(
      members.map((x, i) => won(i + 1, x.memberId)),
      members
    )!;
    assert.equal(m.people.length, 6);
    assert.equal(m.footnote, "And 2 more people");
    assert.equal(m.total, "$80.00");
  });
});

describe("names", () => {
  it("removes line breaks and direction tricks", () => {
    assert.equal(cleanLabel(" a\n\u202Eb\t c "), "a b c");
    assert.equal(cleanLabel("\u202E \n"), "?");
  });

  it("picks an initial without splitting emoji or fancy letters", () => {
    assert.equal(initialOf("amo"), "A");
    assert.equal(initialOf("🎮 pro"), "P");
    assert.equal(initialOf("👨‍👩‍👧"), "👨‍👩‍👧");
    assert.equal(initialOf("𝓛una"), "𝓛");
    assert.equal(initialOf("محمد"), "م");
    assert.equal(initialOf(""), "?");
  });

  it("finds the direction from the first letter", () => {
    assert.equal(textDirection("محمد Pro"), "rtl");
    assert.equal(textDirection("🎮 דוד"), "rtl");
    assert.equal(textDirection("Pro محمد"), "ltr");
    assert.equal(textDirection("🎮 123"), "ltr");
  });
});

describe("fitText and wrapText", () => {
  const measure = (text: string) => graphemes(text).length;

  it("leaves short text alone and shortens long text to the limit", () => {
    assert.equal(fitText("Amo", 3, measure), "Amo");
    assert.equal(fitText("Rocker6600", 6, measure), "Rocke…");
    assert.equal(fitText("👨‍👩‍👧👨‍👩‍👧👨‍👩‍👧", 2, measure), "👨‍👩‍👧…");
    assert.equal(fitText("Amo", 0, measure), "…");
  });

  it("wraps at spaces and shortens only the last line", () => {
    assert.deepEqual(wrapText("Red Dead Redemption 2", 10, 2, measure), ["Red Dead", "Redemptio…"]);
    assert.deepEqual(wrapText("Red Dead", 10, 2, measure), ["Red Dead"]);
    assert.deepEqual(wrapText("Supercalifragilistic", 10, 2, measure), ["Supercali…"]);
    assert.deepEqual(wrapText("A Supercalifragilistic", 10, 2, measure), ["A", "Supercali…"]);
  });
});

describe("layoutSpinShare", () => {
  const inside = (inner: Box, outer: Box) =>
    inner.x >= outer.x - 0.01 &&
    inner.y >= outer.y - 0.01 &&
    inner.x + inner.w <= outer.x + outer.w + 0.01 &&
    inner.y + inner.h <= outer.y + outer.h + 0.01;
  const overlap = (a: Box, b: Box) =>
    a.x < b.x + b.w - 0.01 &&
    b.x < a.x + a.w - 0.01 &&
    a.y < b.y + b.h - 0.01 &&
    b.y < a.y + a.h - 0.01;

  it("keeps every box inside its parent and apart from the others, for 1 to 50 games", () => {
    for (const format of FORMATS) {
      const { width, height } = SPIN_SHARE_SIZES[format];
      for (let people = 1; people <= 6; people++) {
        for (let games = 1; games <= 50; games++) {
          const label = `${format}, ${people} people, ${games} games`;
          const layout = layoutSpinShare(Array(people).fill(games), format);
          assert.equal(layout.cards.length, people, label);
          layout.cards.forEach((card, i) => {
            assert.ok(inside(card.box, { x: 0, y: 0, w: width, h: height }), label);
            assert.ok(!overlap(card.box, layout.header), label);
            assert.ok(!overlap(card.box, layout.footer), label);
            assert.ok(inside(card.head.box, card.box), label);
            for (const other of layout.cards.slice(i + 1)) {
              assert.ok(!overlap(card.box, other.box), label);
            }
            const { slots, shown, hidden, art } = card.games;
            assert.equal(shown + hidden, games, label);
            assert.equal(slots.length, shown + (hidden > 0 ? 1 : 0), label);
            assert.ok(shown >= 1, label);
            // "+1 more" would take the very slot that game fits in.
            assert.notEqual(hidden, 1, label);
            slots.forEach((slot, s) => {
              assert.ok(inside(slot, card.box), label);
              assert.ok(!overlap(slot, card.head.box), label);
              assert.ok(art.w <= slot.w + 0.01 && art.h <= slot.h + 0.01, label);
              for (const other of slots.slice(s + 1)) assert.ok(!overlap(slot, other), label);
            });
          });
        }
      }
    }
  });

  it("uses big art for a few games and rows for many", () => {
    const area = { x: 0, y: 0, w: 900, h: 420 };
    assert.equal(layoutGames(area, 1, "landscape").kind, "tiles");
    assert.equal(layoutGames(area, 20, "landscape").kind, "rows");
  });

  it("gives every person a card", () => {
    for (const format of FORMATS) {
      for (let n = 1; n <= 6; n++) {
        assert.equal(
          cardRows(n, format).reduce((a, b) => a + b, 0),
          n
        );
      }
    }
  });
});

describe("shareImageUrl", () => {
  const mappings = [{ prefix: "/steam-fastly", target: "shared.fastly.steamstatic.com" }];
  const art = "https://shared.fastly.steamstatic.com/apps/1/header.jpg?t=2";

  it("allows our own files and Steam's CDNs only", () => {
    assert.equal(shareImageUrl("/sample-family/amo.jpg"), "/sample-family/amo.jpg");
    assert.equal(shareImageUrl(art), art);
    for (const bad of ["//evil.com/a.jpg", "https://evil.com/a.jpg", "a.jpg", "", undefined]) {
      assert.equal(shareImageUrl(bad), null);
    }
  });

  it("goes through Discord's URL mappings and skips hosts without one", () => {
    assert.equal(shareImageUrl(art, mappings), "/steam-fastly/apps/1/header.jpg?t=2");
    assert.equal(shareImageUrl("https://shared.akamai.steamstatic.com/a.jpg", mappings), null);
    assert.equal(shareImageUrl("/sample-family/amo.jpg", mappings), "/sample-family/amo.jpg");
  });
});

describe("spinShareFilename", () => {
  it("has the local date and the shape", () => {
    const day = new Date(2026, 11, 5, 23, 59);
    assert.equal(spinShareFilename("landscape", day), "steamft-spin-2026-12-05.png");
    assert.equal(spinShareFilename("story", day), "steamft-spin-2026-12-05-story.png");
  });
});
