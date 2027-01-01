// Titles people unlock by how they play on Steam and by what they do on SteamFT, and the three
// facts that go with them. Only rules in here; the database side is in titles-store.ts.

export interface PlayedGame {
  appid: number;
  name: string;
  rawPrice: number;
  isFree?: boolean;
  playtimeMinutes?: number;
  lastPlayedUnix?: number;
}

/** What someone's library says about how they play. Money is in the currency of the prices. */
export interface PlayStats {
  games: number;
  value: number;
  /** 0 when Steam hides it. */
  hours: number;
  /** Steam told us how long they played. */
  hoursShown: boolean;
  /** Most hours first. */
  top: Array<{ appid: number; name: string; hours: number }>;
  /** Share of all hours in the first of those, 0 to 100. */
  topShare: number;
  /** Share of all hours in games that cost nothing, 0 to 100. */
  freeShare: number;
  neverOpened: { count: number; value: number; dearest: PlayedGame | null };
  /** Opened, and left before two hours. */
  leftEarly: { count: number; dearest: PlayedGame | null };
  /** Share of the library opened at least once, 0 to 100. */
  openedShare: number;
  /** The paid game with the lowest price per hour. */
  bestDeal: { game: PlayedGame; perHour: number } | null;
  /** The priciest game they opened for less than an hour. */
  menuGame: PlayedGame | null;
  /** Games with 50 hours or more. */
  loved: number;
  /** Days since they last played anything. Null when Steam doesn't say. */
  daysAway: number | null;
}

/** What someone did on SteamFT. */
export interface SiteStats {
  signedInAt: string | null;
  /** Games the wheel gave them that they bought. */
  bought: number;
  /** Games the wheel gave them. */
  picked: number;
  /** Best place on any of the three player boards. */
  bestPlace: number | null;
  /** Place in their own family by what the library is worth, and how many are in it. */
  inFamily: { place: number; of: number } | null;
  /** Their family has its own emblem. */
  emblem: boolean;
}

export const NO_SITE_STATS: SiteStats = {
  signedInAt: null,
  bought: 0,
  picked: 0,
  bestPlace: null,
  inFamily: null,
  emblem: false,
};

const hoursOf = (g: PlayedGame) => (g.playtimeMinutes ?? 0) / 60;
const percent = (part: number, all: number) => (all > 0 ? (part / all) * 100 : 0);
const dearest = (games: readonly PlayedGame[]) =>
  games.reduce<PlayedGame | null>((best, g) => (g.rawPrice > (best?.rawPrice ?? 0) ? g : best), null);

export function readPlayStats(
  library: { games: readonly PlayedGame[]; freeGamesPlayed?: readonly PlayedGame[] },
  now = Date.now()
): PlayStats {
  const owned = library.games;
  const all = [...owned, ...(library.freeGamesPlayed ?? [])];
  const hours = all.reduce((sum, g) => sum + hoursOf(g), 0);
  const hoursShown = hours > 0;
  const played = all.filter((g) => hoursOf(g) > 0).sort((a, b) => hoursOf(b) - hoursOf(a));
  // Without playtime every game would look unopened.
  const never = hoursShown ? owned.filter((g) => !g.playtimeMinutes) : [];
  const early = played.filter((g) => hoursOf(g) < 2);
  const deals = owned
    .filter((g) => g.rawPrice > 0 && hoursOf(g) >= 10)
    .map((game) => ({ game, perHour: game.rawPrice / hoursOf(game) }))
    .sort((a, b) => a.perHour - b.perHour);
  const last = Math.max(0, ...all.map((g) => g.lastPlayedUnix ?? 0));
  return {
    games: owned.length,
    value: owned.reduce((sum, g) => sum + g.rawPrice, 0),
    hours,
    hoursShown,
    top: played.slice(0, 5).map((g) => ({ appid: g.appid, name: g.name, hours: hoursOf(g) })),
    topShare: played[0] ? percent(hoursOf(played[0]), hours) : 0,
    freeShare: percent(
      all.filter((g) => g.isFree || g.rawPrice <= 0).reduce((sum, g) => sum + hoursOf(g), 0),
      hours
    ),
    neverOpened: { count: never.length, value: never.reduce((sum, g) => sum + g.rawPrice, 0), dearest: dearest(never) },
    leftEarly: { count: early.length, dearest: dearest(early) },
    openedShare: hoursShown ? percent(owned.length - never.length, owned.length) : 0,
    bestDeal: deals[0] ?? null,
    menuGame: dearest(played.filter((g) => hoursOf(g) < 1)),
    loved: played.filter((g) => hoursOf(g) >= 50).length,
    daysAway: last > 0 ? Math.max(0, Math.floor((now / 1000 - last) / 86_400)) : null,
  };
}

