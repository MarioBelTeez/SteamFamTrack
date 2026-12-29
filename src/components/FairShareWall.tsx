"use client";

import { Crosshair, Skull } from "lucide-react";
import type { FairnessMemberStatus, MemberContribution } from "@/lib/types";

/** How far the cut between two slices leans, and half the gap it leaves. */
const LEAN = 34;
const GAP = 3;
/** The same cut on a phone, where the slices are stacked. */
const PHONE_LEAN = 14;
/** The red frame around whoever buys next. */
const FRAME = 7;

/** A page-coloured edge around the amounts, so they read on any picture in any theme. */
const EDGE = [[-3, 0], [3, 0], [0, -3], [0, 3], [-2, -2], [2, -2], [-2, 2], [2, 2]]
  .map(([x, y]) => `${x}px ${y}px 0 var(--bt-bg)`)
  .join(", ");
const moneyShadow = (carries: boolean) =>
  carries ? `${EDGE}, 8px 8px 0 var(--bt-red)` : `${EDGE}, 5px 5px 0 var(--bt-bg)`;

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

function SkullMark() {
  return (
    <>
      <Skull aria-hidden="true" className="h-5 w-5 shrink-0 text-bt-red" />
      <span className="sr-only">, under 15% of the family, </span>
    </>
  );
}

/** A scope locked on whoever buys next. Sits behind their name, centred on it. */
function Scope() {
  const ring = [18, 108, 198, 288].map((from) => {
    const at = (deg: number) => {
      const a = (deg * Math.PI) / 180;
      return `${(70 + 54 * Math.sin(a)).toFixed(2)} ${(70 - 54 * Math.cos(a)).toFixed(2)}`;
    };
    return `M${at(from)}A54 54 0 0 1 ${at(from + 54)}`;
  });
  const arcs = ring.join("");
  const ticks = "M70 0V28M70 112V140M12 70H22M118 70H128";
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 140 140"
      fill="none"
      className="pointer-events-none absolute left-1/2 top-1/2 h-[140px] w-[140px] max-w-none -translate-x-1/2 -translate-y-1/2"
    >
      {/* A page-coloured edge first, so the red reads on top of a picture too. */}
      {(["stroke-bt-bg", "stroke-bt-red"] as const).map((colour, layer) => (
        <g key={colour} className={colour} strokeWidth={layer === 0 ? 10 : 5}>
          <path
            d={arcs}
            className="origin-center transition-transform duration-300 ease-out group-hover:rotate-90 group-hover:scale-95 group-focus-visible:rotate-90 group-focus-visible:scale-95 motion-reduce:transition-none"
          />
          <path d={ticks} />
        </g>
      ))}
    </svg>
  );
}

/** The same lock on a phone, where the slices are too low for a ring: corners and side ticks. */
function TargetLock() {
  return (
    <span aria-hidden="true" className="pointer-events-none absolute -inset-1">
      {[
        "left-0 top-0 h-4 w-5 border-l-4 border-t-4",
        "right-0 top-0 h-4 w-5 border-r-4 border-t-4",
        "bottom-0 left-0 h-4 w-5 border-b-4 border-l-4",
        "bottom-0 right-0 h-4 w-5 border-b-4 border-r-4",
        "-left-1.5 top-1/2 w-3 -translate-y-1/2 border-t-4",
        "-right-1.5 top-1/2 w-3 -translate-y-1/2 border-t-4",
      ].map((place) => (
        <span key={place} className={`absolute border-bt-red ${place}`} />
      ))}
    </span>
  );
}

/** A picture cut to its slice. Whoever buys next gets a red frame that follows the cut. */
function SlicePicture({
  member,
  cut,
  framed,
  className,
}: {
  member: MemberContribution;
  cut: string;
  framed: boolean;
  className: string;
}) {
  return (
    <span className="absolute inset-0 block bg-bt-red" style={{ clipPath: cut }}>
      <span
        className="absolute block overflow-hidden"
        style={{ inset: framed ? FRAME : 0, clipPath: framed ? cut : undefined }}
      >
        <MemberFace
          name={member.name}
          avatarUrl={member.avatarUrl}
          className={`h-full w-full ${className}`}
        />
      </span>
    </span>
  );
}

