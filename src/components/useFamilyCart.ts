"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  canEditFamilyCart,
  CART_MAX_ITEMS,
  parseCartItems,
  removeCartAppids,
  toggleCartItem,
  type FamilyCartItem,
} from "@/lib/family-cart";
import type { EnrichedStoreGame } from "@/lib/steam-check";

const LOCAL_CART_KEY = "steamft-cart-v1";
const POLL_MS = 20_000;
/** Statuses that mean "this device cannot use the shared cart": quietly use the local one. */
const FALLBACK_STATUSES = new Set([401, 403, 503]);

type Role = "owner" | "active" | "waitlist";

function loadLocal(): FamilyCartItem[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_CART_KEY);
    return raw ? parseCartItems(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

function saveLocal(items: FamilyCartItem[]): void {
  try {
    window.localStorage.setItem(LOCAL_CART_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

/**
 * The spin cart. For a saved family the signed-in member belongs to, it is one list
 * shared with the whole family (server side, refreshed on focus and every 20 s).
 * Otherwise (pasted profiles, signed out, waitlisted, no database) it is kept in this
 * browser so it at least survives a refresh.
 */
export function useFamilyCart(opts: {
  familySlug?: string;
  role?: Role;
  userName?: string;
}): {
  items: FamilyCartItem[];
  games: EnrichedStoreGame[];
  shared: boolean;
  error: string | null;
  toggle: (game: EnrichedStoreGame) => void;
  remove: (appid: number) => void;
  /** Takes out only these games (used after claims), leaving anything added meanwhile. */
  removeMany: (appids: number[]) => void;
  clear: () => void;
} {
  const { familySlug, role, userName } = opts;
  const [fellBack, setFellBack] = useState(false);
  const shared = Boolean(familySlug) && canEditFamilyCart(role) && !fellBack;
  const [items, setItems] = useState<FamilyCartItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  const itemsRef = useRef<FamilyCartItem[]>([]);
  // Bumped on every local change so a slower poll cannot overwrite a newer cart.
  const versionRef = useRef(0);

  const url = familySlug
    ? `/api/families/${encodeURIComponent(familySlug)}/cart`
    : null;

  const commit = useCallback((next: FamilyCartItem[]) => {
    itemsRef.current = next;
    setItems(next);
  }, []);

  const fallBackToLocal = useCallback(() => {
    saveLocal(itemsRef.current);
    setFellBack(true);
  }, []);

  // Local mode: read this browser's cart.
  useEffect(() => {
    if (shared) return;
    queueMicrotask(() => commit(loadLocal()));
  }, [shared, commit]);

  // Shared mode: load, then refetch on focus and on a timer.
  useEffect(() => {
    if (!shared || !url) return;
    let cancelled = false;

    async function refresh() {
      const startedAt = versionRef.current;
      try {
        const res = await fetch(url as string, { cache: "no-store" });
        if (cancelled) return;
        if (FALLBACK_STATUSES.has(res.status)) {
          fallBackToLocal();
          return;
        }
        if (!res.ok) return;
        const data = (await res.json()) as { items?: unknown };
        if (!cancelled && versionRef.current === startedAt) {
          commit(parseCartItems(data.items));
        }
      } catch {
        // Offline or a hiccup: keep the last known cart.
      }
    }

    function onVisible() {
      if (document.visibilityState === "visible") void refresh();
    }

    void refresh();
    const timer = window.setInterval(() => void refresh(), POLL_MS);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [shared, url, commit, fallBackToLocal]);

  const send = useCallback(
    async (init: RequestInit) => {
      if (!url) return;
      versionRef.current += 1;
      try {
        const res = await fetch(url, {
          ...init,
          headers: { "Content-Type": "application/json" },
        });
        if (FALLBACK_STATUSES.has(res.status)) {
          fallBackToLocal();
          return;
        }
        const data = (await res.json().catch(() => ({}))) as {
          items?: unknown;
          error?: string;
        };
        if (res.ok) {
          commit(parseCartItems(data.items));
        } else {
          setError(data.error ?? "Could not update the cart.");
          // Put the server's view back so the screen matches what is saved.
          const again = await fetch(url, { cache: "no-store" }).catch(() => null);
          if (again?.ok) {
            const fresh = (await again.json()) as { items?: unknown };
            commit(parseCartItems(fresh.items));
          }
        }
      } catch {
        setError("Could not reach the server. Your change may not be saved.");
      }
    },
    [url, commit, fallBackToLocal]
  );

  const toggle = useCallback(
    (game: EnrichedStoreGame) => {
      const next = toggleCartItem(itemsRef.current, game, userName || "Someone");
      if (next.rejected === "full") {
        setError(`Cart is full (${CART_MAX_ITEMS} games).`);
        return;
      }
      setError(null);
      versionRef.current += 1;
      commit(next.items);
      if (shared) {
        // Say what we want (in or out), not "flip it": the server's copy may differ from ours.
        void send({
          method: "PUT",
          body: JSON.stringify({ game, inCart: next.added }),
        });
      } else saveLocal(next.items);
    },
    [shared, userName, commit, send]
  );

  const removeMany = useCallback(
    (appids: number[]) => {
      if (appids.length === 0) return;
      setError(null);
      versionRef.current += 1;
      commit(removeCartAppids(itemsRef.current, appids));
      if (shared) void send({ method: "DELETE", body: JSON.stringify({ appids }) });
      else saveLocal(itemsRef.current);
    },
    [shared, commit, send]
  );

  const remove = useCallback(
    (appid: number) => {
      const current = itemsRef.current.find((item) => item.game.appid === appid);
      if (current) toggle(current.game);
    },
    [toggle]
  );

  const clear = useCallback(() => {
    setError(null);
    versionRef.current += 1;
    commit([]);
    if (shared) void send({ method: "DELETE" });
    else saveLocal([]);
  }, [shared, commit, send]);

  const games = useMemo(() => items.map((item) => item.game), [items]);

  // The message shows above the tabs wherever games are added, so let it go by itself.
  useEffect(() => {
    if (!error) return;
    const timer = window.setTimeout(() => setError(null), 8000);
    return () => window.clearTimeout(timer);
  }, [error]);

  return { items, games, shared, error, toggle, remove, removeMany, clear };
}
