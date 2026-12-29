"use client";

import { useCallback, useEffect, useState } from "react";
import {
  LIVE_LEAD_MS,
  msUntilNextPhase,
  spinPosition,
  type SpinPosition,
} from "@/lib/spin-timing";
import { prefersReducedMotion } from "@/components/spin/useCountTo";

/** Long enough to see the first wheel before it moves. */
const LOCAL_LEAD_MS = 500;

/**
 * Where a spin is right now, worked out from the clock. Everyone watching a live spin gets
 * the same answer, and a tab that was in the background catches up. One run per mount: give
 * the component a new key for a new spin.
 */
export function useSpinRun(
  played: boolean[],
  /** When a live spin started, in `now` time. Null for a spin on this screen only. */
  liveStartedAtMs: number | null,
  now: () => number,
  /** Go straight to the results. */
  startSkipped = false
): { position: SpinPosition; skip: () => void } {
  const [startAt] = useState(() =>
    liveStartedAtMs === null ? now() + LOCAL_LEAD_MS : liveStartedAtMs + LIVE_LEAD_MS
  );
  const [skipped, setSkipped] = useState(() => startSkipped || prefersReducedMotion());
  const [position, setPosition] = useState(() => spinPosition(now() - startAt, played));

  useEffect(() => {
    if (skipped) return;
    let timer = window.setTimeout(tick, 0);
    function tick() {
      window.clearTimeout(timer);
      const elapsed = now() - startAt;
      const next = spinPosition(elapsed, played);
      setPosition(next);
      if (next.phase === "done") return;
      timer = window.setTimeout(tick, msUntilNextPhase(elapsed, played) + 5);
    }
    // Phones stop timers while locked, so catch up as soon as the page is back.
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [skipped, startAt, played, now]);

  const skip = useCallback(() => setSkipped(true), []);

  return {
    position: skipped
      ? { stage: played.length, phase: "done", phaseElapsedMs: 0 }
      : position,
    skip,
  };
}
