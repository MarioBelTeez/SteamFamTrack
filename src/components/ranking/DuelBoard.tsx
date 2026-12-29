"use client";

import { useState } from "react";
import { MemberFace } from "@/components/FairShareWall";
import { duelScore, type LeaderboardSortKey, type PowerRankingEntry } from "@/lib/leaderboard";

const ROUNDS: Array<{ label: string; key: LeaderboardSortKey }> = [
  { label: "Power", key: "powerScore" },
  { label: "Value", key: "totalRawValue" },
  { label: "Games", key: "totalGames" },
  { label: "Only theirs", key: "exclusiveGames" },
  { label: "Average game", key: "avgGameValue" },
  { label: "Part only theirs", key: "exclusivityPct" },
];

const entryKey = (entry: PowerRankingEntry) => `${entry.role}-${entry.memberId}`;

/** Two people, six rounds. Pick anyone on either side. */
export function DuelBoard({
  rankings,
  cell,
}: {
  rankings: PowerRankingEntry[];
  cell: (entry: PowerRankingEntry, key: LeaderboardSortKey) => string;
}) {
  const [picked, setPicked] = useState<[string, string]>(["", ""]);
  const left = rankings.find((r) => entryKey(r) === picked[0]) ?? rankings[0];
  const right =
    rankings.find((r) => entryKey(r) === picked[1] && r !== left) ??
    rankings.find((r) => r !== left);
  if (!left || !right) return null;

  // Picking the person on the other side swaps the two.
  const pick = (side: 0 | 1, key: string) => {
    const now: [string, string] = [entryKey(left), entryKey(right)];
    const other = side === 0 ? 1 : 0;
    if (now[other] === key) now[other] = now[side];
    now[side] = key;
    setPicked(now);
  };

  const rounds = ROUNDS.map(({ label, key }) => ({
    label,
    a: left[key] ?? 0,
    b: right[key] ?? 0,
    textA: cell(left, key),
    textB: cell(right, key),
  }));
  const score = duelScore(rounds);

  const fighter = (side: 0 | 1, entry: PowerRankingEntry) => (
    <>
      <span
        className={`block aspect-square overflow-hidden lg:aspect-[4/3] ${
          side === 0
            ? "[clip-path:polygon(0_0,100%_0,88%_100%,0_100%)]"
            : "[clip-path:polygon(12%_0,100%_0,100%_100%,0_100%)]"
        }`}
      >
        <MemberFace
          name={entry.name}
          avatarUrl={entry.avatarUrl}
          className="h-full w-full text-[clamp(4rem,12vw,12rem)]"
        />
      </span>
      <select
        aria-label={side === 0 ? "First player" : "Second player"}
        value={entryKey(entry)}
        onChange={(e) => pick(side, e.target.value)}
        className={`mt-3 min-h-14 w-full min-w-0 cursor-pointer truncate border-b-4 border-bt-red bg-bt-bg pb-1 font-display text-[clamp(1.75rem,3.6vw,4rem)]! leading-none text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-bt-red ${
          side === 1 ? "text-right [text-align-last:right]" : ""
        }`}
      >
        {rankings.map((r) => (
          <option key={entryKey(r)} value={entryKey(r)} className="font-sans text-base">
            {r.name}
            {r.role === "WAITLIST" ? " (waitlist)" : ""}
          </option>
        ))}
      </select>
    </>
  );

  return (
    <section aria-labelledby="duel-title">
      <h3
        id="duel-title"
        className="mb-6 font-display text-5xl leading-none text-white max-lg:mb-4 max-lg:text-4xl"
      >
        One on one
      </h3>
      <div className="grid grid-cols-2 items-start gap-x-3 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(14rem,24rem)_minmax(0,1fr)] lg:gap-x-6">
        <div className="relative min-w-0">
          {fighter(0, left)}
          <span
            aria-hidden="true"
            className="absolute right-0 top-[24%] z-10 translate-x-1/2 -rotate-6 bg-bt-red px-2.5 pt-1 font-display text-4xl leading-none text-bt-on-accent lg:hidden"
          >
            VS
          </span>
        </div>
        <div className="min-w-0 lg:order-3">{fighter(1, right)}</div>
        <div aria-live="polite" className="text-center max-lg:col-span-2 lg:order-2 lg:self-center">
          <p
            aria-hidden="true"
            className="mx-auto w-fit -rotate-6 bg-bt-red px-4 pt-1.5 font-display text-6xl leading-none text-bt-on-accent max-lg:hidden"
          >
            VS
          </p>
          <p className="font-display text-[clamp(5rem,9vw,11rem)] leading-[0.85] tabular-nums text-white lg:mt-6">
            <span className={score.a < score.b ? "text-bt-muted" : ""}>{score.a}</span>
            <span className="mx-[0.25em] text-[0.45em] text-bt-muted">to</span>
            <span className={score.b < score.a ? "text-bt-muted" : ""}>{score.b}</span>
          </p>
          <p className="mt-3 break-words font-condensed text-2xl font-bold leading-tight text-white">
            {score.a === score.b
              ? "Dead even"
              : `${score.a > score.b ? left.name : right.name} wins`}
          </p>
          {score.draws > 0 && (
            <p className="mt-1 font-sans text-base text-bt-muted">
              {score.draws} {score.draws === 1 ? "round is" : "rounds are"} a draw
            </p>
          )}
        </div>
      </div>
      <dl className="mt-10 space-y-5 max-lg:mt-8">
        {rounds.map(({ label, a, b, textA, textB }) => {
          const split = a + b > 0 ? (a / (a + b)) * 100 : 50;
          const wonA = textA !== textB && a > b;
          const wonB = textA !== textB && b > a;
          return (
            <div key={label}>
              <dt className="text-center font-condensed text-lg font-bold text-bt-muted">{label}</dt>
              <dd className="-mt-7 flex justify-between font-condensed text-2xl font-bold tabular-nums max-md:text-xl">
                <span className={wonB ? "text-bt-muted" : "text-white"}>{textA}</span>
                <span className={wonA ? "text-bt-muted" : "text-white"}>{textB}</span>
              </dd>
              <dd aria-hidden="true" className="mt-1.5 flex h-5 gap-1">
                <span
                  className={`-skew-x-[24deg] transition-[width] duration-300 ${wonA ? "bg-bt-red" : "bg-bt-dim"}`}
                  style={{ width: `${split}%` }}
                />
                <span className={`flex-1 -skew-x-[24deg] ${wonB ? "bg-bt-red" : "bg-bt-dim"}`} />
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}