/** How far someone is: unlocked once `have` reaches `need`. */
interface Progress {
  have: number;
  need: number;
  percent?: boolean;
}

interface Everything {
  play: PlayStats;
  site: SiteStats;
}

interface Rule {
  id: string;
  /** How you get it. */
  how: string;
  /** What it is called, also before it is unlocked. */
  name: string;
  /** With their most played game in it, once unlocked. */
  named?: (game: string) => string;
  progress: (all: Everything) => Progress;
  /** Shown on a profile when nothing was chosen: the highest wins. Without it, it never shows by itself. */
  fits?: (all: Everything) => number;
  /** The fact that proves it, first on the profile. */
  fact?: FactKind;
}

type FactKind = "top" | "never" | "early" | "deal" | "opened" | "menu" | "free";

const yes = (is: boolean): Progress => ({ have: is ? 1 : 0, need: 1 });
/** A share only counts once there is enough to take a share of. */
const share = (value: number, need: number, enough: boolean): Progress => ({
  have: enough ? Math.floor(value) : 0,
  need,
  percent: true,
});
const topHours = ({ play }: Everything) => Math.floor(play.top[0]?.hours ?? 0);

/** Before this day, signing in counts as being early. */
export const EARLY_UNTIL = "2027-03-01T00:00:00Z";

export const TITLE_GROUPS = [
  { id: "habits", name: "How you play" },
  { id: "time", name: "Hours" },
  { id: "library", name: "Your library" },
  { id: "steamft", name: "On SteamFT" },
] as const;
export type TitleGroup = (typeof TITLE_GROUPS)[number]["id"];

