import assert from "node:assert/strict";
import { test } from "node:test";
import {
  boardCard,
  boughtText,
  familyWrappedCard,
  buysNext,
  gameCard,
  kosCard,
  leaderboardCard,
  list,
  monthlyCard,
  owesCard,
  profileCard,
  placeCard,
  plainDate,
  playerWrappedCard,
  seatsCard,
  swapCard,
} from "./cards";
import { commandsJson } from "./commands";
import { CONNECT_AGAIN, CONNECT_BUTTON_ID, CONNECT_FIRST, connectText, problemReply, readLinkRow } from "./links";
import { signBody, type BoardEntry, type Boards, type Purchase, type Receipt } from "./site";
import type { MonthlySnapshotRecord } from "./types";

const ME = "76561190000000001";
const person = (name: string, totalRawValue: number, totalGames = 10) => ({ name, totalRawValue, totalGames, avatarUrl: "" });
const family = { name: "Test Family", members: [], waitlist: [] };

test("only a link confirmed through Steam counts", () => {
  assert.deepEqual(readLinkRow(null), { steamId64: null, unconfirmed: false });
  assert.deepEqual(readLinkRow({ steam_id64: ME, verified_at: null }), { steamId64: null, unconfirmed: true });
  // A database without the column yet.
  assert.deepEqual(readLinkRow({ steam_id64: ME }), { steamId64: null, unconfirmed: true });
  assert.deepEqual(readLinkRow({ steam_id64: ME, verified_at: "2027-01-01" }), { steamId64: ME, unconfirmed: false });
  assert.equal(connectText({ steamId64: null, unconfirmed: true }), CONNECT_AGAIN);
});

test("the connect button carries no personal address", () => {
  const button = JSON.parse(JSON.stringify(problemReply(CONNECT_FIRST).components))[0].components[0];
  assert.equal(button.custom_id, CONNECT_BUTTON_ID);
  assert.equal(button.url, undefined);
  assert.equal(problemReply("Something else").components.length, 0);
});

test("signatures match the site's rule", () => {
  // The same input is in the site's src/lib/bot-request.test.ts.
  assert.equal(signBody("a-secret-for-the-tests", "1800000000000", "{}"), "MnCVzIs5Zow9z9_0_P61M84PW1vM7t5EGeZyY1ug1_E");
});

test("the board goes from most to least, with what the family has together", () => {
  const { card, words } = boardCard(family, [person("Low", 100), person("Top", 500), person("Mid", 300)], "$", {
    uniqueGamesCount: 186,
    uniqueCatalogValue: 2246.4,
  });
  assert.ok(card.type === "wall");
  assert.deepEqual(card.people.map((p) => p.name), ["Top", "Mid", "Low"]);
  assert.equal(card.foot, "186 games worth $2,246");
  assert.doesNotMatch(words, /buys next/);
  assert.match(words, /Top: \$500, 10 games/);
});

test("a profile shows a title with three facts, or what the library is worth", () => {
  const game = (appid: number, rawPrice: number, playtimeHours: number) => ({ appid, name: `G${appid}`, rawPrice, playtimeHours });
  const p = {
    steamId64: "1",
    personaName: "Someone",
    avatarUrl: "",
    profileUrl: "",
    steamLevel: 0,
    totalGames: 101,
    shareableGames: 94,
    totalRawValue: 1313.94,
    avgGameValue: 13,
    totalPlaytimeHours: 2743.3,
    topPlayedGames: [game(1, 0, 1378.7), game(2, 5, 0.3)],
    topValueGames: [game(3, 59.99, 0.3)],
  };
  const facts = [{ appid: 1, name: "G1", big: "50%", says: "of all hours are in G1", grey: false }];
  const titled = profileCard({ profile: p, symbol: "$", title: "Lives in G1", facts });
  assert.ok(titled.card.type === "profile");
  assert.equal(titled.card.big, "Lives in G1");
  assert.equal(titled.card.line, "101 games worth $1,314, 2,743 hours played");
  assert.deepEqual(titled.card.games, [
    { appid: 1, name: "G1", weight: 1, label: "50%", says: "of all hours are in G1", grey: false },
  ]);
  assert.equal(
    titled.words,
    "Someone: Lives in G1\n101 games worth $1,314, 2,743 hours played\nSteam level 0\n50% of all hours are in G1"
  );
  // Hours and level can be hidden on Steam.
  const hidden = profileCard({
    profile: { ...p, steamLevel: null, totalPlaytimeHours: 0, topPlayedGames: [] },
    symbol: "$",
    title: null,
    facts: [],
  });
  assert.ok(hidden.card.type === "profile");
  assert.equal(hidden.card.big, "$1,314");
  assert.deepEqual(hidden.card.games.map((g) => g.label), ["$59.99"]);
  assert.equal(hidden.words, "Someone: $1,314 for 101 games\nG3: $59.99");
});

