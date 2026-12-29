"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  landingRotation,
  polar,
  slicePath,
  SPIN_EASING,
  type WheelSlice,
} from "@/lib/wheel";
import { activityImageUrl } from "@/lib/discord-activity";
import { initialOf } from "@/lib/spin-share";
import type { SpinPhase } from "@/lib/spin-timing";
import type { BatchPerson } from "@/components/BatchSpin";

const RADIUS = 96;
/** Theme colours only. A person keeps theirs for the whole spin. */
const SLICE_COLORS = [
  "var(--bt-red)",
  "var(--bt-ink)",
  "var(--bt-bg)",
  "color-mix(in srgb, var(--bt-red) 58%, #000)",
  "var(--bt-muted)",
  "var(--bt-border)",
];
/** Browsers without linear() would drop the whole transition. */
const OLD_EASING = "cubic-bezier(0.3, 0.3, 0.2, 1)";

/** Where in the slice the wheel stops: varied, but the same on every screen. */
function stopFraction(seed: number): number {
  return 0.2 + ((Math.imul(seed, 2654435761) >>> 0) / 4294967296) * 0.6;
}

/**
 * The wheel: one slice per person sized by their chance, with their picture. It stays the
 * same element for the whole spin, so each game carries on from where the last one stopped.
 */
export function SpinWheel({
  slices,
  memberOrder,
  people,
  winnerId,
  gameKey,
  fractionSeed,
  phase,
  elapsedMs,
  spinMs,
  inActivity,
}: {
  slices: WheelSlice[];
  /** Everyone in the spin, for steady colours. */
  memberOrder: string[];
  people: Map<string, BatchPerson>;
  winnerId: string;
  gameKey: number;
  fractionSeed: number;
  phase: SpinPhase;
  /** How far into the phase this screen joined. */
  elapsedMs: number;
  spinMs: number;
  inActivity: boolean;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const discRef = useRef<SVGSVGElement>(null);
  const angleRef = useRef(0);
  const turnedForRef = useRef<number | null>(null);
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    const disc = discRef.current;
    if (!disc || phase === "ready" || phase === "done") return;
    // Already on its way to this game's winner.
    if (turnedForRef.current === gameKey) return;
    turnedForRef.current = gameKey;

    const from = angleRef.current % 360;
    const to = landingRotation(slices, winnerId, {
      turns: spinMs > 4000 ? 4 : 2,
      fraction: stopFraction(fractionSeed),
      from,
    });
    angleRef.current = to;

    disc.style.transition = "none";
    disc.style.transform = `rotate(${from}deg)`;
    if (phase === "spin") {
      disc.getBoundingClientRect();
      const easing = CSS.supports("transition-timing-function", "linear(0, 1)")
        ? SPIN_EASING
        : OLD_EASING;
      // A negative delay joins a wheel that is already turning.
      disc.style.transition = `transform ${spinMs}ms ${easing} ${-Math.round(elapsedMs)}ms`;
    }
    disc.style.transform = `rotate(${to}deg)`;
  }, [phase, gameKey, slices, winnerId, fractionSeed, spinMs, elapsedMs]);

  return (
    <div className="spin-wheel">
      <div className="spin-pin" aria-hidden="true" />
      <svg ref={discRef} viewBox="-104 -104 208 208" role="img" aria-label="Wheel sized by each person's chance">
        <circle r="104" fill="var(--bt-bg)" />
        <circle r={RADIUS + 3} fill="var(--bt-ink)" />
        {slices.map((slice) => {
          const index = Math.max(0, memberOrder.indexOf(slice.memberId));
          const mid = (slice.startDeg + slice.endDeg) / 2;
          const half = Math.min(90, (slice.endDeg - slice.startDeg) / 2);
          const at = polar(mid, 64);
          const r = Math.min(27, Math.max(6, 64 * Math.sin((half * Math.PI) / 180) * 0.84));
          const person = people.get(slice.memberId);
          const picture = failed.has(slice.memberId)
            ? undefined
            : activityImageUrl(person?.avatarUrl, inActivity);
          const fill = SLICE_COLORS[index % SLICE_COLORS.length];
          const clipId = `${uid}k${index}`;
          return (
            <g key={slice.memberId}>
              {slices.length === 1 ? (
                <circle r={RADIUS} fill={fill} />
              ) : (
                <path
                  d={slicePath(slice.startDeg, slice.endDeg, RADIUS)}
                  fill={fill}
                  stroke="var(--bt-ink)"
                  strokeWidth="2"
                />
              )}
              <g transform={`translate(${at.x.toFixed(2)} ${at.y.toFixed(2)}) rotate(${mid.toFixed(2)})`}>
                <circle r={r + 2.5} fill="var(--bt-bg)" />
                {picture ? (
                  <>
                    <clipPath id={clipId}>
                      <circle r={r} />
                    </clipPath>
                    <image
                      href={picture}
                      x={-r}
                      y={-r}
                      width={r * 2}
                      height={r * 2}
                      preserveAspectRatio="xMidYMid slice"
                      clipPath={`url(#${clipId})`}
                      onError={() => setFailed((prev) => new Set(prev).add(slice.memberId))}
                    />
                  </>
                ) : (
                  <text
                    className="spin-initial"
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={r * 1.2}
                  >
                    {initialOf(person?.name ?? "?")}
                  </text>
                )}
              </g>
            </g>
          );
        })}
        <circle r="15" fill="var(--bt-bg)" />
        <path d="M0-9L9 0L0 9L-9 0Z" fill="var(--bt-red)" />
      </svg>
    </div>
  );
}