const RULES: Record<TitleGroup, Rule[]> = {
  habits: [
    {
      id: "lives-in",
      name: "Lives in one game",
      named: (game) => `Lives in ${game}`,
      how: "Play 100 hours, 40% of them in one game",
      progress: ({ play }) => share(play.topShare, 40, play.hours >= 100),
      fits: ({ play }) => 50 + play.topShare / 2,
      fact: "top",
    },
    {
      id: "tries-once",
      name: "Tries everything once",
      how: "Leave 20 games before two hours",
      progress: ({ play }) => ({ have: play.leftEarly.count, need: 20 }),
      fits: ({ play }) => 20 + percent(play.leftEarly.count, play.games),
      fact: "early",
    },
    {
      id: "never-plays",
      name: "Buys, never plays",
      how: "Own 20 games and leave half of them unopened",
      progress: ({ play }) => share(100 - play.openedShare, 50, play.hoursShown && play.games >= 20),
      fits: ({ play }) => percent(play.neverOpened.count, play.games),
      fact: "never",
    },
    {
      id: "plays-all",
      name: "Plays what they buy",
      how: "Own 20 games and open 85% of them",
      progress: ({ play }) => share(play.openedShare, 85, play.games >= 20),
      fits: ({ play }) => play.openedShare - 35,
      fact: "opened",
    },
    {
      id: "never-pays",
      name: "Never pays",
      how: "Play 100 hours, 80% of them in free games",
      progress: ({ play }) => share(play.freeShare, 80, play.hours >= 100),
      fits: ({ play }) => play.freeShare - 10,
      fact: "free",
    },
    {
      id: "moneys-worth",
      name: "Gets their money's worth",
      how: "Play a paid game until it costs 5 cents an hour or less",
      progress: ({ play }) => yes(play.bestDeal !== null && play.bestDeal.perHour <= 0.055),
      fits: () => 25,
      fact: "deal",
    },
    {
      id: "main-menu",
      name: "Saw the main menu",
      how: "Open a $30 game and leave within the hour",
      progress: ({ play }) => yes((play.menuGame?.rawPrice ?? 0) >= 29.99),
      fits: () => 20,
      fact: "menu",
    },
    {
      id: "still-wrapped",
      name: "Still in the wrapper",
      how: "Own a $50 game you never opened",
      progress: ({ play }) => yes((play.neverOpened.dearest?.rawPrice ?? 0) >= 49.99),
      fits: () => 22,
      fact: "never",
    },
    {
      id: "many-loves",
      name: "Can't pick a favorite",
      how: "Put 50 hours into 10 different games",
      progress: ({ play }) => ({ have: play.loved, need: 10 }),
      fits: ({ play }) => 50 + play.loved,
      fact: "top",
    },
    {
      id: "needs-few",
      name: "Needs no more games",
      how: "Play 500 hours with 15 games or fewer",
      progress: ({ play }) =>
        play.games > 0 && play.games <= 15 ? { have: Math.floor(play.hours), need: 500 } : { have: 0, need: 500 },
      fits: () => 60,
      fact: "top",
    },
    {
      id: "retired",
      name: "Retired",
      how: "Play nothing for six months",
      progress: ({ play }) => ({ have: play.daysAway ?? 0, need: 180 }),
      fits: () => 75,
    },
    {
      id: "hides",
      name: "Hides their hours",
      how: "Own 10 games and keep your playtime private on Steam",
      progress: ({ play }) => yes(!play.hoursShown && play.games >= 10),
      fits: () => 100,
    },
  ],
  time: [
    {
      id: "one-more",
      name: "Just one more round",
      how: "Play one game for 250 hours",
      progress: (a) => ({ have: topHours(a), need: 250 }),
      fits: () => 30,
      fact: "top",
    },
    {
      id: "married",
      name: "Married to one game",
      named: (game) => `Married to ${game}`,
      how: "Play one game for 1,000 hours",
      progress: (a) => ({ have: topHours(a), need: 1000 }),
      fact: "top",
    },
    {
      id: "owned-by",
      name: "Owned by one game",
      named: (game) => `Owned by ${game}`,
      how: "Play one game for 3,000 hours",
      progress: (a) => ({ have: topHours(a), need: 3000 }),
      fact: "top",
    },
    {
      id: "go-outside",
      name: "Should go outside",
      how: "Play 1,000 hours",
      progress: ({ play }) => ({ have: Math.floor(play.hours), need: 1000 }),
      fits: () => 35,
      fact: "top",
    },
    {
      id: "no-sun",
      name: "Forgot what sunlight is",
      how: "Play 5,000 hours",
      progress: ({ play }) => ({ have: Math.floor(play.hours), need: 5000 }),
      fits: () => 65,
      fact: "top",
    },
    {
      id: "furniture",
      name: "Part of the furniture",
      how: "Play 10,000 hours",
      progress: ({ play }) => ({ have: Math.floor(play.hours), need: 10_000 }),
      fits: () => 80,
      fact: "top",
    },
  ],
  library: [
    {
      id: "collector",
      name: "Serious collector",
      how: "Own 100 games",
      progress: ({ play }) => ({ have: play.games, need: 100 }),
      fits: () => 28,
      fact: "never",
    },
    {
      id: "disk-full",
      name: "Out of disk space",
      how: "Own 500 games",
      progress: ({ play }) => ({ have: play.games, need: 500 }),
      fits: () => 55,
      fact: "never",
    },
    {
      id: "half-of-steam",
      name: "Owns half of Steam",
      how: "Own 1,000 games",
      progress: ({ play }) => ({ have: play.games, need: 1000 }),
      fits: () => 85,
      fact: "never",
    },
    {
      id: "pile",
      name: "Sits on a pile",
      how: "Have 50 games you never opened",
      progress: ({ play }) => ({ have: play.neverOpened.count, need: 50 }),
      fits: () => 45,
      fact: "never",
    },
    {
      id: "grand",
      name: "Thousand dollar library",
      how: "Own games worth $1,000",
      progress: ({ play }) => ({ have: Math.floor(play.value), need: 1000 }),
      fits: () => 26,
    },
    {
      id: "gabe",
      name: "Gabe says thanks",
      how: "Own games worth $5,000",
      progress: ({ play }) => ({ have: Math.floor(play.value), need: 5000 }),
      fits: () => 58,
    },
    {
      id: "car",
      name: "Could have bought a car",
      how: "Own games worth $10,000",
      progress: ({ play }) => ({ have: Math.floor(play.value), need: 10_000 }),
      fits: () => 90,
    },
  ],
  steamft: [
    {
      id: "early",
      name: "Here before it was cool",
      how: "Sign in on SteamFT before March 2027",
      progress: ({ site }) => yes(site.signedInAt !== null && Date.parse(site.signedInAt) < Date.parse(EARLY_UNTIL)),
    },
    {
      id: "number-one",
      name: "Number one",
      how: "Be first on a SteamFT leaderboard",
      progress: ({ site }) => yes(site.bestPlace === 1),
    },
    {
      id: "top-ten",
      name: "Top ten",
      how: "Get into the top ten of a leaderboard",
      progress: ({ site }) => yes(site.bestPlace !== null && site.bestPlace <= 10),
    },
    {
      id: "carries",
      name: "Carries the family",
      how: "Bring the most to a family of three or more",
      progress: ({ site }) => yes(site.inFamily !== null && site.inFamily.of >= 3 && site.inFamily.place === 1),
    },
    {
      id: "gets-carried",
      name: "Gets carried",
      how: "Bring the least to a family of three or more",
      progress: ({ site }) =>
        yes(site.inFamily !== null && site.inFamily.of >= 3 && site.inFamily.place === site.inFamily.of),
    },
    {
      id: "pays-up",
      name: "Pays up",
      how: "Buy a game the wheel gave you",
      progress: ({ site }) => ({ have: site.bought, need: 1 }),
    },
    {
      id: "always-pays",
      name: "Always pays up",
      how: "Buy 5 games the wheel gave you",
      progress: ({ site }) => ({ have: site.bought, need: 5 }),
    },
    {
      id: "wheel-hates",
      name: "The wheel hates me",
      how: "Have the wheel give you 5 games to buy",
      progress: ({ site }) => ({ have: site.picked, need: 5 }),
    },
    {
      id: "flies-colors",
      name: "Flies the colors",
      how: "Be in a family with its own emblem",
      progress: ({ site }) => yes(site.emblem),
    },
  ],
};