test("a year is told in achievements, and never in hours of that year", () => {
  const w = {
    year: 2026,
    personaName: "Someone",
    profileUrl: "",
    avatarUrl: "",
    totalGames: 101,
    totalLifetimeHours: 2743.3,
    spotlightGames: [
      { appid: 1, name: "One", playtimeHours: 1378.7 },
      { appid: 2, name: "Two", playtimeHours: 158.8 },
      { appid: 3, name: "Three", playtimeHours: 98.6 },
    ],
    achievements: {
      scannedGames: 5,
      totalUnlockedInYear: 316,
      monthlyUnlocks: [0, 0, 17, 0, 0, 0, 221, 18, 18, 1, 17, 24],
      rarestAchievement: { appid: 2, gameName: "Two", name: "Hard One", globalPercent: 3 },
    },
  };
  const { card, words } = playerWrappedCard(w);
  assert.ok(card.type === "profile");
  assert.equal(card.big, "316 achievements in 2026");
  assert.equal(card.line, "from 5 games, 221 of them in July");
  assert.deepEqual(card.games.map((g) => [g.appid, g.label]), [[1, "1,379 hours"], [2, "3%"], [3, "99 hours"]]);
  assert.match(words, /3% of players have "Hard One" in Two/);

  const hidden = playerWrappedCard({
    ...w,
    totalLifetimeHours: 0,
    achievements: null,
    spotlightGames: w.spotlightGames.map((g) => ({ ...g, playtimeHours: 0 })),
  });
  assert.ok(hidden.card.type === "profile");
  assert.equal(hidden.words, "Someone: Steam Wrapped 2026\n101 games");
  assert.deepEqual(hidden.card.games.map((g) => g.label), ["", "", ""]);
});

test("a family's year shows who played the most, and who hides it", () => {
  const { words } = familyWrappedCard(
    {
      year: 2026,
      familyName: "Teez",
      combinedLifetimeHours: 1500,
      uniqueCatalogGames: 186,
      memberStandings: [
        { name: "Quiet", avatarUrl: "", lifetimeHours: 0 },
        { name: "Loud", avatarUrl: "", lifetimeHours: 1500 },
      ],
    },
    null
  );
  assert.equal(words, "Teez Wrapped 2026\nLoud: 1,500 hours\nQuiet: Hidden\n1,500 hours in 186 games, all years together");
});

test("nobody buys next when everyone is even, alone or without games", () => {
  assert.equal(buysNext([person("A", 100), person("B", 100)]), null);
  assert.equal(buysNext([person("A", 100)]), null);
  assert.equal(buysNext([person("A", 0), person("B", 0)]), null);
  assert.equal(kosCard(family, [], "$"), null);
});

const month = (snapshotMonth: string, uniqueCatalogValue: number, region = "ma"): MonthlySnapshotRecord =>
  ({ snapshotMonth, uniqueCatalogValue, region, uniqueGamesCount: 186, memberBreakdown: [] }) as unknown as MonthlySnapshotRecord;

