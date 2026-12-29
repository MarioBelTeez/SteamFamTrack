/**
 * How long each game of a spin takes, and where a spin is at a given moment. Everyone
 * watching works out the same position from the start time, so nobody drifts apart.
 */

/** A live spin starts this long after the button, so every screen has heard about it. */
export const LIVE_LEAD_MS = 2500;

const LONG_GAMES = 3;
const LONG = { spinMs: 5800, holdMs: 1500 };
const SHORT_HOLD_MS = 850;
const SHORT_SPIN_MIN_MS = 900;
const SHORT_SPIN_MAX_MS = 2100;
/** What a normal cart should fit in. */
const TARGET_TOTAL_MS = 60_000;

export interface GameTiming {
  /** The wheel turning. */
  spinMs: number;
  /** The winner on screen. */
  holdMs: number;
}

/** `index` and `count` are over the games that get a wheel, most expensive first. */
export function gameTiming(index: number, count: number): GameTiming {
  if (index < LONG_GAMES) return { ...LONG };
  const each =
    (TARGET_TOTAL_MS - LONG_GAMES * (LONG.spinMs + LONG.holdMs)) / (count - LONG_GAMES);
  const spinMs = Math.min(
    SHORT_SPIN_MAX_MS,
    Math.max(SHORT_SPIN_MIN_MS, Math.round(each - SHORT_HOLD_MS))
  );
  return { spinMs, holdMs: SHORT_HOLD_MS };
}

export type SpinPhase = "ready" | "spin" | "hold" | "done";

export interface SpinPosition {
  /** Index over all games, skipped ones included. The number of games once done. */
  stage: number;
  phase: SpinPhase;
  phaseElapsedMs: number;
}

/** `played[i]` is false for a game nobody could buy: it has no wheel and takes no time. */
export function spinPosition(elapsedMs: number, played: boolean[]): SpinPosition {
  const stages = played.flatMap((p, i) => (p ? [i] : []));
  if (stages.length > 0 && elapsedMs < 0) {
    return { stage: stages[0], phase: "ready", phaseElapsedMs: 0 };
  }
  let left = elapsedMs;
  for (let i = 0; i < stages.length; i++) {
    const { spinMs, holdMs } = gameTiming(i, stages.length);
    if (left < spinMs) return { stage: stages[i], phase: "spin", phaseElapsedMs: left };
    left -= spinMs;
    if (left < holdMs) return { stage: stages[i], phase: "hold", phaseElapsedMs: left };
    left -= holdMs;
  }
  return { stage: played.length, phase: "done", phaseElapsedMs: 0 };
}

/** Which wheel this is, counting only games that get one. */
export function gameTimingAt(stage: number, played: boolean[]): GameTiming {
  return gameTiming(
    played.slice(0, stage).filter(Boolean).length,
    played.filter(Boolean).length
  );
}

/** Late arrivals still see the results for this long, then only when they ask for them. */
const ON_AIR_GRACE_MS = 30_000;

/** True while a live spin should open by itself on a family member's screen. */
export function isSpinOnAir(startedAtMs: number, played: boolean[], nowMs: number): boolean {
  if (!Number.isFinite(startedAtMs)) return false;
  const elapsed = nowMs - startedAtMs - LIVE_LEAD_MS - ON_AIR_GRACE_MS;
  // Without a single wheel there is still a receipt to show.
  if (!played.some(Boolean)) return elapsed < 0;
  return spinPosition(elapsed, played).phase !== "done";
}

/** How long until `spinPosition` moves on. 0 once it is done. */
export function msUntilNextPhase(elapsedMs: number, played: boolean[]): number {
  const { stage, phase, phaseElapsedMs } = spinPosition(elapsedMs, played);
  if (phase === "done") return 0;
  if (phase === "ready") return -elapsedMs;
  const { spinMs, holdMs } = gameTimingAt(stage, played);
  return (phase === "spin" ? spinMs : holdMs) - phaseElapsedMs;
}