export interface Title {
  id: string;
  group: TitleGroup;
  name: string;
  how: string;
  unlocked: boolean;
  have: number;
  need: number;
  /** `have` and `need` are shares. */
  percent: boolean;
}

/** Every title for one person. `kept` holds the ones they unlocked before: those stay theirs. */
export function readTitles(play: PlayStats, site: SiteStats, kept: ReadonlySet<string> = new Set()): Title[] {
  const all = { play, site };
  return TITLE_GROUPS.flatMap(({ id: group }) =>
    RULES[group].map((rule) => {
      const { have, need, percent: isShare } = rule.progress(all);
      const unlocked = have >= need || kept.has(rule.id);
      return {
        id: rule.id,
        group,
        name: unlocked ? nameOf(rule, play.top[0]?.name) : rule.name,
        how: rule.how,
        unlocked,
        have: Math.min(have, need),
        need,
        percent: isShare ?? false,
      };
    })
  );
}

const nameOf = (rule: Rule, topGame: string | null | undefined) =>
  rule.named && topGame ? rule.named(shortGame(topGame)) : rule.name;

/** What a title someone has is called, with the game they play most. Null when there is no such title. */
export function titleName(id: string | null | undefined, topGame?: string | null): string | null {
  const rule = ruleOf(id ?? null);
  return rule ? nameOf(rule, topGame) : null;
}

const ruleOf = (id: string | null) =>
  Object.values(RULES)
    .flat()
    .find((r) => r.id === id);

export const isTitleId = (id: unknown): id is string => typeof id === "string" && ruleOf(id) !== undefined;

/** The title someone wears: the one they chose, or else the one that fits them best. */
export function titleWorn(
  titles: readonly Title[],
  play: PlayStats,
  site: SiteStats,
  chosen: string | null
): Title | null {
  const mine = titles.filter((t) => t.unlocked);
  const picked = mine.find((t) => t.id === chosen);
  if (picked) return picked;
  const all = { play, site };
  return (
    mine
      // One kept from before may not be true any more, so it only shows when chosen.
      .filter((t) => t.have >= t.need)
      .map((t) => ({ t, fit: ruleOf(t.id)?.fits?.(all) ?? -1 }))
      .filter(({ fit }) => fit >= 0)
      .sort((a, b) => b.fit - a.fit)[0]?.t ?? null
  );
}

/** One true thing about someone, over the game it is about. */
export interface Fact {
  appid: number;
  name: string;
  big: string;
  says: string;
  /** About a game they don't play. */
  grey: boolean;
}

