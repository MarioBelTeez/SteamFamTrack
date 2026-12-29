"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Purchase, PurchasePatch } from "@/lib/purchases";

type Method = "GET" | "POST" | "PATCH" | "DELETE";

/**
 * The family's saved receipt: who still has to buy what. Loads when the page opens and
 * again when the tab comes back, which is also when the server looks at Steam.
 */
export function usePurchases(familySlug: string | undefined): {
  purchases: Purchase[];
  loaded: boolean;
  busy: boolean;
  error: string | null;
  reload: () => void;
  saveSpin: (spinId: string, currency: string) => Promise<boolean>;
  correct: (id: string, patch: PurchasePatch) => Promise<boolean>;
  remove: (id: string) => Promise<boolean>;
} {
  const [state, setState] = useState<{ slug: string; purchases: Purchase[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Answers can arrive out of order: only the newest request may change the list. */
  const requestRef = useRef(0);
  /** Changes on their way. A reload in between could bring back the list from before them. */
  const changingRef = useRef(0);

  const send = useCallback(
    async (method: Method, body?: unknown): Promise<boolean> => {
      if (!familySlug || (method === "GET" && changingRef.current > 0)) return false;
      const request = ++requestRef.current;
      if (method !== "GET") {
        changingRef.current += 1;
        setBusy(true);
      }
      try {
        const res = await fetch(`/api/families/${encodeURIComponent(familySlug)}/purchases`, {
          method,
          cache: "no-store",
          ...(body
            ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
            : {}),
        });
        const data = (await res.json().catch(() => ({}))) as {
          purchases?: Purchase[];
          error?: string;
        };
        const newest = request === requestRef.current;
        if (!res.ok || !Array.isArray(data.purchases)) {
          if (newest) setError(data.error ?? "Could not load the receipt.");
          return false;
        }
        if (newest) {
          setState({ slug: familySlug, purchases: data.purchases });
          setError(null);
        }
        return true;
      } catch {
        if (request === requestRef.current) setError("Could not reach the server.");
        return false;
      } finally {
        if (method !== "GET") {
          changingRef.current -= 1;
          setBusy(changingRef.current > 0);
        }
      }
    },
    [familySlug]
  );

  const reload = useCallback(() => void send("GET"), [send]);

  useEffect(() => {
    if (!familySlug) return;
    queueMicrotask(reload);
    const onVisible = () => {
      if (document.visibilityState === "visible") reload();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [familySlug, reload]);

  const current = state && state.slug === familySlug ? state.purchases : null;
  return {
    purchases: current ?? NONE,
    loaded: current !== null,
    busy,
    error,
    reload,
    saveSpin: useCallback((spinId, currency) => send("POST", { spinId, currency }), [send]),
    correct: useCallback((id, patch) => send("PATCH", { id, ...patch }), [send]),
    remove: useCallback((id) => send("DELETE", { id }), [send]),
  };
}

const NONE: Purchase[] = [];