test("a month is compared with the one before, but never across currencies", () => {
  const foot = (a: MonthlySnapshotRecord, b: MonthlySnapshotRecord | null) => {
    const { card } = monthlyCard(family, a, b, new Map());
    return card.type === "wall" ? card.foot : "";
  };
  assert.equal(foot(month("2026-12", 2246), month("2026-11", 2187)), "186 games worth $2,246, up $59 since November");
  assert.equal(foot(month("2026-12", 2100), month("2026-11", 2187)), "186 games worth $2,100, down $87 since November");
  assert.equal(foot(month("2026-12", 2246), month("2026-11", 2246)), "186 games worth $2,246, the same as November");
  assert.equal(foot(month("2026-12", 2246), month("2026-11", 100, "jp")), "186 games worth $2,246");
  assert.equal(foot(month("2026-12", 2246), null), "186 games worth $2,246");
});

const entry = (name: string, rank: number, value: number, mine = false): BoardEntry => ({
  name,
  avatarUrl: "",
  games: value,
  value,
  hours: value,
  rank: { value: rank, games: rank, hours: rank },
  mine,
  topGame: null,
  emblem: null,
});
const boards = (entries: BoardEntry[]): Boards => ({
  ready: true,
  players: { total: 37, entries },
  families: { total: 0, entries: [] },
  me: { hidden: false },
});

test("the leaderboard shows the top four", () => {
  const drawn = leaderboardCard(boards([5, 3, 1, 2, 4].map((r) => entry(`P${r}`, r, 1000 - r))), "players", "value");
  assert.ok(drawn && drawn.card.type === "rows");
  assert.equal(drawn.card.top?.line, "P1 is number 1 of 37");
  assert.deepEqual(drawn.card.rows.map((r) => r.rank), [2, 3, 4]);
  assert.equal(leaderboardCard(boards([]), "families", "value"), null);
});

test("your place shows who is just above you", () => {
  const entries = [1, 2, 3, 4, 5, 6, 7].map((r) => entry(`P${r}`, r, 1000 - r * 100, r === 7));
  const drawn = placeCard(boards(entries), "value");
  assert.ok(drawn && drawn.card.type === "rows");
  assert.equal(drawn.card.title, "You're 7th of 37");
  assert.equal(drawn.card.foot, "$101 more to pass P6");
  assert.deepEqual(drawn.card.rows.map((r) => r.rank), [3, 4, 5, 6, 7]);
  const first = placeCard(boards([entry("Me", 1, 10, true), entry("Same", 1, 10)]), "games");
  assert.ok(first && first.card.type === "rows" && first.card.foot === "Nobody is above you");
  assert.equal(placeCard(boards([entry("Other", 1, 10)]), "value"), null);
});

const NOW = Date.parse("2027-01-01T00:00:00Z");
const purchase = (over: Partial<Purchase>): Purchase => ({
  appid: 1,
  name: "Hades",
  headerImage: "",
  buyerSteamId64: ME,
  buyerName: "Amo",
  priceCents: 2499,
  currency: "USD",
  status: "owed",
  check: "ok",
  createdAt: "2026-12-31T00:00:00Z",
  ...over,
});
const receipt = (purchases: Purchase[], ticked: string[] = []): Receipt => ({ purchases, faces: {}, ticked });

test("what is left to buy adds up, with fresh purchases stamped", () => {
  const drawn = owesCard(
    family,
    receipt([
      purchase({}),
      purchase({ name: "Terraria", priceCents: 999 }),
      purchase({ name: "Portal", status: "bought" }),
      purchase({ name: "Old", status: "bought", createdAt: "2026-11-01T00:00:00Z" }),
    ]),
    NOW
  );
  assert.ok(drawn && drawn.card.type === "rows");
  assert.equal(drawn.card.foot, "$34.98 to go");
  assert.deepEqual(drawn.card.rows.map((r) => [r.line, r.value]), [["Hades", "$24.99"], ["Terraria", "$9.99"], ["Portal", "Bought"]]);
  assert.equal(owesCard(family, receipt([purchase({ status: "bought" })]), NOW), null);
});

