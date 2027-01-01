// What a Wrapped says, screen by screen. Steam only gives hours for all years together, so the
// year itself is told in achievements and every hour is called what it is.
import type { SteamRegion } from "./types";
import type { FamilyWrappedData, PlayerWrappedData } from "./wrapped";

export type WrappedData = FamilyWrappedData | PlayerWrappedData;

interface Base {
  /** The game behind it. */
  appid?: number;
  big: string;
  line: string;
}

export type Scene =
  | (Base & { kind: "cover"; faces: Array<{ name: string; avatarUrl: string }> })
  | (Base & { kind: "game"; tag: string; others: Array<{ appid: number; name: string; hours: string }> })
  | (Base & { kind: "won"; after: string; months: number[] })
  | (Base & { kind: "rare"; after: string })
  | (Base & { kind: "pile"; after: string; games: Array<{ appid: number; name: string }> })
  | (Base & { kind: "carry"; people: Array<{ name: string; avatarUrl: string; share: number }> });

/** Everything on the picture to share. */
export interface SharePicture {
  title: string;
  tag: string;
  line: string;
  appid?: number;
  /** A person's face, or a game. */
  bands: Array<{ avatarUrl?: string; appid?: number; name: string; weight: number; big: string; says: string }>;
}

const MONTHS = "January February March April May June July August September October November December".split(" ");
const SYMBOLS: Record<SteamRegion, string> = { ma: "$", us: "$", eu: "€", gb: "£", br: "R$", jp: "¥" };

export const isFamily = (data: WrappedData): data is FamilyWrappedData => "memberStandings" in data;

const number = (n: number) => Math.round(n).toLocaleString("en-US");
const count = (n: number, one: string) => `${number(n)} ${Math.round(n) === 1 ? one : `${one}s`}`;
const money = (value: number, region: SteamRegion) => `${SYMBOLS[region]}${number(value)}`;
const percent = (share: number) => `${share >= 1 ? Math.round(share) : share}%`;

/** Someone who hides their hours on Steam looks like they never opened anything. */
const hoursShown = (data: WrappedData): boolean =>
  isFamily(data)
    ? data.memberStandings.every((m) => m.lifetimeHours >= 1 || m.totalGames === 0)
    : data.totalLifetimeHours >= 1;

const hoursOf = (data: WrappedData) => (isFamily(data) ? data.combinedLifetimeHours : data.totalLifetimeHours);

const playedGames = (data: WrappedData) =>
  (isFamily(data)
    ? data.spotlightGames.map((g) => ({ appid: g.appid, name: g.name, hours: g.combinedLifetimeHours }))
    : data.spotlightGames.map((g) => ({ appid: g.appid, name: g.name, hours: g.playtimeHours }))
  ).filter((g) => g.hours >= 1);

function summary(data: WrappedData): string {
  const games = isFamily(data) ? data.uniqueCatalogGames : data.totalGames;
  const value = isFamily(data) ? data.uniqueCatalogValue : data.totalRawValue;
  const hours = hoursOf(data);
  return [
    `${count(games, "game")} worth ${money(value, data.region)}`,
    ...(hours >= 1 ? [`${count(hours, "hour")} played in all years`] : []),
  ].join(", ");
}

