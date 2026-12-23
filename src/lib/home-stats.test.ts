import { test } from "node:test";
import assert from "node:assert/strict";

const { countPlayers, countLfg, openSpotsIn, pickLfgTeasers, LFG_TEASER_MIN } = (await import(
  `./home-stats${".ts"}`
)) as typeof import("./home-stats");

test("countPlayers counts distinct Steam accounts and skips unresolved ones", () => {
  assert.equal(
    countPlayers([{ steam_id64: "1" }, { steam_id64: "1" }, { steam_id64: "2" }, { steam_id64: null }]),
    2,
  );
});

const solo = (country: string, seeking: string, owned: number[]) => ({
  kind: "solo" as const,
  country,
  seeking,
  open_seats: null,
  owned_appids: owned,
});

test("pickLfgTeasers stays hidden below the minimum", () => {
  assert.equal(LFG_TEASER_MIN, 3);
  assert.deepEqual(pickLfgTeasers([solo("IT", "join_family", [1]), solo("FR", "either", [])]), []);
});

test("pickLfgTeasers returns at most three anonymous teasers", () => {
  const rows = [
    solo("IT", "join_family", [1, 2, 3]),
    solo("FR", "either", []),
    { kind: "family" as const, country: "MA", seeking: null, open_seats: [{}, {}], owned_appids: [] },
    solo("DE", "start_family", [4]),
  ];
  const teasers = pickLfgTeasers(rows);
  assert.deepEqual(teasers, [
    { kind: "solo", country: "IT", seeking: "join_family", openSeats: null, gamesOwned: 3 },
    { kind: "solo", country: "FR", seeking: "either", openSeats: null, gamesOwned: 0 },
    { kind: "family", country: "MA", seeking: null, openSeats: 2, gamesOwned: 0 },
  ]);
  for (const t of teasers) {
    assert.deepEqual(Object.keys(t).sort(), ["country", "gamesOwned", "kind", "openSeats", "seeking"]);
  }
});

test("countLfg counts solo players looking and open seats across family listings", () => {
  assert.deepEqual(
    countLfg([
      solo("IT", "join_family", []),
      solo("FR", "either", []),
      { kind: "family" as const, country: "MA", seeking: null, open_seats: [{}, {}], owned_appids: [] },
      { kind: "family" as const, country: "BE", seeking: null, open_seats: [{}], owned_appids: [] },
      { kind: "family" as const, country: "NL", seeking: null, open_seats: null, owned_appids: [] },
    ]),
    { looking: 2, openSpots: 3 },
  );
  assert.deepEqual(countLfg([]), { looking: 0, openSpots: 0 });
});

test("openSpotsIn only counts family listings in that country", () => {
  const rows = [
    solo("IT", "join_family", []),
    { kind: "family" as const, country: "IT", seeking: null, open_seats: [{}, {}], owned_appids: [] },
    { kind: "family" as const, country: "FR", seeking: null, open_seats: [{}], owned_appids: [] },
  ];
  assert.equal(openSpotsIn(rows, "IT"), 2);
  assert.equal(openSpotsIn(rows, "DE"), 0);
});

const { homeStatItems } = (await import(`./home-stats${".ts"}`)) as typeof import("./home-stats");

const STATS = {
  families: 9,
  players: 35,
  lookingForFamily: 1,
  openSpots: 4,
  country: "AR",
  openSpotsLocal: 2,
  lfgTeasers: [],
};
const nameOf = (code: string) => (code === "AR" ? "Argentina" : code);

test("homeStatItems shows nothing until there is a tracked family", () => {
  assert.deepEqual(homeStatItems(null, nameOf), []);
  assert.deepEqual(homeStatItems({ ...STATS, families: 0 }, nameOf), []);
});

test("homeStatItems prefers the visitor's own country for open spots", () => {
  const items = homeStatItems(STATS, nameOf);
  assert.deepEqual(items.map((i) => i.label), [
    "families tracked",
    "players in tracked families",
    "looking for a family",
    "open spots in Argentina",
  ]);
  assert.equal(items[3].value, 2);
});

test("homeStatItems never shows a zero: falls back to worldwide spots, then drops the item", () => {
  const worldwide = homeStatItems({ ...STATS, openSpotsLocal: 0 }, nameOf);
  assert.equal(worldwide.at(-1)?.label, "open spots in families");
  assert.equal(worldwide.at(-1)?.value, 4);

  const none = homeStatItems({ ...STATS, openSpotsLocal: 0, openSpots: 0, lookingForFamily: 0 }, nameOf);
  assert.deepEqual(none.map((i) => i.label), ["families tracked", "players in tracked families"]);
  assert.ok(none.every((i) => i.value > 0));
});