test("a long list says how many more there are, and keeps currencies apart", () => {
  const many = Array.from({ length: 7 }, (_, i) => purchase({ name: `G${i}`, currency: i ? "USD" : "EUR" }));
  const drawn = owesCard(family, receipt(many), NOW);
  assert.ok(drawn && drawn.card.type === "rows");
  assert.equal(drawn.card.rows.length, 5);
  assert.equal(drawn.card.foot, "2 more games, €24.99 and $149.94 to go");
});

test("I bought mine answers what Steam shows", () => {
  assert.equal(boughtText(receipt([], ["Hades"]), ME), "Ticked off: Hades. Thanks!");
  assert.equal(boughtText(receipt([]), ME), "You have nothing left to buy.");
  assert.match(boughtText(receipt([purchase({})]), ME), /doesn't show Hades in your library yet/);
  assert.match(boughtText(receipt([purchase({ check: "private" })]), ME), /private/);
  assert.equal(boughtText(receipt([purchase({ buyerSteamId64: "76561190000000002" })]), ME), "You have nothing left to buy.");
});

test("a swap says what changes and when the seat opens", () => {
  const sim = {
    removedMemberName: "A",
    addedMemberName: "B",
    uniqueGamesDelta: -1,
    uniqueValueDelta: -120.4,
    removedSlotCooldown: { joinDate: "2026-03-14", slotUnlockDate: "2027-03-14", isSlotUnlocked: false, daysUntilUnlock: 72 },
  } as Parameters<typeof swapCard>[0];
  const { card } = swapCard(sim, { out: "", in: "" }, "$");
  assert.ok(card.type === "swap");
  assert.equal(card.big, "-$120");
  assert.equal(card.line, "The family would have 1 fewer game. Steam keeps the seat locked until 14 March 2027.");
});

test("seats are listed soonest first", () => {
  const { card, words } = seatsCard(
    {
      members: [
        { id: "1", name: "Late", steamUrlOrId: "", joinDate: "2026-12-01" },
        { id: "2", name: "Unknown", steamUrlOrId: "" },
        { id: "3", name: "Free", steamUrlOrId: "", joinDate: "2025-01-01" },
      ],
      waitlist: [{ id: "4", name: "Next", steamUrlOrId: "" }],
    },
    new Map(),
    new Date(NOW)
  );
  assert.ok(card.type === "rows");
  assert.deepEqual(card.rows.map((r) => [r.name, r.value]), [["Free", "Now"], ["Late", "1 December 2027"], ["Unknown", "No date"]]);
  assert.match(words, /Waiting to join: Next/);
});

test("a game says who has it", () => {
  const game = { appid: 1, name: "Hades", headerImage: "", storeUrl: "", isFree: false, familySharingSupported: true, priceOverview: { discountPercent: 50, initialFormatted: "$24.99", finalFormatted: "$12.49" } };
  const line = (g: typeof game, owners: Parameters<typeof gameCard>[1]) => {
    const { card } = gameCard(g, owners);
    return card.type === "game" ? card.line : "";
  };
  assert.equal(line(game, [{ name: "Amo", avatarUrl: "" }]), "Amo already has it");
  assert.equal(line(game, []), "Nobody in the family has it, and it can be shared");
  assert.equal(line(game, null), "It can be shared in a family");
  assert.equal(line({ ...game, familySharingSupported: false }, []), "Can't be shared in a family");
});

test("words are plain", () => {
  assert.equal(list(["A", "B", "C"]), "A, B and C");
  assert.equal(plainDate("2026-12"), "December");
  assert.equal(plainDate("oops"), "oops");
  const all = JSON.stringify(commandsJson);
  assert.doesNotMatch(all, /SteamFamTrack|—|·|SteamID64|AppID/);
  assert.deepEqual(
    commandsJson.map((c) => c.name).sort(),
    ["check", "family", "kos", "leaderboard", "link", "owes", "profile", "unlink", "wrapped"]
  );
});
