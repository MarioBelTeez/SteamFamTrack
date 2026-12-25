"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  canAddGameUnderBudget,
  hasActiveBudgets,
  itemPriceCents,
  NOT_ON_ROSTER_MESSAGE,
  parseCartBudgets,
  clampBudgetCents,
  type CartBudgetsMap,
} from "@/lib/cart-budget";
import {
  canEditFamilyCart,
  canRemoveCartItem,
  cartItemKey,
  CART_MAX_ITEMS,
  isAddedBy,
  parseCartItems,
  removeCartCopies,
  toggleCartItem,
  type CartCopy,
  type FamilyCartItem,
} from "@/lib/family-cart";
import type { EnrichedStoreGame } from "@/lib/steam-check";
import { BUDGET_SAVE_DELAY_MS, decideServerCart } from "@/lib/cart-sync";

const LOCAL_CART_KEY = "steamft-cart-v1";
const LOCAL_BUDGETS_KEY = "steamft-cart-budgets-v1";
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

function loadLocalBudgets(): CartBudgetsMap {
  try {
    const raw = window.localStorage.getItem(LOCAL_BUDGETS_KEY);
    return raw ? parseCartBudgets(JSON.parse(raw)) : {};
  } catch {
    return {};
  }
}

function saveLocalBudgets(budgets: CartBudgetsMap): void {
  try {
    window.localStorage.setItem(LOCAL_BUDGETS_KEY, JSON.stringify(budgets));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function formatCentsFallback(cents: number, currency?: string): string {
  if (currency) {
    try {
      return new Intl.NumberFormat(undefined, {
        style: "currency",
        currency,
      }).format(cents / 100);
    } catch {
      // fall through
    }
  }
  return `$${(cents / 100).toFixed(2)}`;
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
  userSteamId64?: string;
  currency?: string;
  enforceBudgetCap?: boolean;
  /**
   * Shared carts: whether the signed-in Steam account is on the family roster (undefined
   * while unknown). Off the roster there is no budget to charge, so paid adds explain why.
   */
  userOnRoster?: boolean;
  /** The signed-in user owns the family (can add for a member who isn't signed in). */
  isOwner?: boolean;
}): {
  items: FamilyCartItem[];
  games: EnrichedStoreGame[];
  budgets: CartBudgetsMap;
  shared: boolean;
  error: string | null;
  budgetRejectTick: number;
  clearError: () => void;
  /**
   * Adds or removes one person's own copy of a game; other members' copies stay. Shared carts charge the signed-in user; `actor` is only for a
   * local cart ("adding as") or the owner adding for a member who isn't signed in.
   */
  toggle: (game: EnrichedStoreGame, actor?: { key?: string; name?: string }) => void;
  /** Takes out exactly this copy. */
  remove: (item: FamilyCartItem) => void;
  /** Takes out a spin's claimed copies, whoever added them, leaving anything added meanwhile. */
  removeClaimed: (copies: CartCopy[]) => void;
  /** Whether this viewer may take the game out (members: their own; owner and local: any). */
  canRemove: (item: FamilyCartItem) => boolean;
  /** Takes out every game this viewer may remove. */
  clear: () => void;
  setBudget: (memberKey: string, budgetCents: number) => void;
  clearBudgets: () => void;
} {
  const {
    familySlug,
    role,
    userName,
    userSteamId64,
    currency,
    enforceBudgetCap = true,
    userOnRoster,
    isOwner = false,
  } = opts;
  const [fellBack, setFellBack] = useState(false);
  const shared = Boolean(familySlug) && canEditFamilyCart(role) && !fellBack;
  const [items, setItems] = useState<FamilyCartItem[]>([]);
  const [budgets, setBudgets] = useState<CartBudgetsMap>({});
  const [error, setError] = useState<string | null>(null);
  const [budgetRejectTick, setBudgetRejectTick] = useState(0);

  const itemsRef = useRef<FamilyCartItem[]>([]);
  const budgetsRef = useRef<CartBudgetsMap>({});
  // Bumped on every local change so a slower poll cannot overwrite a newer cart.
  const versionRef = useRef(0);
  // Cart requests still waiting for a reply, and budget saves waiting for the
  // user to stop clicking: while either is non-zero, no reply may overwrite the screen.
  const inflightRef = useRef(0);
  const budgetTimersRef = useRef(new Map<string, number>());

  const url = familySlug
    ? `/api/families/${encodeURIComponent(familySlug)}/cart`
    : null;

  const commit = useCallback((next: FamilyCartItem[]) => {
    itemsRef.current = next;
    setItems(next);
  }, []);

  const commitBudgets = useCallback((next: CartBudgetsMap) => {
    budgetsRef.current = next;
    setBudgets(next);
  }, []);

  const fallBackToLocal = useCallback(() => {
    saveLocal(itemsRef.current);
    saveLocalBudgets(budgetsRef.current);
    setFellBack(true);
  }, []);

  // Local mode: read this browser's cart and budgets.
  useEffect(() => {
    if (shared) return;
    queueMicrotask(() => {
      commit(loadLocal());
      commitBudgets(loadLocalBudgets());
    });
  }, [shared, commit, commitBudgets]);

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
        const data = (await res.json()) as { items?: unknown; budgets?: unknown };
        if (
          !cancelled &&
          decideServerCart({
            inflight: inflightRef.current,
            pendingSaves: budgetTimersRef.current.size,
            versionNow: versionRef.current,
            versionAtStart: startedAt,
          }) === "apply"
        ) {
          commit(parseCartItems(data.items));
          if (data.budgets !== undefined) {
            commitBudgets(parseCartBudgets(data.budgets));
          }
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
  }, [shared, url, commit, commitBudgets, fallBackToLocal]);

  // A stale reply arrived last: read the cart once more, unless something newer started meanwhile.
  const reconcile = useCallback(async () => {
    if (!url) return;
    const startedAt = versionRef.current;
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) return;
      const fresh = (await res.json()) as { items?: unknown; budgets?: unknown };
      const decision = decideServerCart({
        inflight: inflightRef.current,
        pendingSaves: budgetTimersRef.current.size,
        versionNow: versionRef.current,
        versionAtStart: startedAt,
      });
      if (decision !== "apply") return;
      commit(parseCartItems(fresh.items));
      if (fresh.budgets !== undefined) commitBudgets(parseCartBudgets(fresh.budgets));
    } catch {
      // Keep the screen as it is; the next poll catches up.
    }
  }, [url, commit, commitBudgets]);

  const send = useCallback(
    async (init: RequestInit) => {
      if (!url) return;
      versionRef.current += 1;
      const mine = versionRef.current;
      inflightRef.current += 1;
      let settled = false;
      const settle = () => {
        if (settled) return;
        settled = true;
        inflightRef.current = Math.max(0, inflightRef.current - 1);
      };
      try {
        const res = await fetch(url, {
          ...init,
          headers: { "Content-Type": "application/json" },
        });
        if (FALLBACK_STATUSES.has(res.status)) {
          settle();
          fallBackToLocal();
          return;
        }
        const data = (await res.json().catch(() => ({}))) as {
          items?: unknown;
          budgets?: unknown;
          error?: string;
          rejected?: string;
        };
        settle();
        if (res.ok) {
          // Only the reply to the newest change may touch the screen; an older one would
          // make a budget jump back to a value the user already clicked past.
          const decision = decideServerCart({
            inflight: inflightRef.current,
            pendingSaves: budgetTimersRef.current.size,
            versionNow: versionRef.current,
            versionAtStart: mine,
          });
          if (decision === "apply") {
            commit(parseCartItems(data.items));
            if (data.budgets !== undefined) {
              commitBudgets(parseCartBudgets(data.budgets));
            }
          } else if (decision === "reconcile") {
            void reconcile();
          }
        } else {
          if (
            data.rejected === "over-budget-cap" ||
            data.rejected === "no-budget" ||
            data.rejected === "owner-only"
          ) {
            setBudgetRejectTick((t) => t + 1);
          }
          setError(data.error ?? "Could not update the cart.");
          // Put the server's view back so the screen matches what is saved.
          const again = await fetch(url, { cache: "no-store" }).catch(() => null);
          if (again?.ok && inflightRef.current === 0 && budgetTimersRef.current.size === 0) {
            const fresh = (await again.json()) as {
              items?: unknown;
              budgets?: unknown;
            };
            commit(parseCartItems(fresh.items));
            if (fresh.budgets !== undefined) {
              commitBudgets(parseCartBudgets(fresh.budgets));
            }
          }
        }
      } catch {
        settle();
        setError("Could not reach the server. Your change may not be saved.");
      }
    },
    [url, commit, commitBudgets, fallBackToLocal, reconcile]
  );

  const canRemove = useCallback(
    (item: FamilyCartItem) =>
      !shared || canRemoveCartItem(item, { steamId64: userSteamId64, isOwner }),
    [shared, userSteamId64, isOwner]
  );

  const remove = useCallback(
    (item: FamilyCartItem) => {
      if (!canRemove(item)) {
        setError(
          `${item.addedByName} added this game. Only they or the family owner can remove it.`
        );
        return;
      }
      setError(null);
      versionRef.current += 1;
      const key = cartItemKey(item);
      commit(itemsRef.current.filter((entry) => cartItemKey(entry) !== key));
      if (shared) {
        void send({
          method: "PUT",
          body: JSON.stringify({
            game: item.game,
            inCart: false,
            pickedForSteamId64: item.addedBySteamId64,
          }),
        });
      } else saveLocal(itemsRef.current);
    },
    [shared, canRemove, commit, send]
  );

  const toggle = useCallback(
    (game: EnrichedStoreGame, actor?: { key?: string; name?: string }) => {
      const effectiveKey = actor?.key ?? userSteamId64 ?? "";
      const effectiveName = actor?.name ?? userName ?? "Someone";
      const own = itemsRef.current.find(
        (item) =>
          item.game.appid === game.appid && isAddedBy(item, effectiveKey, effectiveName)
      );
      if (own) {
        remove(own);
        return;
      }
      const whose = actor ? `${effectiveName}'s` : "your";

      // Shared cart, picking as yourself: the pick follows the login, so there must be one
      // that is on this family's roster before a paid game can count against a budget.
      if (
        shared &&
        enforceBudgetCap &&
        !actor &&
        hasActiveBudgets(budgetsRef.current) &&
        itemPriceCents(game) > 0
      ) {
        const problem = !userSteamId64
          ? "Sign in with Steam or Discord so your picks count against your own budget."
          : userOnRoster === false
            ? NOT_ON_ROSTER_MESSAGE +
              (isOwner ? " As the owner you can also use 'Add for a member who isn't signed in' in the Cart tab." : "")
            : null;
        if (problem) {
          setBudgetRejectTick((t) => t + 1);
          setError(problem);
          return;
        }
      }

      if (enforceBudgetCap && effectiveKey) {
        const check = canAddGameUnderBudget(
          itemsRef.current,
          budgetsRef.current,
          effectiveKey,
          game,
          effectiveName
        );
        if (!check.allowed) {
          setBudgetRejectTick((t) => t + 1);
          if (check.reason === "no-budget") {
            setError(
              actor
                ? `Set ${effectiveName}'s wheel budget first before adding paid games.`
                : "Set your wheel budget first before adding paid games."
            );
          } else {
            setError(
              `Over ${whose} 50% wheel cap (${formatCentsFallback(check.capCents, currency)} max on ${formatCentsFallback(check.budgetCents, currency)} budget — ${formatCentsFallback(check.remainingCents, currency)} left).`
            );
          }
          return;
        }
      }

      const next = toggleCartItem(
        itemsRef.current,
        game,
        effectiveName,
        new Date().toISOString(),
        effectiveKey || undefined
      );
      if (next.rejected === "full") {
        setError(`Cart is full (${CART_MAX_ITEMS} games).`);
        return;
      }
      setError(null);
      versionRef.current += 1;
      commit(next.items);
      if (shared) {
        // The server charges the signed-in user; only the owner names someone else (a member
        // who isn't signed in), and the server refuses that from anyone else.
        const pickedForSteamId64 =
          actor?.key &&
          /^\d{17}$/.test(actor.key) &&
          actor.key !== userSteamId64
            ? actor.key
            : undefined;
        void send({
          method: "PUT",
          body: JSON.stringify({ game, inCart: true, pickedForSteamId64 }),
        });
      } else saveLocal(next.items);
    },
    [
      shared,
      userName,
      userSteamId64,
      currency,
      enforceBudgetCap,
      userOnRoster,
      isOwner,
      remove,
      commit,
      send,
    ]
  );

  const setBudget = useCallback(
    (memberKey: string, budgetCents: number) => {
      // The server clamps the same way.
      const clean = clampBudgetCents(budgetCents);
      const isSteamKey = /^\d{17}$/.test(memberKey);
      if (shared && !isSteamKey) {
        // The shared cart stores budgets by Steam account; without one the server would
        // save this amount as the signed-in user's own budget instead.
        setError("This member has no linked Steam account, so their budget cannot be saved to the shared cart.");
        return;
      }
      const next: CartBudgetsMap = { ...budgetsRef.current };
      if (clean > 0) next[memberKey] = clean;
      else delete next[memberKey];
      setError(null);
      versionRef.current += 1;
      commitBudgets(next);
      if (shared) {
        // The screen already shows the new amount. Save once the clicks stop, so five
        // quick taps send one request instead of five racing ones.
        const timers = budgetTimersRef.current;
        const waiting = timers.get(memberKey);
        if (waiting !== undefined) window.clearTimeout(waiting);
        timers.set(
          memberKey,
          window.setTimeout(() => {
            timers.delete(memberKey);
            void send({
              method: "PATCH",
              body: JSON.stringify({
                steamId64: memberKey,
                budgetCents: budgetsRef.current[memberKey] ?? 0,
              }),
            });
          }, BUDGET_SAVE_DELAY_MS)
        );
      } else {
        saveLocalBudgets(next);
      }
    },
    [shared, commitBudgets, send]
  );

  // Leaving the page (or the tab going away) must not drop a budget still waiting to be saved.
  const sendRef = useRef(send);
  useEffect(() => {
    sendRef.current = send;
  }, [send]);
  useEffect(() => {
    const timers = budgetTimersRef.current;
    const flush = () => {
      for (const [memberKey, timer] of timers) {
        window.clearTimeout(timer);
        timers.delete(memberKey);
        void sendRef.current({
          method: "PATCH",
          keepalive: true,
          body: JSON.stringify({
            steamId64: memberKey,
            budgetCents: budgetsRef.current[memberKey] ?? 0,
          }),
        });
      }
    };
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, []);

  const clearBudgets = useCallback(() => {
    setError(null);
    for (const timer of budgetTimersRef.current.values()) window.clearTimeout(timer);
    budgetTimersRef.current.clear();
    versionRef.current += 1;
    commitBudgets({});
    if (shared) {
      void send({
        method: "PATCH",
        body: JSON.stringify({ clearBudgets: true }),
      });
    } else {
      saveLocalBudgets({});
    }
  }, [shared, commitBudgets, send]);

  const removeClaimed = useCallback(
    (copies: CartCopy[]) => {
      if (copies.length === 0) return;
      setError(null);
      versionRef.current += 1;
      commit(removeCartCopies(itemsRef.current, copies));
      if (shared) void send({ method: "DELETE", body: JSON.stringify({ copies, claimed: true }) });
      else saveLocal(itemsRef.current);
    },
    [shared, commit, send]
  );

  const clear = useCallback(() => {
    setError(null);
    versionRef.current += 1;
    commit(itemsRef.current.filter((item) => !canRemove(item)));
    // The server applies the same rule: a member's clear leaves everyone else's games.
    if (shared) void send({ method: "DELETE" });
    else saveLocal([]);
  }, [shared, canRemove, commit, send]);

  const games = useMemo(() => items.map((item) => item.game), [items]);

  // The message shows above the tabs wherever games are added, so let it go by itself.
  useEffect(() => {
    if (!error) return;
    const timer = window.setTimeout(() => setError(null), 8000);
    return () => window.clearTimeout(timer);
  }, [error]);

  const clearError = useCallback(() => setError(null), []);

  return {
    items,
    games,
    budgets,
    shared,
    error,
    budgetRejectTick,
    clearError,
    toggle,
    remove,
    removeClaimed,
    canRemove,
    clear,
    setBudget,
    clearBudgets,
  };
}
