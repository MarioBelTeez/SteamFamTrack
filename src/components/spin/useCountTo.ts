"use client";

import { useEffect, useRef, useState } from "react";

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** Counts from the number on screen to `value`. A newer value takes over midway. */
export function useCountTo(value: number, ms = 700): number {
  const [shown, setShown] = useState(value);
  const shownRef = useRef(value);

  useEffect(() => {
    const from = shownRef.current;
    if (from === value) return;
    const total = prefersReducedMotion() ? 0 : ms;
    const start = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const t = total > 0 ? Math.min(1, Math.max(0, now - start) / total) : 1;
      const next = t < 1 ? from + (value - from) * (1 - (1 - t) ** 3) : value;
      shownRef.current = next;
      setShown(next);
      if (t < 1) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [value, ms]);

  return shown;
}
