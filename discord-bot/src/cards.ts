// What each picture says, and the same in words for when it can't be shown. No Discord and no
// database in here, so all of it can be tested.
import { formatMoney, wholeMoney } from "./config";
import type { BoardEntry, BoardMetric, Boards, BotCard, CardRow, Player, Purchase, Receipt } from "./site";
import {
  STEAM_REGIONS,
  computeSlotCooldown,
  type MemberContribution,
  type MonthlySnapshotRecord,
  type SavedFamilyData,
  type SwapSimulationResult,
} from "./types";

export interface Drawn {
  card: BotCard;
  /** The whole message in words: shown when there is no picture, and read out by screen readers. */
  words: string;
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "2026-12" to December, "2026-12-31" to 31 December 2026. */
export function plainDate(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  const name = MONTHS[(month ?? 0) - 1];
  if (!name) return iso;
  return day ? `${day} ${name} ${year}` : name;
}

export const count = (n: number, one: string, many = `${one}s`): string =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** "Amo, Smoky and Rocker6600" */
export function list(names: readonly string[]): string {
  if (names.length < 2) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export function ordinal(n: number): string {
  const tens = n % 100;
  const end = tens >= 11 && tens <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n.toLocaleString("en-US")}${end}`;
}

type Person = Pick<MemberContribution, "name" | "avatarUrl" | "totalRawValue" | "totalGames">;

const byValue = (people: readonly Person[]) =>
  [...people].sort((a, b) => b.totalRawValue - a.totalRawValue || b.totalGames - a.totalGames);

/** Whoever brought the least, and how far under the average they are. Null when all are even. */
export function buysNext(people: readonly Person[]): { person: Person; short: number; average: number } | null {
  if (people.length < 2) return null;
  const average = people.reduce((sum, p) => sum + p.totalRawValue, 0) / people.length;
  const person = byValue(people)[people.length - 1];
  const short = average - person.totalRawValue;
  return short >= 1 ? { person, short, average } : null;
}

const wallPeople = (people: readonly Person[], symbol: string) =>
  byValue(people).map((p) => ({
    name: p.name,
    avatarUrl: p.avatarUrl,
    weight: p.totalRawValue,
    label: wholeMoney(p.totalRawValue, symbol),
  }));

export function boardCard(
  family: Pick<SavedFamilyData, "name" | "emblem">,
  people: readonly Person[],
  symbol: string,
  all: { uniqueGamesCount: number; uniqueCatalogValue: number }
): Drawn {
  const title = `Who carries ${family.name}`;
  const foot = `${count(all.uniqueGamesCount, "game")} worth ${wholeMoney(all.uniqueCatalogValue, symbol)}`;
  return {
    card: { type: "wall", title, emblem: family.emblem, people: wallPeople(people, symbol), foot },
    words: [
      title,
      ...byValue(people).map((p) => `${p.name}: ${wholeMoney(p.totalRawValue, symbol)}, ${count(p.totalGames, "game")}`),
      foot,
    ].join("\n"),
  };
}

export interface ProfileGame {
  appid: number;
  name: string;
  rawPrice: number;
  playtimeHours: number;
}

export interface SteamProfile {
  steamId64: string;
  personaName: string;
  avatarUrl: string;
  profileUrl: string;
  steamLevel: number | null;
  totalGames: number;
  shareableGames: number;
  totalRawValue: number;
  avgGameValue: number;
  totalPlaytimeHours: number;
  topValueGames: ProfileGame[];
  topPlayedGames: ProfileGame[];
}

/** Someone's face, their title, and three facts about how they play. Without facts, their priciest games. */
export function profileCard({ profile: p, symbol, title, facts }: Player): Drawn {
  const worth = wholeMoney(p.totalRawValue, symbol);
  const line = [
    title ? `${count(p.totalGames, "game")} worth ${worth}` : `for ${count(p.totalGames, "game")}`,
    ...(p.totalPlaytimeHours >= 1 ? [`${count(Math.round(p.totalPlaytimeHours), "hour")} played`] : []),
  ].join(", ");
  const games =
    facts.length > 0
      ? facts.map((f) => ({ appid: f.appid, name: f.name, weight: 1, label: f.big, says: f.says, grey: f.grey }))
      : p.topValueGames.slice(0, 5).map((g) => ({
          appid: g.appid,
          name: g.name,
          weight: g.rawPrice,
          label: formatMoney(g.rawPrice, symbol),
        }));
  return {
    card: { type: "profile", name: p.personaName, avatarUrl: p.avatarUrl, big: title ?? worth, line, games },
    words: [
      ...(title ? [`${p.personaName}: ${title}`, line] : [`${p.personaName}: ${worth} ${line}`]),
      ...(p.steamLevel !== null ? [`Steam level ${p.steamLevel}`] : []),
      ...(facts.length > 0 ? facts.map((f) => `${f.big} ${f.says}`) : games.map((g) => `${g.name}: ${g.label}`)),
    ].join("\n"),
  };
}

export interface WrappedGame {
  appid: number;
  name: string;
  playtimeHours: number;
}

export interface PlayerWrapped {
  year: number;
  personaName: string;
  profileUrl: string;
  avatarUrl: string;
  totalGames: number;
  totalLifetimeHours: number;
  spotlightGames: WrappedGame[];
  achievements: {
    scannedGames: number;
    totalUnlockedInYear: number;
    /** January to December. */
    monthlyUnlocks: number[];
    rarestAchievement: { appid: number; gameName: string; name: string; globalPercent: number } | null;
  } | null;
}

export interface FamilyWrapped {
  year: number;
  familyName: string;
  combinedLifetimeHours: number;
  uniqueCatalogGames: number;
  memberStandings: Array<{ name: string; avatarUrl: string; lifetimeHours: number }>;
}

const wholeHours = (hours: number) => count(Math.round(hours), "hour");

/**
 * One player's year. Steam only gives hours for all years together and doesn't say when others last
 * played, so the year itself is told in achievements.
 */
export function playerWrappedCard(w: PlayerWrapped): Drawn {
  const won = w.achievements;
  const unlocked = won?.totalUnlockedInYear ?? 0;
  const most = Math.max(0, ...(won?.monthlyUnlocks ?? []));
  const month = MONTHS[won?.monthlyUnlocks.indexOf(most) ?? -1];
  const big = unlocked > 0 ? `${count(unlocked, "achievement")} in ${w.year}` : `Steam Wrapped ${w.year}`;
  const line =
    won && unlocked > 0
      ? `from ${count(won.scannedGames, "game")}${month && most < unlocked ? `, ${most.toLocaleString("en-US")} of them in ${month}` : ""}`
      : [
          count(w.totalGames, "game"),
          ...(w.totalLifetimeHours >= 1 ? [`${wholeHours(w.totalLifetimeHours)} played in all years`] : []),
        ].join(", ");

  const rare = won?.rarestAchievement;
  const played = w.spotlightGames
    .filter((g) => g.playtimeHours >= 1 && g.appid !== rare?.appid)
    .sort((a, b) => b.playtimeHours - a.playtimeHours)
    .map((g) => ({
      appid: g.appid,
      name: g.name,
      weight: 1,
      label: wholeHours(g.playtimeHours),
      says: `in ${g.name}, all years`,
    }));
  const tiles = [
    ...played.slice(0, 1),
    ...(rare
      ? [
          {
            appid: rare.appid,
            name: rare.gameName,
            weight: 1,
            label: `${rare.globalPercent}%`,
            // Two lines is all there is room for.
            says: `of players have "${rare.name.length > 34 ? `${rare.name.slice(0, 32).trimEnd()}...` : rare.name}"`,
          },
        ]
      : []),
    ...played.slice(1),
  ].slice(0, 3);
  // With hidden hours there are still games to show.
  const games =
    tiles.length > 0
      ? tiles
      : w.spotlightGames.slice(0, 5).map((g) => ({ appid: g.appid, name: g.name, weight: 1, label: "" }));
  return {
    card: { type: "profile", name: w.personaName, avatarUrl: w.avatarUrl, big, line, games },
    words: [`${w.personaName}: ${big}`, line, ...tiles.map((t) => `${t.label} ${t.says}${t.appid === rare?.appid ? ` in ${t.name}` : ""}`)].join("\n"),
  };
}

/** Who in the family played the most. Someone who hides their hours on Steam still has a place. */
export function familyWrappedCard(w: FamilyWrapped, emblem: unknown): Drawn {
  const title = `${w.familyName} Wrapped ${w.year}`;
  const people = [...w.memberStandings]
    .sort((a, b) => b.lifetimeHours - a.lifetimeHours)
    .map((m) => ({
      name: m.name,
      avatarUrl: m.avatarUrl,
      weight: m.lifetimeHours,
      label: m.lifetimeHours >= 1 ? wholeHours(m.lifetimeHours) : "Hidden",
    }));
  const foot = `${wholeHours(w.combinedLifetimeHours)} in ${count(w.uniqueCatalogGames, "game")}, all years together`;
  return {
    card: { type: "wall", title, emblem, people, foot },
    words: [title, ...people.map((p) => `${p.name}: ${p.label}`), foot].join("\n"),
  };
}

const change = (now: number, before: number, text: (n: number) => string): string =>
  Math.round(now - before) === 0 ? "the same as" : `${now > before ? "up" : "down"} ${text(Math.abs(now - before))} since`;

export function monthlyCard(
  family: Pick<SavedFamilyData, "name" | "emblem">,
  latest: MonthlySnapshotRecord,
  before: MonthlySnapshotRecord | null,
  /** Pictures by Steam ID, when Steam answered. */
  faces: ReadonlyMap<string, string>
): Drawn {
  const symbol = STEAM_REGIONS[latest.region]?.symbol ?? "$";
  // Prices in another currency can't be compared.
  const compared = before && before.region === latest.region ? before : null;
  const people = latest.memberBreakdown.map((m) => ({
    name: m.name,
    avatarUrl: faces.get(m.steamId64) ?? "",
    totalRawValue: m.totalRawValue,
    totalGames: m.totalGames,
  }));
  const title = `${family.name} in ${plainDate(latest.snapshotMonth.slice(0, 7))}`;
  const total = `${count(latest.uniqueGamesCount, "game")} worth ${wholeMoney(latest.uniqueCatalogValue, symbol)}`;
  const foot = compared
    ? `${total}, ${change(latest.uniqueCatalogValue, compared.uniqueCatalogValue, (n) => wholeMoney(n, symbol))} ${plainDate(compared.snapshotMonth.slice(0, 7))}`
    : total;
  return {
    card: { type: "wall", title, emblem: family.emblem, people: wallPeople(people, symbol), foot },
    words: [
      title,
      foot,
      ...byValue(people).map((p) => `${p.name}: ${wholeMoney(p.totalRawValue, symbol)}, ${count(p.totalGames, "game")}`),
    ].join("\n"),
  };
}

export const boardNumber = (value: number, metric: BoardMetric): string => {
  const whole = Math.round(value).toLocaleString("en-US");
  return metric === "value" ? `$${whole}` : metric === "games" ? `${whole} games` : `${whole} hours`;
};

const sorted = (entries: readonly BoardEntry[], metric: BoardMetric) =>
  [...entries].sort((a, b) => a.rank[metric] - b.rank[metric] || a.name.localeCompare(b.name));

const boardRow = (entry: BoardEntry, metric: BoardMetric, longest: number, faces: boolean): CardRow => ({
  rank: entry.rank[metric],
  name: entry.name,
  value: boardNumber(entry[metric], metric),
  art: entry.topGame?.image,
  size: longest > 0 ? entry[metric] / longest : 1,
  ...(entry.emblem ? { emblem: entry.emblem } : {}),
  ...(faces && entry.avatarUrl ? { face: entry.avatarUrl } : {}),
  ...(faces && entry.mine ? { mine: true } : {}),
});

/** The top four. Null when nobody has been counted yet. */
export function leaderboardCard(boards: Boards, kind: "players" | "families", metric: BoardMetric): Drawn | null {
  const board = boards[kind];
  const [first, ...rest] = sorted(board.entries, metric).slice(0, 4);
  if (!first) return null;
  const line = `${first.name} is number 1 of ${board.total}`;
  const big = boardNumber(first[metric], metric);
  return {
    card: {
      type: "rows",
      top: { line, big, art: first.topGame?.image, ...(first.emblem ? { emblem: first.emblem } : {}) },
      rows: rest.map((e) => boardRow(e, metric, rest[0][metric], false)),
    },
    words: [`${line}: ${big}`, ...rest.map((e) => `${e.rank[metric]}. ${e.name}: ${boardNumber(e[metric], metric)}`)].join("\n"),
  };
}

/** Someone's own place with the people around them. Null when they aren't on the board. */
export function placeCard(boards: Boards, metric: BoardMetric): Drawn | null {
  const entries = sorted(boards.players.entries, metric);
  const at = entries.findIndex((e) => e.mine);
  if (at < 0) return null;
  const me = entries[at];
  const from = Math.max(0, Math.min(at - 2, entries.length - 5));
  const shown = entries.slice(from, from + 5);
  // The next one who has more: people with the same number share a place.
  const above = entries.slice(0, at).reverse().find((e) => e.rank[metric] < me.rank[metric]);
  const title = `You're ${ordinal(me.rank[metric])} of ${boards.players.total}`;
  const gap = above && Math.floor(above[metric] - me[metric]) + 1;
  const foot = above && gap ? `${boardNumber(gap, metric)} more to pass ${above.name}` : "Nobody is above you";
  return {
    card: {
      type: "rows",
      title,
      rows: shown.map((e) => boardRow(e, metric, shown[0][metric], true)),
      foot,
    },
    words: `${title}. ${foot}.`,
  };
}

const symbolOf = (currency: string): string =>
  Object.values(STEAM_REGIONS).find((r) => r.currency === currency)?.symbol ?? `${currency} `;

const price = (cents: number, currency: string): string =>
  currency === "JPY" ? wholeMoney(cents / 100, "¥") : formatMoney(cents / 100, symbolOf(currency));

/** How long a bought game stays on the picture. */
const SHOW_BOUGHT_MS = 7 * 86_400_000;

/** What is left to buy. Null when it is nothing. */
export function owesCard(family: Pick<SavedFamilyData, "name" | "emblem">, receipt: Receipt, now = Date.now()): Drawn | null {
  const owed = receipt.purchases.filter((p) => p.status === "owed");
  if (owed.length === 0) return null;
  const bought = receipt.purchases.filter(
    (p) => p.status === "bought" && now - Date.parse(p.createdAt) < SHOW_BOUGHT_MS
  );
  const totals = new Map<string, number>();
  for (const p of owed) totals.set(p.currency, (totals.get(p.currency) ?? 0) + p.priceCents);
  const left = `${[...totals].map(([currency, cents]) => price(cents, currency)).join(" and ")} to go`;
  const shown = [...owed.slice(0, 5), ...bought.slice(0, Math.max(0, 4 - owed.length))];
  const more = owed.length - Math.min(owed.length, 5);
  const row = (p: Purchase): CardRow => ({
    face: (p.buyerSteamId64 && receipt.faces[p.buyerSteamId64]) || undefined,
    name: p.buyerName,
    line: p.name,
    value: p.status === "bought" ? "Bought" : price(p.priceCents, p.currency),
    appid: p.appid,
    done: p.status === "bought",
  });
  return {
    card: {
      type: "rows",
      title: "Still to buy",
      emblem: family.emblem,
      rows: shown.map(row),
      foot: more > 0 ? `${count(more, "more game")}, ${left}` : left,
    },
    words: [
      `Still to buy in ${family.name}`,
      ...owed.map((p) => `${p.buyerName}: ${p.name}, ${price(p.priceCents, p.currency)}`),
      left,
    ].join("\n"),
  };
}

/** What to tell someone who pressed "I bought mine". */
export function boughtText(receipt: Receipt, steamId64: string): string {
  if (receipt.ticked.length > 0) return `Ticked off: ${list(receipt.ticked)}. Thanks!`;
  const mine = receipt.purchases.filter((p) => p.status === "owed" && p.buyerSteamId64 === steamId64);
  if (mine.length === 0) return "You have nothing left to buy.";
  if (mine.some((p) => p.check === "private")) {
    return "Your game list on Steam is private, so SteamFT can't see it. Ask the owner of your family to tick it off on the site.";
  }
  return `Steam doesn't show ${list(mine.map((p) => p.name))} in your library yet. That can take a few minutes after buying.`;
}

export function kosCard(family: Pick<SavedFamilyData, "name">, people: readonly Person[], symbol: string): Drawn | null {
  const next = buysNext(people);
  if (!next) return null;
  const gap = `${wholeMoney(next.short, symbol)} short`;
  const line = `The average in ${family.name} is ${wholeMoney(next.average, symbol)}. Time to open the wallet.`;
  return {
    card: { type: "kos", name: next.person.name, avatarUrl: next.person.avatarUrl, gap, line },
    words: `Kill on sight: ${next.person.name}, ${gap}. ${line}`,
  };
}

export function swapCard(sim: SwapSimulationResult, faces: { out: string; in: string }, symbol: string): Drawn {
  const games = sim.uniqueGamesDelta;
  const value = sim.uniqueValueDelta;
  const amount = wholeMoney(Math.abs(value), symbol);
  const line = [
    games === 0
      ? "The family would have the same number of games."
      : `The family would have ${count(Math.abs(games), games > 0 ? "more game" : "fewer game", games > 0 ? "more games" : "fewer games")}.`,
    sim.removedSlotCooldown.slotUnlockDate && !sim.removedSlotCooldown.isSlotUnlocked
      ? `Steam keeps the seat locked until ${plainDate(sim.removedSlotCooldown.slotUnlockDate)}.`
      : "",
  ]
    .filter(Boolean)
    .join(" ");
  const big = Math.round(value) === 0 ? "Same value" : `${value > 0 ? "+" : "-"}${amount}`;
  return {
    card: {
      type: "swap",
      out: { name: sim.removedMemberName, avatarUrl: faces.out },
      in: { name: sim.addedMemberName, avatarUrl: faces.in },
      big,
      line,
    },
    words: `${sim.removedMemberName} out, ${sim.addedMemberName} in: ${big}. ${line}`,
  };
}

/** Who can leave their seat to someone else, and when. Soonest first. */
export function seatsCard(
  family: Pick<SavedFamilyData, "members" | "waitlist" | "emblem">,
  /** Pictures by member id, when Steam answered. */
  faces: ReadonlyMap<string, string>,
  now = new Date()
): Drawn {
  const seats = family.members
    .map((m) => {
      const seat = computeSlotCooldown(m.joinDate, now);
      const when = !seat.joinDate ? "No date" : seat.isSlotUnlocked ? "Now" : plainDate(seat.slotUnlockDate ?? "");
      return { name: m.name, face: faces.get(m.id), when, days: seat.joinDate ? (seat.daysUntilUnlock ?? 0) : Infinity };
    })
    .sort((a, b) => a.days - b.days);
  return {
    card: {
      type: "rows",
      title: "When seats open",
      emblem: family.emblem,
      rows: seats.map((s) => ({ face: s.face ?? "", art: s.face, name: s.name, value: s.when })),
    },
    words: ["When seats open", ...seats.map((s) => `${s.name}: ${s.when}`), waitingText(family)].join("\n"),
  };
}

export const waitingText = (family: Pick<SavedFamilyData, "waitlist">): string =>
  family.waitlist.length > 0
    ? `Waiting to join: ${list(family.waitlist.map((w) => w.name))}`
    : "Nobody is waiting to join.";

export interface CheckedGame {
  appid: number;
  name: string;
  headerImage: string;
  storeUrl: string;
  isFree: boolean;
  familySharingSupported: boolean;
  priceOverview: {
    discountPercent: number;
    initialFormatted: string;
    finalFormatted: string;
  } | null;
}

export function gameCard(
  game: CheckedGame,
  /** Null when we don't know the family of who asks. */
  owners: Array<{ name: string; avatarUrl: string }> | null
): Drawn {
  const cost = game.isFree ? "Free" : (game.priceOverview?.finalFormatted ?? "No price");
  const off = game.priceOverview?.discountPercent ?? 0;
  const names = owners?.map((o) => o.name) ?? [];
  const line = game.isFree
    ? "Free for everyone"
    : !game.familySharingSupported
      ? `Can't be shared in a family${names.length > 0 ? `. ${list(names)} ${names.length > 1 ? "have" : "has"} it` : ""}`
      : names.length > 0
        ? `${list(names)} already ${names.length > 1 ? "have" : "has"} it`
        : owners
          ? "Nobody in the family has it, and it can be shared"
          : "It can be shared in a family";
  return {
    card: {
      type: "game",
      appid: game.appid,
      art: game.headerImage,
      name: game.name,
      price: cost,
      ...(off > 0 && game.priceOverview ? { was: game.priceOverview.initialFormatted } : {}),
      line,
      faces: owners?.map((o) => o.avatarUrl).filter(Boolean) ?? [],
    },
    words: `${game.name}: ${cost}${off > 0 ? ` (${off}% off)` : ""}. ${line}.`,
  };
}
