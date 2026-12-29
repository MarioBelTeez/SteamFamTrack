"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  parseLiveSpinState,
  type LiveSpinStartPayload,
  type LiveSpinState,
} from "@/lib/live-spin";
import { isSpinOnAir } from "@/lib/spin-timing";

const LIVE_SPIN_POLL_MS = 1500;

/**
 * Live spins shared by a family, on the website and in Discord. Polls
 * `/api/families/[slug]/cart/spin` while the cart is open and the tab is visible, so
 * everyone watches the same wheel and winners together.
 */
export function useLiveSpin(opts: {
  familySlug?: string;
  enabled: boolean;
}): {
  /** The spin on screen. */
  liveSpin: LiveSpinState | null;
  /** The family's latest spin, also when it isn't on screen. */
  lastSpin: LiveSpinState | null;
  /** Puts the latest spin back on screen. */
  reopen: () => void;
  starting: boolean;
  error: string | null;
  startSpin: (payload: LiveSpinStartPayload) => Promise<LiveSpinState | null>;
  markClaimed: (spinId: string) => Promise<void>;
  dismiss: () => void;
  /** The server's clock, so screens agree even when a device's own clock is off. */
  serverNow: () => number;
} {
  const { familySlug, enabled } = opts;
  /** The family's latest spin, and the one on screen: they differ while an old receipt is open. */
  const [lastSpin, setLastSpin] = useState<LiveSpinState | null>(null);
  const [openSpin, setOpenSpin] = useState<LiveSpinState | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The last spin that opened by itself. It does that once, so closing it is final. */
  const openedRef = useRef<string | null>(null);
  /** Requests get a number; an answer older than the last one used is out of date. */
  const requestRef = useRef(0);
  const usedRef = useRef(0);
  const clockRef = useRef({ offsetMs: 0, tripMs: Infinity });

  const serverNow = useCallback(() => Date.now() + clockRef.current.offsetMs, []);

  /** The quickest reply gives the best reading, so slower ones don't replace it. */
  const readClock = useCallback((now: unknown, sentAt: number) => {
    const tripMs = Date.now() - sentAt;
    if (typeof now !== "number" || !Number.isFinite(now)) return;
    if (tripMs < 0 || tripMs >= clockRef.current.tripMs) return;
    clockRef.current = { offsetMs: now + tripMs / 2 - Date.now(), tripMs };
  }, []);

  const url = familySlug
    ? `/api/families/${encodeURIComponent(familySlug)}/cart/spin`
    : null;

  const applyServerSpin = useCallback(
    (raw: unknown, request: number) => {
      if (request < usedRef.current) return;
      usedRef.current = request;
      const parsed = parseLiveSpinState(raw);
      if (!parsed) {
        setLastSpin(null);
        return;
      }
      // Only the status of a spin ever changes. Keeping the rest as it was stops every poll
      // from looking like a new spin.
      const refresh = (prev: LiveSpinState | null) =>
        prev?.spinId === parsed.spinId && prev.status !== parsed.status
          ? { ...prev, status: parsed.status }
          : prev;
      if (parsed.status === "closed") {
        setLastSpin(null);
        setOpenSpin((prev) => (prev?.spinId === parsed.spinId ? null : prev));
        return;
      }
      setLastSpin((prev) => (prev?.spinId === parsed.spinId ? refresh(prev) : parsed));
      setOpenSpin(refresh);
      const played = parsed.assignments.map((a) => Boolean(a.memberId));
      if (
        openedRef.current !== parsed.spinId &&
        parsed.status === "active" &&
        isSpinOnAir(Date.parse(parsed.startedAt), played, serverNow())
      ) {
        openedRef.current = parsed.spinId;
        setOpenSpin(parsed);
      }
    },
    [serverNow]
  );

  useEffect(() => {
    if (!enabled || !url) return;

    let cancelled = false;

    async function poll() {
      if (document.visibilityState !== "visible") return;
      const request = ++requestRef.current;
      try {
        const sentAt = Date.now();
        const res = await fetch(url as string, { cache: "no-store" });
        if (cancelled || !res.ok) return;
        const data = (await res.json()) as { spin?: unknown; now?: unknown };
        if (cancelled) return;
        readClock(data.now, sentAt);
        applyServerSpin(data.spin, request);
      } catch {
        // Ignore transient network errors
      }
    }

    void poll();
    const timer = window.setInterval(() => void poll(), LIVE_SPIN_POLL_MS);
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      // The device's clock may have been corrected while it slept.
      clockRef.current.tripMs = Infinity;
      void poll();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled, url, applyServerSpin, readClock]);

  const startSpin = useCallback(
    async (payload: LiveSpinStartPayload): Promise<LiveSpinState | null> => {
      if (!url) return null;
      setStarting(true);
      setError(null);
      try {
        const sentAt = Date.now();
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = (await res.json().catch(() => ({}))) as {
          spin?: unknown;
          now?: unknown;
          error?: string;
        };
        readClock(data.now, sentAt);
        if (!res.ok) {
          setError(data.error ?? "Could not start live spin.");
          return null;
        }
        const parsed = parseLiveSpinState(data.spin);
        if (parsed) {
          // Polls sent before this answer may still carry the previous spin.
          usedRef.current = ++requestRef.current;
          openedRef.current = parsed.spinId;
          setLastSpin(parsed);
          setOpenSpin(parsed);
        }
        return parsed;
      } catch {
        setError("Could not reach the server to start live spin.");
        return null;
      } finally {
        setStarting(false);
      }
    },
    [url, readClock]
  );

  const markClaimed = useCallback(
    async (spinId: string) => {
      if (!url) return;
      try {
        const res = await fetch(url, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ spinId, status: "claimed" }),
        });
        if (res.ok) {
          const data = (await res.json()) as { spin?: unknown };
          applyServerSpin(data.spin, ++requestRef.current);
        }
      } catch {
        // Ignore
      }
    },
    [url, applyServerSpin]
  );

  const dismiss = useCallback(() => setOpenSpin(null), []);
  const reopen = useCallback(() => setOpenSpin(lastSpin), [lastSpin]);

  useEffect(() => {
    if (!error) return;
    const t = window.setTimeout(() => setError(null), 6000);
    return () => window.clearTimeout(t);
  }, [error]);

  return {
    liveSpin: enabled ? openSpin : null,
    lastSpin: enabled ? lastSpin : null,
    reopen,
    starting,
    error,
    startSpin,
    markClaimed,
    dismiss,
    serverNow,
  };
}
