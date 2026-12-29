/**
 * Maths for the spin wheel. Angles are degrees measured clockwise from the top of the
 * wheel, where the pointer sits. Pure and framework-free so it can be unit tested.
 */

export interface WheelSlice {
  memberId: string;
  /** Share of the wheel, 0..1, normalised so every slice adds up to the full circle. */
  odds: number;
  startDeg: number;
  endDeg: number;
}

/** One slice per member on the wheel, sized by their odds, in the given order. */
export function wheelSlices(
  odds: Record<string, number>,
  order: string[]
): WheelSlice[] {
  const onWheel = order.filter((id) => (odds[id] ?? 0) > 0);
  const total = onWheel.reduce((sum, id) => sum + odds[id], 0);
  if (total <= 0) return [];

  let cursor = 0;
  return onWheel.map((memberId, i) => {
    const share = odds[memberId] / total;
    const startDeg = cursor;
    // Close the circle exactly on the last slice so rounding never leaves a gap.
    const endDeg = i === onWheel.length - 1 ? 360 : cursor + share * 360;
    cursor = endDeg;
    return { memberId, odds: share, startDeg, endDeg };
  });
}

function wheelAngleUnderPointer(rotationDeg: number): number {
  return ((-rotationDeg % 360) + 360) % 360;
}

/** Who the pointer is on once the wheel has been turned clockwise by `rotationDeg`. */
export function sliceAtRotation(
  slices: WheelSlice[],
  rotationDeg: number
): string | null {
  if (slices.length === 0) return null;
  const angle = wheelAngleUnderPointer(rotationDeg);
  const hit = slices.find((s) => angle >= s.startDeg && angle < s.endDeg);
  return (hit ?? slices[slices.length - 1]).memberId;
}

/**
 * Total clockwise rotation that leaves the pointer inside the winner's slice, after at
 * least `turns` full turns. `fraction` (0..1) is how far into the slice it stops, so the
 * wheel does not always stop dead centre. `from` is where the wheel stands now, so the
 * next spin carries on instead of jumping back to the top.
 */
export function landingRotation(
  slices: WheelSlice[],
  winnerId: string,
  opts: { turns: number; fraction: number; from?: number }
): number {
  const slice = slices.find((s) => s.memberId === winnerId);
  if (!slice) throw new Error(`${winnerId} is not on the wheel`);
  const target = slice.startDeg + opts.fraction * (slice.endDeg - slice.startDeg);
  const from = opts.from ?? 0;
  const toWinner = (((-target - from) % 360) + 360) % 360;
  return from + opts.turns * 360 + toWinner;
}

/**
 * Speed of one spin as a CSS easing: it builds up over the first 18%, then slows down
 * gently all the way to the stop. cubic-bezier can't do both, hence the list of points.
 */
export const SPIN_EASING: string = (() => {
  const rampUp = 0.18;
  const slowDown = 1.8;
  const steps = 80;
  const coast = (1 - rampUp) / (slowDown + 1);
  const total = rampUp / 2 + coast;
  const distance = (t: number) =>
    t < rampUp
      ? t / 2 - (rampUp / (2 * Math.PI)) * Math.sin((Math.PI * t) / rampUp)
      : rampUp / 2 + coast * (1 - (1 - (t - rampUp) / (1 - rampUp)) ** (slowDown + 1));
  const points = Array.from({ length: steps + 1 }, (_, i) =>
    (distance(i / steps) / total).toFixed(5)
  );
  return `linear(${points.join(",")})`;
})();

/**
 * Change in each member's odds since the previous wheel, in whole percentage points
 * (matching the rounded numbers shown). null when there is nothing to compare with.
 */
export function oddsChanges(
  previous: Record<string, number> | undefined,
  current: Record<string, number>
): Record<string, number | null> {
  const changes: Record<string, number | null> = {};
  for (const [id, now] of Object.entries(current)) {
    if (!previous || previous[id] === undefined) {
      changes[id] = null;
      continue;
    }
    const diff = Math.round(now * 100) - Math.round(previous[id] * 100);
    changes[id] = diff === 0 ? 0 : diff;
  }
  return changes;
}

/** A point `radius` away from the centre at `deg` (clockwise from the top; y points down). */
export function polar(deg: number, radius: number): { x: number; y: number } {
  const rad = (deg * Math.PI) / 180;
  return { x: radius * Math.sin(rad), y: -radius * Math.cos(rad) };
}

/** SVG path for one pie slice centred on (0, 0). Not for a full circle: draw that as a circle. */
export function slicePath(startDeg: number, endDeg: number, radius: number): string {
  const from = polar(startDeg, radius);
  const to = polar(endDeg, radius);
  const largeArc = endDeg - startDeg > 180 ? 1 : 0;
  return `M 0 0 L ${from.x.toFixed(3)} ${from.y.toFixed(3)} A ${radius} ${radius} 0 ${largeArc} 1 ${to.x.toFixed(3)} ${to.y.toFixed(3)} Z`;
}
