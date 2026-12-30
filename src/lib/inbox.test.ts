import { describe, it } from "node:test";
import assert from "node:assert/strict";

const { newWaitlistSteamIds, filterRelevantItems, inboxDmText, orientCard } = (await import(
  `./inbox${".ts"}`
)) as typeof import("./inbox");

const { keepPreviousSteamIds } = (await import(
  `./family-confirmation${".ts"}`
)) as typeof import("./family-confirmation");

const EXPECTED_DM =
  "Someone added you to a Steam Family waitlist on SteamFT. Open the site to review it or remove yourself: https://steamft.com";

const base = {
  previousWaitlistIds: [] as string[],
  nextWaitlistIds: [] as Array<string | null>,
  ownerSteamId64: "owner",
  activeSteamIds: [] as string[],
};

describe("newWaitlistSteamIds", () => {
  it("returns only ids that were not on the waitlist before", () => {
    assert.deepEqual(
      newWaitlistSteamIds({ ...base, previousWaitlistIds: ["1"], nextWaitlistIds: ["1", "2"] }),
      ["2"]
    );
  });

  it("returns nothing when the waitlist did not change", () => {
    assert.deepEqual(
      newWaitlistSteamIds({ ...base, previousWaitlistIds: ["1", "2"], nextWaitlistIds: ["2", "1"] }),
      []
    );
  });

  it("drops entries whose Steam ID did not resolve and collapses duplicates", () => {
    assert.deepEqual(
      newWaitlistSteamIds({ ...base, nextWaitlistIds: [null, "7", "7", null, "8"] }),
      ["7", "8"]
    );
  });

  it("never notifies the owner or someone who holds an active seat", () => {
    assert.deepEqual(
      newWaitlistSteamIds({
        ...base,
        nextWaitlistIds: ["owner", "active1", "9"],
        activeSteamIds: ["active1"],
      }),
      ["9"]
    );
  });

  it("still works when the family has no owner id", () => {
    assert.deepEqual(
      newWaitlistSteamIds({ ...base, ownerSteamId64: null, nextWaitlistIds: ["3"] }),
      ["3"]
    );
  });
});

describe("waitlist entry whose Steam lookup failed on a re-save", () => {
  it("keeps its previous Steam ID, so it is not reported as newly added", () => {
    const previousRows = [
      { steam_input: "somevanity", steam_id64: "76561198000000001", is_waitlist: true },
    ];
    const fresh = [{ steamUrlOrId: "somevanity", steamId64: null as string | null }];
    const kept = keepPreviousSteamIds(fresh, previousRows);
    assert.deepEqual(
      kept.map((m) => m.steamId64),
      ["76561198000000001"]
    );
    assert.deepEqual(
      newWaitlistSteamIds({
        ...base,
        previousWaitlistIds: ["76561198000000001"],
        nextWaitlistIds: kept.map((m) => m.steamId64),
      }),
      []
    );
  });
});

describe("filterRelevantItems", () => {
  it("keeps items for families the person is still waitlisted on and marks the rest stale", () => {
    const items = [
      { id: "a", familyId: "f1" },
      { id: "b", familyId: "f2" },
      { id: "c", familyId: "f1" },
    ];
    const result = filterRelevantItems(items, new Set(["f1"]));
    assert.deepEqual(result.keep.map((i) => i.id), ["a", "c"]);
    assert.deepEqual(result.stale.map((i) => i.id), ["b"]);
  });

  it("marks everything stale when the person is on no waitlist", () => {
    const result = filterRelevantItems([{ familyId: "f1" }], new Set());
    assert.equal(result.keep.length, 0);
    assert.equal(result.stale.length, 1);
  });
});

describe("inboxDmText for the family page notice", () => {
  it("gives the same day as the rule that opens the pages", async () => {
    const { FAMILIES_OPEN_AT, FAMILIES_OPEN_DAY } = (await import(
      `./family-page${".ts"}`
    )) as typeof import("./family-page");
    assert.ok(inboxDmText("family_public").includes(FAMILIES_OPEN_DAY));
    assert.equal(
      new Date(FAMILIES_OPEN_AT).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" }),
      FAMILIES_OPEN_DAY
    );
  });
});

describe("inboxDmText for a replacement notice", () => {
  it("is a generic pointer that never says what the notice is about", () => {
    const text = inboxDmText("replacement_notice");
    assert.equal(
      text,
      "You have a new notice about your Steam Family on SteamFT. Open the site to read it: https://steamft.com"
    );
    assert.ok(text.includes("https://steamft.com"));
    assert.ok(!/replac/i.test(text));
    assert.ok(!text.includes(String.fromCharCode(0x2014)));
  });
});

describe("inboxDmText", () => {
  it("is the generic waitlist pointer, links to the site and has no em-dash", () => {
    const text = inboxDmText("waitlist_added");
    assert.equal(text, EXPECTED_DM);
    assert.ok(text.includes("https://steamft.com"));
    assert.ok(!text.includes("—"));
  });

  it("returns generic match_offer and match_revealed pointers without em-dash or digits-only ids", () => {
    const offer = inboxDmText("match_offer");
    assert.equal(
      offer,
      "You have a new LFG match on SteamFT. Open the site to see it and answer: https://steamft.com"
    );
    assert.ok(offer.includes("https://steamft.com"));
    assert.ok(!offer.includes("—"));
    assert.ok(!/\b\d{5,}\b/.test(offer));

    const revealed = inboxDmText("match_revealed");
    assert.equal(
      revealed,
      "Both of you said yes on SteamFT. Open the site to see how to reach each other: https://steamft.com"
    );
    assert.ok(revealed.includes("https://steamft.com"));
    assert.ok(!revealed.includes("—"));
    assert.ok(!/\b\d{5,}\b/.test(revealed));
  });
});

describe("orientCard", () => {
  it("returns youGain from the viewer's side and strips examples from theyGain", () => {
    const aGains = { count: 3, examples: ["Hades"] };
    const bGains = { count: 1, examples: ["Celeste"] };

    const asA = orientCard("a", aGains, bGains);
    assert.deepEqual(Object.keys(asA).sort(), ["theyGain", "youGain"]);
    assert.deepEqual(asA.youGain, aGains);
    assert.deepEqual(Object.keys(asA.theyGain), ["count"]);
    assert.deepEqual(asA.theyGain, { count: 1 });

    const asB = orientCard("b", aGains, bGains);
    assert.deepEqual(Object.keys(asB).sort(), ["theyGain", "youGain"]);
    assert.deepEqual(asB.youGain, bGains);
    assert.deepEqual(Object.keys(asB.theyGain), ["count"]);
    assert.deepEqual(asB.theyGain, { count: 3 });
  });
});
