"use client";

import { useMemo } from "react";
import { MemberFace } from "@/components/FairShareWall";
import { GameCover, useStoreFacts } from "@/components/games/GameShelves";
import {
  trophyRows,
  trophyStat,
  type FamilyAchievement,
  type MemberTrophySummary,
  type TrophyGame,
} from "@/lib/leaderboard";
import { TROPHY_REASON } from "@/lib/use-family-trophies";

const SPAN: Record<number, string> = {
  2: "lg:col-span-2",
  3: "lg:col-span-3",
  4: "lg:col-span-4",
  6: "lg:col-span-6",
};

/** "Jordan and Sam have the most, with 3 each." */
function mostTrophies(counts: MemberTrophySummary[]): string | null {
  const most = Math.max(0, ...counts.map((c) => c.trophies.length));
  if (most === 0) return null;
  const names = counts.filter((c) => c.trophies.length === most).map((c) => c.name);
  if (names.length === 1) return `${names[0]} has the most, with ${most}.`;
  if (names.length > 3) return `${names.length} people share the lead, with ${most} each.`;
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)} have the most, with ${most} each.`;
}

function Chaser({ ach }: { ach: FamilyAchievement }) {
  if (!ach.winner || !ach.runnerUp) return null;
  const first = trophyStat(ach.id, ach.winner);
  const second = trophyStat(ach.id, ach.runnerUp);
  const stat = [second.value, second.unit].filter(Boolean).join(" ");
  return (
    <p className="mt-2 break-words font-sans text-base leading-snug text-bt-muted">
      {first.value === second.value
        ? `Level with ${ach.runnerUp.name}`
        : `${ach.runnerUp.name} is next with ${stat}`}
      {ach.runnerUp.game ? `, ${ach.runnerUp.game.name}` : ""}
    </p>
  );
}

function BigNumber({ ach, className }: { ach: FamilyAchievement; className: string }) {
  if (!ach.winner) {
    return <p className="mt-4 font-display text-4xl leading-none text-bt-muted">Nobody yet</p>;
  }
  const { value, unit } = trophyStat(ach.id, ach.winner);
  return (
    <p className="mt-3 flex flex-wrap items-baseline gap-x-2 text-white">
      <span className={`font-display leading-[0.9] tabular-nums ${className}`}>{value}</span>
      {unit && <span className="font-condensed text-xl font-bold">{unit}</span>}
    </p>
  );
}

function Winner({ name, avatarUrl }: { name: string; avatarUrl: string }) {
  return (
    <p className="mt-3 flex items-center gap-3 font-condensed text-xl font-bold leading-tight text-white">
      <MemberFace name={name} avatarUrl={avatarUrl} className="h-9 w-9 text-lg" />
      <span className="min-w-0 break-words">{name}</span>
    </p>
  );
}

/** A trophy won with one game: the box leans out of the card. */
function GameTrophy({
  ach,
  cover,
  loading,
  span,
}: {
  ach: FamilyAchievement;
  cover: string;
  loading: boolean;
  span: number;
}) {
  const winner = ach.winner;
  const game = winner?.game;
  if (!winner || !game) return null;
  return (
    <li
      className={`flex min-w-0 items-center gap-8 bg-bt-elevated py-6 pl-7 pr-6 max-lg:gap-5 max-lg:py-5 max-lg:pl-4 max-lg:pr-4 ${SPAN[span]}`}
    >
      <GameCover
        key={`${cover}-${loading}`}
        cover={cover}
        headerImage={loading ? "" : game.headerImage}
        className={`w-44 shrink-0 shadow-[8px_8px_0_var(--bt-red)] max-lg:w-28 max-lg:shadow-[5px_5px_0_var(--bt-red)] xl:-my-16 xl:w-64 2xl:w-72 ${
          ach.id === "crown-jewel" ? "-rotate-3" : "-rotate-1"
        }`}
      />
      <div className="min-w-0 flex-1">
        <h4 className="font-display text-4xl leading-none text-white 2xl:text-5xl">{ach.title}</h4>
        <p className="mt-1 font-sans text-base leading-snug text-bt-muted">
          {TROPHY_REASON[ach.id] ?? ach.subtitle}
        </p>
        <BigNumber ach={ach} className="text-[clamp(3rem,5vw,6rem)]" />
        <p className="mt-1 break-words font-condensed text-2xl font-bold leading-tight text-white max-lg:text-xl">
          {game.name}
        </p>
        <Winner name={winner.name} avatarUrl={winner.avatarUrl} />
        <Chaser ach={ach} />
      </div>
    </li>
  );
}

/** Every other trophy: the winner's games in slanted slices, and the winner small below. */
function PersonTrophy({
  ach,
  span,
  boxes,
  coverOf,
  loading,
}: {
  ach: FamilyAchievement;
  span: number;
  boxes: TrophyGame[];
  coverOf: (appid: number) => string;
  loading: boolean;
}) {
  const big = span > 2;
  const winner = ach.winner;
  const shown = boxes.slice(0, big ? 3 : 1);
  return (
    <li
      className={`flex min-w-0 bg-bt-elevated max-lg:min-h-48 ${big ? "min-h-64" : "min-h-60"} ${SPAN[span]}`}
    >
      {shown.length > 0 && (
        <span aria-hidden="true" className="flex shrink-0">
          {shown.map((game, i) => (
            <span
              key={game.appid}
              title={game.name}
              className={`relative w-32 [clip-path:polygon(20px_0,100%_0,calc(100%_-_20px)_100%,0_100%)] first:[clip-path:polygon(0_0,100%_0,calc(100%_-_20px)_100%,0_100%)] ${
                i > 0 ? "-ml-4 max-lg:hidden" : ""
              } ${big ? "lg:w-36 xl:w-48" : "lg:w-28 xl:w-40"}`}
            >
              <GameCover
                key={`${coverOf(game.appid)}-${loading}`}
                cover={coverOf(game.appid)}
                headerImage={loading ? "" : game.headerImage}
                className="absolute inset-0 aspect-auto!"
              />
            </span>
          ))}
        </span>
      )}
      <div className={`min-w-0 flex-1 self-center py-5 pr-5 ${shown.length > 0 ? "pl-4" : "pl-6"}`}>
        <h4
          className={`font-display leading-none text-white ${big ? "text-5xl max-lg:text-3xl" : "text-3xl"}`}
        >
          {ach.title}
        </h4>
        <p className="mt-1 font-sans text-base leading-snug text-bt-muted">
          {TROPHY_REASON[ach.id] ?? ach.subtitle}
        </p>
        <BigNumber
          ach={ach}
          className={big ? "text-[clamp(3rem,5vw,6rem)]" : "text-5xl 2xl:text-6xl"}
        />
        {winner && <Winner name={winner.name} avatarUrl={winner.avatarUrl} />}
        <Chaser ach={ach} />
      </div>
    </li>
  );
}

/** The trophies as cards of different sizes, the ones won with a single game first. */
export function TrophyWall({
  achievements,
  trophyCounts,
  boxes,
}: {
  achievements: FamilyAchievement[];
  trophyCounts: MemberTrophySummary[];
  /** Games to picture on each trophy, by trophy id. */
  boxes: Map<string, TrophyGame[]>;
}) {
  const appids = useMemo(
    () => [
      ...new Set([
        ...achievements.flatMap((a) => a.winner?.game?.appid ?? []),
        ...[...boxes.values()].flat().map((g) => g.appid),
      ]),
    ],
    [achievements, boxes]
  );
  const facts = useStoreFacts(appids, appids.length > 0);
  const coverOf = (appid: number) =>
    facts instanceof Map ? (facts.get(appid)?.cover ?? "") : "";

  if (achievements.length === 0) {
    return (
      <p className="border-l-4 border-bt-red bg-bt-surface px-6 py-5 font-sans text-lg text-bt-muted">
        No trophies of this kind yet.
      </p>
    );
  }

  const withGame = achievements.filter((a) => a.winner?.game);
  const others = achievements.filter((a) => !a.winner?.game);
  const spans = trophyRows(others.length);
  const most = mostTrophies(trophyCounts);

  return (
    <>
      {most && <p className="font-sans text-lg text-bt-muted">{most}</p>}
      {withGame.length > 0 && (
        <ul className="mt-6 grid gap-4 max-lg:gap-3 lg:grid-cols-6 xl:mb-16 xl:mt-16">
          {withGame.map((ach) => (
            <GameTrophy
              key={ach.id}
              ach={ach}
              loading={facts === null}
              cover={coverOf(ach.winner?.game?.appid ?? 0)}
              span={withGame.length === 1 ? 6 : 3}
            />
          ))}
        </ul>
      )}
      {others.length > 0 && (
        <ul className="mt-4 grid gap-4 max-lg:mt-3 max-lg:gap-3 lg:grid-cols-6">
          {others.map((ach, i) => (
            <PersonTrophy
              key={ach.id}
              ach={ach}
              span={spans[i]}
              boxes={boxes.get(ach.id) ?? []}
              coverOf={coverOf}
              loading={facts === null}
            />
          ))}
        </ul>
      )}
    </>
  );
}
