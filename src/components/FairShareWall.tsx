"use client";

import { Skull } from "lucide-react";
import type { FairnessMemberStatus, MemberContribution } from "@/lib/types";

/** How deep each column's slanted top is cut. Neighbours differ; all rise to the right. */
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
    };
  });

  const barColor = (isNext: boolean, delta: number) =>
    isNext ? "bg-bt-red" : delta < -0.005 ? "bg-bt-dim" : "bg-bt-ink";

  return (
    <>
      <p className="sr-only max-md:hidden">An equal share is {shortMoney(average)} each.</p>
      <div className="relative max-md:hidden">
        <div
          className="grid gap-x-3 pl-28 lg:gap-x-5"
          style={{ gridTemplateColumns: `repeat(${people.length}, minmax(0, 1fr))` }}
        >
          {people.map(({ member, delta, height, isShort, isNext, skull, cut }) => (
            <button
              key={member.memberId}
              type="button"
              onClick={() => onSelect(member.memberId)}
              aria-pressed={selectedId === member.memberId}
              className={`group cursor-pointer text-left ${focus}`}
            >
              <span aria-hidden="true" className="relative block h-[300px] xl:h-[380px]">
                {isShort && (
                  <span
                    className="absolute inset-x-0 bottom-0"
                    style={{ height: `${line}%`, backgroundImage: HATCH }}
                  />
                )}
                <span
                  className={`absolute inset-x-0 bottom-0 transition-[height,translate] duration-300 group-hover:-translate-y-1.5 ${barColor(isNext, delta)}`}
                  style={{
                    height: `${height}%`,
                    clipPath: `polygon(0 min(${cut}px, 60%), 100% 0, 100% 100%, 0 100%)`,
                  }}
                />
                {skull && (
                  <Skull className="absolute bottom-3 left-3 h-7 w-7 text-bt-bg" strokeWidth={2.25} />
                )}
              </span>

              <span
                className={`flex items-center gap-3 border-t-4 pt-3 ${
                  selectedId === member.memberId ? "border-bt-red" : "border-bt-border"
                }`}
              >
                <MemberFace
                  name={member.name}
                  avatarUrl={member.avatarUrl}
                  className="h-11 w-11 text-lg max-lg:hidden"
                />
                <span className="min-w-0">
                  <span className="block truncate font-condensed text-xl font-bold leading-tight text-white">
                    {member.name}
                  </span>
                  <span className="block truncate font-sans text-base tabular-nums text-bt-muted">
                    {shortMoney(member.totalRawValue)}
                  </span>
                </span>
              </span>
              <span
                className={`mt-1 block font-condensed text-lg font-bold tabular-nums ${
                  isNext ? "text-bt-red" : "text-bt-muted"
                }`}
              >
                {gapText(delta)}
                {skull && <span className="sr-only">, under 15% of the family</span>}
              </span>
            </button>
          ))}
        </div>

        {/* The equal share, drawn across every column */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[300px] xl:h-[380px]">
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
          {people.map(({ member, delta, height, isShort, isNext, skull }) => (
            <li key={member.memberId}>
              <button
                type="button"
                onClick={() => onSelect(member.memberId)}
                aria-pressed={selectedId === member.memberId}
                className={`w-full cursor-pointer border-l-4 py-2.5 pl-3 text-left ${
                  selectedId === member.memberId ? "border-bt-red bg-bt-surface" : "border-transparent"
                } ${focus}`}
              >
                <span className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate font-condensed text-xl font-bold leading-tight text-white">
                    {member.name}
                  </span>
                  <span
                    className={`shrink-0 font-condensed text-lg font-bold tabular-nums ${
                      isNext ? "text-bt-red" : "text-bt-muted"
                    }`}
                  >
                    {gapText(delta)}
                    {skull && <span className="sr-only">, under 15% of the family</span>}
                  </span>
                </span>
                <span aria-hidden="true" className="relative mt-2 block h-9">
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
                  />
                  <span className="absolute -inset-y-1 w-[3px] bg-bt-red" style={{ left: `calc(${line}% - 1.5px)` }} />
                  {skull && (
                    <Skull className="absolute left-2 top-1.5 h-6 w-6 text-bt-bg" strokeWidth={2.25} />
                  )}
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
