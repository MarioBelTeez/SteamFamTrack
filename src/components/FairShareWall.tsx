"use client";

import { Skull } from "lucide-react";
import type { FairnessMemberStatus, MemberContribution } from "@/lib/types";

/** How deep each column's slanted top is cut. Neighbours differ; all rise to the right. */
const TILTS = ["-rotate-3", "-rotate-6", "-rotate-2", "-rotate-4", "-rotate-1", "-rotate-5"];
const TOP_CUTS = [26, 12, 20, 9, 24, 15];

const HATCH =
  "repeating-linear-gradient(-52deg, rgb(var(--bt-accent-rgb) / 0.75) 0 5px, transparent 5px 13px)";

const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-bt-red";

export function MemberFace({
  name,
  avatarUrl,
  className,
}: {
  name: string;
  avatarUrl: string;
  className: string;
}) {
  return avatarUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={avatarUrl} alt="" className={`shrink-0 object-cover ${className}`} />
  ) : (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center bg-bt-elevated font-display text-white ${className}`}
    >
      {name.slice(0, 2).toUpperCase()}
    </span>
  );
}

interface FairShareWallProps {
  members: MemberContribution[];
  fairness: Map<string, FairnessMemberStatus>;
  average: number;
  selectedId: string | null;
  onSelect: (memberId: string) => void;
  /** Money with no needless cents, for tight spots. */
  shortMoney: (value: number) => string;
  /** "$100 short", "$60 over" or "Even". */
  gapText: (delta: number) => string;
}

/**
 * Everyone's library measured against an equal share: a wall of columns on a wide screen,
 * lying bars on a phone. What someone is missing is drawn as a hatched gap up to the line.
 */
export function FairShareWall({
  members,
  fairness,
  average,
  selectedId,
  onSelect,
  shortMoney,
  gapText,
}: FairShareWallProps) {
  const ceiling = Math.max(average, ...members.map((m) => m.totalRawValue), 1);
  const line = (average / ceiling) * 100;

  const people = members.map((member, index) => {
    const status = fairness.get(member.memberId);
    const delta = status?.deltaFromAverageValue ?? 0;
    const height = Math.max((member.totalRawValue / ceiling) * 100, 1.5);
    return {
      member,
      delta,
      height,
      isShort: delta < -0.005 && height < line,
      isNext: status?.isUpNext ?? false,
      // The skull marks anyone who is behind and holds under 15% of the family's value.
      skull: delta < -0.005 && member.sharePercent < 15,
      cut: TOP_CUTS[index % TOP_CUTS.length],
      tilt: TILTS[index % TILTS.length],
      // A very short column has no room for its amount, so it goes under the name.
      fits: height >= 15,
    };
  });

  // White carries the family, bright red buys next, dark red is everyone in between.
  const barColor = (isNext: boolean, delta: number) =>
    isNext
      ? "bg-bt-red text-bt-on-accent"
      : delta < -0.005
        ? "bg-[color-mix(in_srgb,var(--bt-red)_48%,var(--bt-bg))] text-bt-ink"
        : "bg-bt-ink text-bt-bg";

  return (
    <>
      <p className="sr-only max-md:hidden">An equal share is {shortMoney(average)} each.</p>
      <div className="relative max-md:hidden">
        <div
          className="grid gap-x-3 pl-28 lg:gap-x-5"
          style={{ gridTemplateColumns: `repeat(${people.length}, minmax(0, 1fr))` }}
        >
          {people.map(({ member, delta, height, isShort, isNext, skull, cut, tilt, fits }) => (
            <button
              key={member.memberId}
              type="button"
              onClick={() => onSelect(member.memberId)}
              aria-pressed={selectedId === member.memberId}
              className={`group cursor-pointer text-left ${focus}`}
            >
              <span aria-hidden="true" className="relative mt-24 block h-[300px] xl:mt-28 xl:h-[380px]">
                {isShort && (
                  <span
                    className="absolute inset-x-0 bottom-0"
                    style={{ height: `${line}%`, backgroundImage: HATCH }}
                  />
                )}
                {/* They stand on their own column: its slanted top hides the bottom of the picture. */}
                <span
                  className="absolute inset-x-0 z-10 flex justify-center transition-[bottom,translate] duration-300 group-hover:-translate-y-3"
                  style={{ bottom: `calc(${height}% - ${cut}px)` }}
                >
                  <MemberFace
                    name={member.name}
                    avatarUrl={member.avatarUrl}
                    className={`h-24 w-24 border-4 border-bt-bg text-4xl xl:h-28 xl:w-28 ${tilt} ${
                      selectedId === member.memberId || isNext
                        ? "shadow-[7px_7px_0_var(--bt-red)]"
                        : "shadow-[7px_7px_0_rgb(var(--bt-accent-rgb)/0.35)]"
                    }`}
                  />
                </span>
                <span
                  className={`absolute inset-x-0 bottom-0 z-20 flex items-end transition-[height] duration-300 ${barColor(isNext, delta)}`}
                  style={{
                    height: `${height}%`,
                    clipPath: `polygon(0 min(${cut}px, 60%), 100% 0, 100% 100%, 0 100%)`,
                  }}
                >
                  {fits && (
                    <span className="px-3 pb-1 xl:px-4">
                      {height > 60 && (
                        <span className="block font-condensed text-lg font-bold leading-tight xl:text-2xl xl:leading-none">
                          {Math.round(member.sharePercent)}% of the family
                        </span>
                      )}
                      <span
                        className={`block font-display leading-none tabular-nums ${
                          height > 60
                            ? "text-5xl xl:text-7xl"
                            : height < 24
                              ? "text-3xl xl:text-4xl"
                              : "text-4xl xl:text-6xl"
                        }`}
                      >
                        {shortMoney(member.totalRawValue)}
                      </span>
                    </span>
                  )}
                </span>
              </span>

              <span
                className={`block border-t-4 pt-3 ${
                  selectedId === member.memberId ? "border-bt-red" : "border-bt-border"
                }`}
              >
                <span className="block truncate font-condensed text-2xl font-bold leading-tight text-white">
                  {member.name}
                </span>
                <span className={fits ? "sr-only" : "block font-sans text-base tabular-nums text-bt-muted"}>
                  {shortMoney(member.totalRawValue)}
                </span>
              </span>
              <span
                className={`mt-0.5 flex items-center gap-2 font-condensed text-xl font-bold tabular-nums ${
                  isNext ? "text-bt-red" : "text-bt-muted"
                }`}
              >
                {gapText(delta)}
                {skull && <Skull aria-hidden="true" className="h-5 w-5 shrink-0 text-bt-red" />}
                {skull && <span className="sr-only">, under 15% of the family</span>}
              </span>
            </button>
          ))}
        </div>

        {/* The equal share, drawn across every column */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-24 z-[5] h-[300px] xl:top-28 xl:h-[380px]">
          <div className="absolute inset-x-0" style={{ bottom: `${line}%` }}>
            <div className="h-[3px] w-full bg-bt-red shadow-[0_0_0_2px_var(--bt-bg)]" />
            <p className="absolute left-0 top-2 w-24 font-condensed text-lg font-bold leading-tight text-white">
              Equal share
              <span className="block tabular-nums">{shortMoney(average)}</span>
            </p>
          </div>
        </div>
      </div>

      <div className="md:hidden">
        <p className="mb-4 font-sans text-base text-bt-muted">
          The red mark is an equal share:{" "}
          <strong className="font-semibold tabular-nums text-white">{shortMoney(average)}</strong> each.
        </p>
        <ul className="space-y-1">
          {people.map(({ member, delta, height, isShort, isNext, skull, tilt }) => (
            <li key={member.memberId}>
              <button
                type="button"
                onClick={() => onSelect(member.memberId)}
                aria-pressed={selectedId === member.memberId}
                className={`w-full cursor-pointer border-l-4 py-2.5 pl-3 text-left ${
                  selectedId === member.memberId ? "border-bt-red bg-bt-surface" : "border-transparent"
                } ${focus}`}
              >
                <span className="flex items-center justify-between gap-3">
                  <MemberFace
                    name={member.name}
                    avatarUrl={member.avatarUrl}
                    className={`h-12 w-12 text-xl ${tilt}`}
                  />
                  <span className="min-w-0 flex-1 truncate font-condensed text-xl font-bold leading-tight text-white">
                    {member.name}
                  </span>
                  <span
                    className={`shrink-0 font-condensed text-lg font-bold tabular-nums ${
                      isNext ? "text-bt-red" : "text-bt-muted"
                    }`}
                  >
                    {gapText(delta)}
                    {skull && <Skull aria-hidden="true" className="ml-1.5 inline h-5 w-5 align-[-3px] text-bt-red" />}
                    {skull && <span className="sr-only">, under 15% of the family</span>}
                  </span>
                </span>
                <span aria-hidden="true" className="relative mt-2.5 block h-10">
                  {isShort && (
                    <span
                      className="absolute inset-y-0 left-0"
                      style={{ width: `${line}%`, backgroundImage: HATCH }}
                    />
                  )}
                  <span
                    className={`absolute inset-y-0 left-0 ${barColor(isNext, delta)}`}
                    style={{
                      width: `${height}%`,
                      clipPath: "polygon(0 0, 100% 0, calc(100% - min(12px, 50%)) 100%, 0 100%)",
                    }}
                  >
                    {height >= 24 && (
                      <span className="block pl-3 pt-1 font-display text-3xl leading-9 tabular-nums">
                        {shortMoney(member.totalRawValue)}
                      </span>
                    )}
                  </span>
                  {height < 24 && (
                    <span
                      className="absolute pl-3 pt-1 font-display text-3xl leading-9 tabular-nums text-white"
                      style={{ left: `${Math.max(line, height)}%` }}
                    >
                      {shortMoney(member.totalRawValue)}
                    </span>
                  )}
                  <span className="absolute -inset-y-1 w-[3px] bg-bt-red" style={{ left: `calc(${line}% - 1.5px)` }} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      {people.some((p) => p.skull) && (
        <p className="mt-5 flex items-center gap-2 font-sans text-base text-bt-muted">
          <Skull aria-hidden="true" className="h-5 w-5 shrink-0 text-bt-red" />
          Under 15% of the family
        </p>
      )}
    </>
  );
}
