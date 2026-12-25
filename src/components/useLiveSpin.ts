"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  isRecentActiveSpin,
  parseLiveSpinState,
  type LiveSpinStartPayload,
  type LiveSpinState,
} from "@/lib/live-spin";

const LIVE_SPIN_POLL_MS = 1500;

/**
 * Discord Activity-exclusive live synced spin hook.
 * Polls `/api/families/[slug]/cart/spin` while active in a Discord VC so everyone
 * in the family watches the exact same wheel animation and winners together.
 */
export function useLiveSpin(opts: {
  familySlug?: string;
  enabled: boolean;
}): {
  liveSpin: LiveSpinState | null;
  starting: boolean;
  error: string | null;
  startSpin: (payload: LiveSpinStartPayload) => Promise<LiveSpinState | null>;
  markClaimed: (spinId: string) => Promise<void>;
  dismiss: () => void;
} {
  const { familySlug, enabled } = opts;
  const [spin, setSpin] = useState<LiveSpinState | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dismissedIdRef = useRef<string | null>(null);
  const activeIdRef = useRef<string | null>(null);

  const url = familySlug
    ? `/api/families/${encodeURIComponent(familySlug)}/cart/spin`
    : null;

  const applyServerSpin = useCallback((raw: unknown) => {
    const parsed = parseLiveSpinState(raw);
    if (!parsed) {
      setSpin(null);
      activeIdRef.current = null;
      return;
    }

    // If the user explicitly dismissed this spinId, keep it hidden until a newer spin starts.
    if (dismissedIdRef.current === parsed.spinId) {
      return;
    }

    // Keep showing a spin that just flipped to "claimed" if the user already has it open;
    // otherwise only auto-open fresh active spins.
    if (
      isRecentActiveSpin(parsed) ||
      (parsed.status === "claimed" && activeIdRef.current === parsed.spinId)
    ) {
      activeIdRef.current = parsed.spinId;
      // Only the status of a spin ever changes. Keeping the rest as it was stops every poll
      // from looking like a new spin and sending people back from the results to the wheel.
      setSpin((prev) => {
        if (prev?.spinId !== parsed.spinId) return parsed;
        return prev.status === parsed.status ? prev : { ...prev, status: parsed.status };
      });
      return;
    }

    if (parsed.status === "closed") {
      setSpin(null);
      activeIdRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!enabled || !url) {
      activeIdRef.current = null;
      return;
    }

    let cancelled = false;

    async function poll() {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch(url as string, { cache: "no-store" });
        if (cancelled || !res.ok) return;
        const data = (await res.json()) as { spin?: unknown };
        if (!cancelled) applyServerSpin(data.spin);
      } catch {
        // Ignore transient network errors
      }
    }

    void poll();
    const timer = window.setInterval(() => void poll(), LIVE_SPIN_POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void poll();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled, url, applyServerSpin]);

  const startSpin = useCallback(
    async (payload: LiveSpinStartPayload): Promise<LiveSpinState | null> => {
      if (!url) return null;
      setStarting(true);
      setError(null);
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = (await res.json().catch(() => ({}))) as {
          spin?: unknown;
          error?: string;
        };
        if (!res.ok) {
          setError(data.error ?? "Could not start live spin.");
          return null;
        }
        const parsed = parseLiveSpinState(data.spin);
        if (parsed) {
          dismissedIdRef.current = null;
          activeIdRef.current = parsed.spinId;
          setSpin(parsed);
        }
        return parsed;
      } catch {
        setError("Could not reach the server to start live spin.");
        return null;
      } finally {
        setStarting(false);
      }
    },
    [url]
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
          applyServerSpin(data.spin);
        }
      } catch {
        // Ignore
      }
    },
    [url, applyServerSpin]
  );

  const dismiss = useCallback(() => {
    if (activeIdRef.current) {
      dismissedIdRef.current = activeIdRef.current;
    }
    activeIdRef.current = null;
    setSpin(null);
  }, []);

  useEffect(() => {
    if (!error) return;
    const t = window.setTimeout(() => setError(null), 6000);
    return () => window.clearTimeout(t);
  }, [error]);

  return {
    liveSpin: enabled ? spin : null,
    starting,
    error,
    startSpin,
    markClaimed,
    dismiss,
  };
}