/** Shop names are full of marks and editions that don't fit in a sentence. */
export function shortGame(name: string): string {
  const clean = name
    .replace(/[™®©]/g, "")
    .replace(/^Tom Clancy's /i, "")
    .replace(/\s+Enhanced$/i, "")
    .replace(/\s*[-:–—]?\s*\b(?:Definitive|Enhanced|Ultimate|Complete|Legacy|Deluxe|Gold|Standard|Reloaded|Special|Anniversary)\s+Edition\b.*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  const main = clean.split(/:\s| - /)[0];
  return clean.length > 26 && main.length >= 4 ? main : clean || name;
}

export interface MoneyFormat {
  whole: (amount: number) => string;
  exact: (amount: number) => string;
  /** Dollars, pounds and euros have small prices per hour that read better in cents. */
  cents: "cents" | "pence" | null;
}

const plural = (n: number, word: string) => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;

/** Up to three facts, each about another game. The one behind the title comes first. */
export function readFacts(play: PlayStats, titleId: string | null, money: MoneyFormat): Fact[] {
  const first = play.top[0];
  const { neverOpened: never, leftEarly: early, bestDeal: deal, menuGame: menu } = play;
  const about = (g: { appid: number; name: string }, big: string, says: string, grey = false): Fact => ({
    appid: g.appid,
    name: g.name,
    big,
    says,
    grey,
  });
  const perHour = (amount: number) => {
    const cents = Math.max(1, Math.round(amount * 100));
    if (!money.cents || cents >= 100) return money.exact(amount);
    return cents === 1 ? (money.cents === "cents" ? "1 cent" : "1 penny") : `${cents} ${money.cents}`;
  };
  const facts: Record<FactKind, Fact | null> = {
    top:
      first && play.hours >= 1
        ? about(first, `${Math.max(1, Math.round(play.topShare))}%`, `of all hours are in ${shortGame(first.name)}`)
        : null,
    free: first
      ? about(first, `${Math.round(play.freeShare)}%`, "of all hours are in games that cost nothing")
      : null,
    never:
      never.dearest && never.count > 0
        ? never.count === 1
          ? about(never.dearest, money.whole(never.value), `for ${shortGame(never.dearest.name)}, never opened`, true)
          : about(
              never.dearest,
              money.whole(never.value),
              `in ${plural(never.count, "game")} never opened, like ${shortGame(never.dearest.name)}`,
              true
            )
        : null,
    deal: deal
      ? about(deal.game, perHour(deal.perHour), `an hour for ${shortGame(deal.game.name)}, the best deal here`)
      : null,
    early:
      early.dearest && early.count >= 3
        ? about(
            early.dearest,
            plural(early.count, "game"),
            `left before two hours, like ${shortGame(early.dearest.name)}`,
            true
          )
        : null,
    opened:
      play.hoursShown && play.games > 0 && (play.top[1] ?? first)
        ? about(
            play.top[1] ?? first,
            `${Math.round(play.openedShare)}%`,
            `of ${plural(play.games, "game")} opened at least once`
          )
        : null,
    menu: menu
      ? about(menu, money.whole(menu.rawPrice), `for ${shortGame(menu.name)}, left within the hour`, true)
      : null,
  };
  const order: FactKind[] = ["top", "never", "deal", "early", "menu", "opened"];
  const lead = ruleOf(titleId)?.fact;
  const chosen: Fact[] = [];
  for (const kind of [...(lead ? [lead] : []), ...order]) {
    const fact = facts[kind];
    if (fact && chosen.length < 3 && !chosen.some((f) => f.appid === fact.appid)) chosen.push(fact);
  }
  return chosen;
}

/** How money reads in facts for the prices of one country. */
export function moneyFormat({ symbol, currency }: { symbol: string; currency: string }): MoneyFormat {
  const digits = currency === "JPY" ? 0 : 2;
  const text = (amount: number, places: number) =>
    `${symbol}${amount.toLocaleString("en-US", { minimumFractionDigits: places, maximumFractionDigits: places })}`;
  return {
    whole: (amount) => text(amount, 0),
    exact: (amount) => text(Math.max(amount, 10 ** -digits), digits),
    cents: currency === "USD" || currency === "EUR" ? "cents" : currency === "GBP" ? "pence" : null,
  };
}

/** What /api/me/titles answers. */
export interface TitlesPayload {
  name: string;
  avatarUrl: string;
  /** Wide picture of their most played game that may be shown. */
  art: string | null;
  /** False when their Steam library is private: only titles from SteamFT itself can unlock. */
  libraryShown: boolean;
  titles: Title[];
  /** Unlocked on this visit. */
  fresh: string[];
  worn: string | null;
}