export function buildScenes(data: WrappedData): Scene[] {
  const family = isFamily(data);
  const games = playedGames(data);
  const top = games[0];
  const scenes: Scene[] = [
    {
      kind: "cover",
      // The most played one has the next screen for itself.
      appid: games[1]?.appid ?? top?.appid ?? data.spotlightGames[0]?.appid,
      big: family ? data.familyName : data.personaName,
      line: `${summary(data)}.`,
      faces: family ? data.memberAvatars : [{ name: data.personaName, avatarUrl: data.avatarUrl }],
    },
  ];

  if (top) {
    const share = Math.round((top.hours / Math.max(1, hoursOf(data))) * 100);
    scenes.push({
      kind: "game",
      appid: top.appid,
      big: top.name,
      tag: count(top.hours, "hour"),
      line:
        share >= 10
          ? `${share}% of all the hours ${family ? "this family ever played" : `${data.personaName} ever played`}.`
          : `Nothing else got more hours from ${family ? "this family" : data.personaName}, all years together.`,
      others: games.slice(1, 5).map((g) => ({ appid: g.appid, name: g.name, hours: count(g.hours, "hour") })),
    });
  }

  const won = data.achievements;
  if (won && won.totalUnlockedInYear > 0) {
    const most = Math.max(...won.monthlyUnlocks);
    const month = MONTHS[won.monthlyUnlocks.indexOf(most)];
    scenes.push({
      kind: "won",
      big: number(won.totalUnlockedInYear),
      after: `${won.totalUnlockedInYear === 1 ? "achievement" : "achievements"} in ${data.year}`,
      line: `${
        most < won.totalUnlockedInYear ? `${month} was the big one with ${number(most)}. ` : ""
      }Counted in ${won.scannedGames === 1 ? "the most played game" : `${won.scannedGames} of the most played games`}.`,
      months: won.monthlyUnlocks,
    });
    const rare = won.rarestAchievement;
    if (rare) {
      const who = "unlockedBy" in rare ? (rare as { unlockedBy: string }).unlockedBy : (data as PlayerWrappedData).personaName;
      scenes.push({
        kind: "rare",
        appid: rare.appid,
        big: `${rare.globalPercent}%`,
        after: `of players have "${rare.name}"`,
        line: `${who} got it in ${rare.gameName}.`,
      });
    }
  }

  const unopened = family ? data.unplayedPoolGames : data.unplayedGames;
  if (hoursShown(data) && unopened > 0 && data.valueSplit.unplayedValue >= 1) {
    const named = data.neverOpened.slice(0, 2).map((g) => g.name);
    scenes.push({
      kind: "pile",
      big: money(data.valueSplit.unplayedValue, data.region),
      after: family ? "never opened by anyone" : "never opened",
      line: `${count(unopened, "game")}${named.length > 0 ? `, like ${named.join(" and ")}` : ""}.${
        family && data.overlapValue >= 1
          ? ` Another ${money(data.overlapValue, data.region)} went on games someone here already had.`
          : ""
      }`,
      games: data.neverOpened.map((g) => ({ appid: g.appid, name: g.name })),
    });
  }

  if (family && data.mvpContributor && data.memberStandings.length > 1) {
    const mvp = data.mvpContributor;
    scenes.push({
      kind: "carry",
      big: `${mvp.name} carried`,
      line: `${count(mvp.exclusiveGames, "game")} nobody else here has, and ${percent(mvp.sharePercent)} of what the family's games are worth.`,
      people: data.memberStandings.map((m) => ({ name: m.name, avatarUrl: m.avatarUrl, share: m.sharePercent })),
    });
  }
  return scenes;
}

export function sharePicture(data: WrappedData): SharePicture {
  const games = playedGames(data);
  const appid = games[0]?.appid ?? data.spotlightGames[0]?.appid;
  const line = summary(data);
  if (isFamily(data)) {
    const mvp = data.mvpContributor;
    return {
      title: `${data.familyName} ${data.year}`,
      tag: mvp ? `${mvp.name} carried` : `Wrapped ${data.year}`,
      line,
      appid,
      bands: data.memberStandings.map((m) => ({
        avatarUrl: m.avatarUrl,
        name: m.name,
        weight: m.sharePercent,
        big: percent(m.sharePercent),
        says: m.name,
      })),
    };
  }
  const scenes = buildScenes(data);
  const won = scenes.find((s) => s.kind === "won");
  const rare = scenes.find((s) => s.kind === "rare");
  const pile = scenes.find((s) => s.kind === "pile");
  const unopened = data.neverOpened[0];
  const played = games.map((g) => ({
    appid: g.appid,
    name: g.name,
    weight: 1,
    big: count(g.hours, "hour"),
    says: `in ${g.name}, all years`,
  }));
  // The most played game is the big picture, so its hours go in the line there.
  const bands = [
    ...(rare?.appid ? [{ appid: rare.appid, name: rare.big, weight: 1, big: rare.big, says: rare.after }] : []),
    ...(pile && unopened
      ? [{ appid: unopened.appid, name: unopened.name, weight: 1, big: pile.big, says: `in games never opened, like ${unopened.name}` }]
      : []),
    ...played.slice(1),
  ].slice(0, 3);
  return {
    title: data.personaName,
    tag: won ? `${won.big} ${won.after}` : `Wrapped ${data.year}`,
    line: games[0]
      ? `${count(data.totalGames, "game")} worth ${money(data.totalRawValue, data.region)}, ${count(games[0].hours, "hour")} in ${games[0].name} alone`
      : line,
    appid,
    bands,
  };
}
