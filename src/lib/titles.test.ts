import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { PlayedGame, SiteStats } from "./titles";

const { NO_SITE_STATS, isTitleId, moneyFormat, readFacts, readPlayStats, readTitles, shortGame, titleName, titleWorn } =
  (await import(`./titles${".ts"}`)) as typeof import("./titles");

const game = (appid: number, hours: number, rawPrice = 10, more: Partial<PlayedGame> = {}): PlayedGame => ({
  appid,
  name: `Game ${appid}`,
  rawPrice,
  playtimeMinutes: hours * 60,
  ...more,
});
const many = (n: number, from: number, hours: number, price = 10) =>
  Array.from({ length: n }, (_, i) => game(from + i, hours, price));
const unlocked = (games: PlayedGame[], site: SiteStats = NO_SITE_STATS, kept: string[] = [], free: PlayedGame[] = []) =>
  readTitles(readPlayStats({ games, freeGamesPlayed: free }), site, new Set(kept))
    .filter((t) => t.unlocked)
    .map((t) => t.id);
const dollars = moneyFormat({ symbol: "$", currency: "USD" });

describe("titles", () => {
  it("gives nobody a title for an empty library", () => {
    assert.deepEqual(unlocked([]), []);
  });

  it("has a different id and name for each, and ids the database takes", () => {
    const all = readTitles(readPlayStats({ games: [] }), NO_SITE_STATS);
    assert.ok(all.length >= 30);
    assert.equal(new Set(all.map((t) => t.id)).size, all.length);
    assert.equal(new Set(all.map((t) => t.name)).size, all.length);
    for (const t of all) {
      assert.match(t.id, /^[a-z-]{1,40}$/);
      assert.ok(isTitleId(t.id));
    }
    assert.equal(isTitleId("nope"), false);
    assert.equal(isTitleId(null), false);
  });

  it("counts free games for hours and never as owned", () => {
    const stats = readPlayStats({ games: [game(1, 20)], freeGamesPlayed: [game(2, 180, 0, { isFree: true })] });
    assert.equal(stats.games, 1);
    assert.equal(stats.topShare, 90);
    assert.equal(stats.freeShare, 90);
    assert.equal(stats.top[0].appid, 2);
  });

  it("names the game they live in", () => {
    const titles = readTitles(readPlayStats({ games: [game(1, 1200), game(2, 100)] }), NO_SITE_STATS);
    const name = (id: string) => titles.find((t) => t.id === id)?.name;
    assert.equal(name("lives-in"), "Lives in Game 1");
    assert.equal(name("married"), "Married to Game 1");
    assert.equal(name("owned-by"), "Owned by one game");
    assert.equal(titleName("married", "Terraria"), "Married to Terraria");
    assert.equal(titleName("married", null), "Married to one game");
    assert.equal(titleName("gone"), null);
  });

  it("doesn't call games unopened when Steam hides the hours", () => {
    const games = many(30, 1, 0, 60);
    const stats = readPlayStats({ games });
    assert.equal(stats.neverOpened.count, 0);
    assert.ok(unlocked(games).includes("hides"));
    assert.ok(!unlocked(games).includes("never-plays"));
    assert.ok(!unlocked(games).includes("still-wrapped"));
    assert.deepEqual(readFacts(stats, "hides", dollars), []);
  });

  it("tells people who buy from people who play", () => {
    assert.ok(unlocked([...many(10, 1, 5), ...many(10, 50, 0)]).includes("never-plays"));
    assert.ok(unlocked([...many(18, 1, 5), ...many(2, 50, 0)]).includes("plays-all"));
    assert.ok(!unlocked([...many(5, 1, 5), ...many(5, 50, 0)]).includes("never-plays"), "too few games");
  });

  it("keeps a title that isn't true any more, but doesn't show it by itself", () => {
    const play = readPlayStats({ games: [game(1, 5)] });
    const titles = readTitles(play, NO_SITE_STATS, new Set(["collector"]));
    assert.ok(titles.find((t) => t.id === "collector")?.unlocked);
    assert.equal(titleWorn(titles, play, NO_SITE_STATS, null), null);
    assert.equal(titleWorn(titles, play, NO_SITE_STATS, "collector")?.name, "Serious collector");
  });

  it("wears the chosen title, and never one that is locked", () => {
    const play = readPlayStats({ games: [game(1, 1200), game(2, 100)] });
    const titles = readTitles(play, NO_SITE_STATS);
    assert.equal(titleWorn(titles, play, NO_SITE_STATS, "go-outside")?.id, "go-outside");
    assert.equal(titleWorn(titles, play, NO_SITE_STATS, "car")?.id, "lives-in");
  });

  it("knows what they did on SteamFT", () => {
    const site: SiteStats = {
      signedInAt: "2027-01-01T10:00:00+00:00",
      bought: 1,
      picked: 5,
      bestPlace: 3,
      inFamily: { place: 1, of: 6 },
      emblem: true,
    };
    assert.deepEqual(unlocked([], site), ["early", "top-ten", "carries", "pays-up", "wheel-hates", "flies-colors"]);
    assert.ok(unlocked([], { ...site, inFamily: { place: 6, of: 6 } }).includes("gets-carried"));
    assert.ok(!unlocked([], { ...site, inFamily: { place: 1, of: 2 } }).includes("carries"));
    assert.ok(!unlocked([], { ...site, signedInAt: "2027-03-01T00:00:00+00:00" }).includes("early"));
  });
});

describe("facts", () => {
  const play = readPlayStats({
    games: [game(1, 500, 10), game(2, 100, 20), ...many(3, 10, 1, 5), ...many(4, 20, 0, 60)],
  });

  it("starts with the one behind the title, each about another game", () => {
    const facts = readFacts(play, "never-plays", dollars);
    assert.equal(facts.length, 3);
    assert.equal(facts[0].big, "$240");
    assert.match(facts[0].says, /^in 4 games never opened, like Game 20$/);
    assert.equal(facts[0].grey, true);
    assert.equal(new Set(facts.map((f) => f.appid)).size, 3);
  });

  it("writes small prices per hour in cents, where there are cents", () => {
    const deal = (money: typeof dollars) => readFacts(play, "moneys-worth", money)[0].big;
    assert.equal(deal(dollars), "2 cents");
    assert.equal(deal(moneyFormat({ symbol: "£", currency: "GBP" })), "2 pence");
    assert.equal(deal(moneyFormat({ symbol: "R$", currency: "BRL" })), "R$0.02");
    assert.equal(deal(moneyFormat({ symbol: "¥", currency: "JPY" })), "¥1");
  });

  it("shortens shop names", () => {
    assert.equal(shortGame("Tom Clancy's Rainbow Six® Siege X"), "Rainbow Six Siege X");
    assert.equal(shortGame("LEGO® Star Wars™: The Skywalker Saga"), "LEGO Star Wars");
    assert.equal(shortGame("Grand Theft Auto V Enhanced"), "Grand Theft Auto V");
    assert.equal(shortGame("Hades"), "Hades");
  });
});
