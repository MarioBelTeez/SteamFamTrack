"use client";

import { useEffect, useId, useState } from "react";
import {
  landingRotation,
  polar,
  slicePath,
  type WheelSlice,
} from "@/lib/wheel";
import { initialOf } from "@/lib/spin-share";
import type { BatchPerson } from "@/components/BatchSpin";

const RADIUS = 100;
const SLICE_COLORS = ["#E8002D", "#2A1F26", "#B0001F", "#3A2B33", "#7A0016", "#4A3640"];
/** Long ease-out: quick start, then a slow crawl onto the winner, like a real wheel. */
const SPIN_EASING = "cubic-bezier(0.12, 0.62, 0.08, 1)";
const REDUCED_MOTION_MS = 900;

function personInitial(person: BatchPerson | undefined): string {
  return initialOf(person?.name ?? "?");
}

/**
 * The wheel: one slice per member sized by their odds, each showing the member's picture
 * and percentage. It spins once on mount and stops with the pointer on `winnerId`.
 */
export function SpinWheel({
  slices,
  people,
  winnerId,
  durationMs,
  onLanded,
}: {
  slices: WheelSlice[];
  people: Map<string, BatchPerson>;
  winnerId: string;
  durationMs: number;
  onLanded: () => void;
}) {
  const uid = useId().replace(/:/g, "");
  const [rotation, setRotation] = useState(0);
  const [landed, setLanded] = useState(false);
  // Where inside the winner's slice it stops, so it is not always dead centre.
  const [fraction] = useState(() => 0.15 + Math.random() * 0.7);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    queueMicrotask(() => setReduced(reducedMotion));
    const total = reducedMotion ? REDUCED_MOTION_MS : durationMs;
    const turns = reducedMotion ? 1 : 6;

    // Paint the wheel at rest first, so the turn is animated rather than jumped to.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        setRotation(landingRotation(slices, winnerId, { turns, fraction }));
      });
    });
    const timer = window.setTimeout(() => {
      setLanded(true);
      onLanded();
    }, total + 250);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
    // The wheel is keyed by game, so it runs once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const single = slices.length === 1;
  const ms = reduced ? REDUCED_MOTION_MS : durationMs;

  return (
    <div className="relative mx-auto aspect-square w-full max-w-[22rem] max-sm:order-1 max-sm:max-w-[min(22rem,42dvh)]">
      {/* Pointer, fixed at the top while the disc turns underneath it */}
      <svg
        viewBox="-12 -12 24 24"
        className="absolute left-1/2 top-0 z-10 h-8 w-8 -translate-x-1/2 -translate-y-1/3 drop-shadow-[0_2px_6px_rgba(0,0,0,0.8)]"
        aria-hidden="true"
      >
        <path d="M -9 -9 L 9 -9 L 0 10 Z" fill="#FFFFFF" stroke="#08060A" strokeWidth="1.5" />
      </svg>

      <svg
        viewBox={`${-RADIUS - 4} ${-RADIUS - 4} ${(RADIUS + 4) * 2} ${(RADIUS + 4) * 2}`}
        className="h-full w-full"
        style={{
          transform: `rotate(${rotation}deg)`,
          transition: rotation === 0 ? "none" : `transform ${ms}ms ${SPIN_EASING}`,
        }}
        role="img"
        aria-label="Spin wheel"
      >
        <circle r={RADIUS + 3} fill="#08060A" stroke="#E8002D" strokeWidth="2" />
        {slices.map((slice, i) => {
          const color = SLICE_COLORS[i % SLICE_COLORS.length];
          const dim = landed && slice.memberId !== winnerId;
          const mid = (slice.startDeg + slice.endDeg) / 2;
          const sweep = slice.endDeg - slice.startDeg;
          const person = people.get(slice.memberId);
          const pfpAt = polar(mid, RADIUS * 0.62);
          const arc = (sweep * Math.PI * RADIUS * 0.62) / 180;
          const pfp = Math.max(14, Math.min(34, arc * 0.85));
          const clipId = `${uid}-clip-${i}`;
          return (
            <g key={slice.memberId} opacity={dim ? 0.35 : 1} style={{ transition: "opacity 400ms" }}>
              {single ? (
                <circle r={RADIUS} fill={color} />
              ) : (
                <path
                  d={slicePath(slice.startDeg, slice.endDeg, RADIUS)}
                  fill={color}
                  stroke="#08060A"
                  strokeWidth="1.5"
                />
              )}
              <g transform={`translate(${pfpAt.x.toFixed(2)} ${pfpAt.y.toFixed(2)}) rotate(${mid.toFixed(2)})`}>
                <clipPath id={clipId}>
                  <circle r={pfp / 2} />
                </clipPath>
                {person?.avatarUrl ? (
                  <image
                    href={person.avatarUrl}
                    x={-pfp / 2}
                    y={-pfp / 2}
                    width={pfp}
                    height={pfp}
                    preserveAspectRatio="xMidYMid slice"
                    clipPath={`url(#${clipId})`}
                  />
                ) : (
                  <>
                    <circle r={pfp / 2} fill="#110C0F" />
                    <text
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={pfp * 0.5}
                      fill="#FFFFFF"
                      fontWeight="700"
                    >
                      {personInitial(person)}
                    </text>
                  </>
                )}
                <circle r={pfp / 2} fill="none" stroke="#FFFFFF" strokeWidth="1.5" />
              </g>
              {sweep >= 14 && (
                <text
                  transform={`rotate(${mid.toFixed(2)}) translate(0 ${-RADIUS * 0.88})`}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize="9"
                  fontWeight="700"
                  fill="#FFFFFF"
                >
                  {Math.round(slice.odds * 100)}%
                </text>
              )}
            </g>
          );
        })}
        <circle r="6" fill="#08060A" stroke="#FFFFFF" strokeWidth="1.5" />
      </svg>
    </div>
  );
}
