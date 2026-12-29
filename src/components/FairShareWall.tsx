"use client";

import { Skull } from "lucide-react";
import type { FairnessMemberStatus, MemberContribution } from "@/lib/types";

/** How far the cut between two slices leans, and half the gap it leaves. */
const LEAN = 34;
const GAP = 3;
/** The same cut on a phone, where the slices are stacked. */
const PHONE_LEAN = 14;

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

/** Tinted red until someone looks at it, then the real picture. */
function SlicePicture({
  member,
  lit,
  className,
}: {
  member: MemberContribution;
  lit: boolean;
  className: string;
}) {
  const picture = (extra: string) => (
    <MemberFace
      name={member.name}
      avatarUrl={member.avatarUrl}
      className={`h-full w-full ${className} ${extra}`}
    />
  );
  if (!member.avatarUrl) return picture("");
  return (
    <>
      {picture("absolute inset-0")}
      <span
        className={`absolute inset-0 isolate bg-[color-mix(in_srgb,var(--bt-red)_78%,black)] transition-opacity duration-200 group-hover:opacity-0 group-focus-visible:opacity-0 ${
          lit ? "opacity-0" : ""
        }`}
      >
        {picture("opacity-80 mix-blend-luminosity contrast-115 grayscale")}
      </span>
    </>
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
        // The one carrying, the one buying next and the picked one keep their real colours.
        lit: picked || isNext || carries,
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

      <div className="flex max-md:hidden">
        {slices.map(({ member, isNext, carries, picked, share, money, gap, lit, skull }, index) => (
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
                className="absolute inset-y-0 block overflow-hidden"
                style={{
                  left: index === 0 ? 0 : GAP - LEAN / 2,
                  right: index === last ? 0 : GAP - LEAN / 2,
                  clipPath: `polygon(${index === 0 ? 0 : LEAN}px 0, 100% 0, calc(100% - ${
                    index === last ? 0 : LEAN
                  }px) 100%, 0 100%)`,
                }}
              >
                <SlicePicture member={member} lit={lit} className="object-[50%_35%] text-7xl" />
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
            <span className="mt-auto flex max-w-full items-center gap-1.5 pr-2 pt-4 font-condensed text-xl font-bold text-white xl:text-2xl">
              <span
                className={`min-w-0 truncate leading-relaxed decoration-bt-red decoration-[3px] underline-offset-[5px] ${
                  picked ? "underline" : "group-hover:underline"
                }`}
              >
                {member.name}
              </span>
              {skull && <SkullMark />}
            </span>
            <span
              className={`block whitespace-nowrap font-condensed text-lg font-bold leading-tight tabular-nums xl:text-xl ${
                isNext ? "text-bt-red" : "text-bt-muted"
              }`}
            >
              {gap}
            </span>
          </button>
        ))}
      </div>

      <div className="md:hidden">
        {slices.map(({ member, isNext, carries, picked, share, money, gap, lit, skull }, index) => (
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
              className="absolute inset-0 overflow-hidden"
              style={{
                clipPath: `polygon(0 ${index === 0 ? 0 : PHONE_LEAN}px, 100% 0, 100% calc(100% - ${
                  index === last ? 0 : PHONE_LEAN
                }px), 0 100%)`,
              }}
            >
              <SlicePicture member={member} lit={lit} className="object-[50%_30%] text-5xl" />
            </span>
            <span className="absolute inset-x-0 bottom-4 flex items-end justify-between gap-3 pr-3">
              <span
                className={`min-w-0 border-l-4 bg-bt-bg py-1 pl-2.5 pr-3 font-condensed font-bold leading-tight ${
                  picked ? "border-bt-red" : "border-bt-bg"
                }`}
              >
                <span className="block truncate text-xl text-white">{member.name}</span>
                <span
                  className={`flex items-center gap-1.5 text-lg leading-tight tabular-nums ${
                    isNext ? "text-bt-red" : "text-bt-muted"
                  }`}
                >
                  {gap}
                  {skull && <SkullMark />}
                </span>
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

      {slices.some((s) => s.skull) && (
        <p className="mt-5 flex items-center gap-2 font-sans text-base text-bt-muted">
          <Skull aria-hidden="true" className="h-5 w-5 shrink-0 text-bt-red" />
          Under 15% of the family
        </p>
      )}
    </>
  );
}
