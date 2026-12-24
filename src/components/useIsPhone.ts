"use client";

import { useSyncExternalStore } from "react";

/** Matches the Tailwind `max-lg` range: everything narrower than the desktop layout. */
export const PHONE_MEDIA_QUERY = "(max-width: 1023.98px)";

function subscribe(onChange: () => void): () => void {
  const mql = window.matchMedia(PHONE_MEDIA_QUERY);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
}

/**
 * True below the desktop breakpoint. The server render (and the first client render)
 * assume desktop, so use this only to decide which stateful widgets to mount; pair it
 * with `lg:hidden` / `max-lg:hidden` classes so the first paint is already right.
 */
export function useIsPhone(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(PHONE_MEDIA_QUERY).matches,
    () => false
  );
}