/**
 * The whole family as one strip of pictures, cut into slices as wide as what each person
 * paid for. On a phone the slices are stacked, and taller means more.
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
  const total = members.reduce((sum, m) => sum + m.totalRawValue, 0);
  const slices = [...members]
    .sort((x, y) => y.totalRawValue - x.totalRawValue)
    .map((member, index) => {
      const status = fairness.get(member.memberId);
      const delta = status?.deltaFromAverageValue ?? 0;
      const isNext = status?.isUpNext ?? false;
      const carries = index === 0 && total > 0;
      const picked = selectedId === member.memberId;
      return {
        member,
        isNext,
        carries,
        picked,
        // Nobody has paid for anything yet: cut the strip evenly.
        share: total > 0 ? (member.totalRawValue / total) * 100 : 100 / members.length,
        money: shortMoney(member.totalRawValue),
        gap: gapText(delta),
        // The skull marks anyone who is behind and holds under 15% of the family's value.
        skull: delta < -0.005 && member.sharePercent < 15,
      };
    });
  const last = slices.length - 1;

  return (
    <>
      <p className="-mt-1 mb-7 max-w-[60ch] font-sans text-lg text-bt-muted max-md:mb-5">
        The <span className="max-md:hidden">wider</span>
        <span className="md:hidden">taller</span> the slice, the more they paid for. An equal share is{" "}
        <strong className="font-semibold tabular-nums text-bt-ink">{shortMoney(average)}</strong> each.
      </p>

      <div className={`flex max-md:hidden ${slices.some((s) => s.isNext) ? "pb-9" : ""}`}>
        {slices.map(({ member, isNext, carries, picked, share, money, gap, skull }, index) => (
          <button
            key={member.memberId}
            type="button"
            onClick={() => onSelect(member.memberId)}
            aria-pressed={picked}
            className={`group flex min-w-[92px] cursor-pointer flex-col justify-start text-left [container-type:inline-size] ${focus}`}
            style={{ flex: `${Math.max(share, 0.1)} 1 0px` }}
          >
            <span aria-hidden="true" className="relative block h-[360px] w-full shrink-0 xl:h-[440px]">
              <span
                className="absolute inset-y-0 block"
                style={{
                  left: index === 0 ? 0 : GAP - LEAN / 2,
                  right: index === last ? 0 : GAP - LEAN / 2,
                }}
              >
                <SlicePicture
                  member={member}
                  framed={isNext}
                  cut={`polygon(${index === 0 ? 0 : LEAN}px 0, 100% 0, calc(100% - ${
                    index === last ? 0 : LEAN
                  }px) 100%, 0 100%)`}
                  className="object-[50%_35%] text-7xl"
                />
                {skull && (
                  <span className="absolute right-4 top-4 bg-bt-bg p-1.5">
                    <Skull className="h-6 w-6 text-bt-red" />
                  </span>
                )}
              </span>
            </span>
            <span
              className={`relative -mt-[0.62em] block origin-left -rotate-3 whitespace-nowrap font-display leading-none tabular-nums text-bt-ink ${
                carries ? "ml-4" : ""
              }`}
              // Fits the slice whatever the currency: long amounts get smaller.
              style={{
                fontSize: `min(9.5rem, 30cqw + 1.2rem, ${(200 / money.length).toFixed(1)}cqw)`,
                textShadow: moneyShadow(carries),
              }}
            >
              {money}
            </span>
            {/* mt-auto: the amounts differ in size, the names still share one line. */}
            {isNext && <span className="block h-12 shrink-0" />}
            <span
              className="relative mt-auto block w-fit max-w-full pt-4"
              style={isNext ? { paddingTop: 0, textShadow: EDGE } : undefined}
            >
              {isNext && <Scope />}
              <span
                className="relative block max-w-full pr-1 font-condensed font-bold text-white"
                // Long names shrink to fit a thin slice before they get cut off.
                style={{
                  fontSize: `clamp(1rem, calc((100cqw - 4px) / ${(
                    Math.max(member.name.length, 1) * 0.48
                  ).toFixed(2)}), 1.5rem)`,
                }}
              >
                <span
                  className={`block truncate leading-9 decoration-bt-red decoration-[3px] underline-offset-[5px] ${
                    picked ? "underline" : "group-hover:underline"
                  }`}
                >
                  {member.name}
                </span>
                {isNext && <span className="sr-only">, buys next, </span>}
                {skull && <span className="sr-only">, under 15% of the family, </span>}
              </span>
              <span
                className={`relative block whitespace-nowrap font-condensed text-lg font-bold leading-tight tabular-nums xl:text-xl ${
                  isNext ? "text-bt-red" : "text-bt-muted"
                }`}
              >
                {gap}
              </span>
            </span>
          </button>
        ))}
      </div>

      <div className="md:hidden">
        {slices.map(({ member, isNext, carries, picked, share, money, gap, skull }, index) => (
          <button
            key={member.memberId}
            type="button"
            onClick={() => onSelect(member.memberId)}
            aria-pressed={picked}
            className={`group relative block w-full cursor-pointer text-left ${
              index > 0 ? "-mt-2.5" : ""
            } ${focus}`}
            style={{ height: Math.min(Math.max(share * 6.5, 92), 260) }}
          >
            <span
              aria-hidden="true"
              className="absolute inset-0"
            >
              <SlicePicture
                member={member}
                framed={isNext}
                cut={`polygon(0 ${index === 0 ? 0 : PHONE_LEAN}px, 100% 0, 100% calc(100% - ${
                  index === last ? 0 : PHONE_LEAN
                }px), 0 100%)`}
                className="object-[50%_30%] text-5xl"
              />
            </span>
            <span className="absolute inset-x-0 bottom-4 flex items-end justify-between gap-3 pr-3">
              <span
                className={`relative min-w-0 font-condensed font-bold leading-tight ${
                  isNext ? "ml-5" : `border-l-4 ${picked ? "border-bt-red" : "border-bt-bg"}`
                }`}
              >
                <span className="relative block bg-bt-bg py-1 pl-2.5 pr-3">
                  <span className="block truncate text-xl text-white">{member.name}</span>
                  {isNext && <span className="sr-only">, buys next, </span>}
                  <span
                    className={`flex items-center gap-1.5 text-lg leading-tight tabular-nums ${
                      isNext ? "text-bt-red" : "text-bt-muted"
                    }`}
                  >
                    {gap}
                    {skull && <SkullMark />}
                  </span>
                </span>
                {isNext && <TargetLock />}
              </span>
              <span
                className={`shrink-0 -rotate-3 font-display leading-none tabular-nums text-bt-ink ${
                  carries ? "text-7xl" : "text-5xl"
                }`}
                style={{ textShadow: moneyShadow(carries) }}
              >
                {money}
              </span>
            </span>
          </button>
        ))}
      </div>

      <div className="mt-5 flex flex-wrap gap-x-7 gap-y-2 font-sans text-base text-bt-muted">
        {slices.some((s) => s.isNext) && (
          <p className="flex items-center gap-2">
            <Crosshair aria-hidden="true" strokeWidth={2.5} className="h-5 w-5 shrink-0 text-bt-red" />
            Buys next
          </p>
        )}
        {slices.some((s) => s.skull) && (
          <p className="flex items-center gap-2">
            <Skull aria-hidden="true" className="h-5 w-5 shrink-0 text-bt-red" />
            Under 15% of the family
          </p>
        )}
      </div>
    </>
  );
}
