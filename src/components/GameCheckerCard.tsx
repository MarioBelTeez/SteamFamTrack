"use client";

import { confirmAction } from "@/components/ConfirmDialog";
import {
  FormEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  EnrichedStoreGame,
  FamilyWishlistGame,
  SteamGameCheckResult,
} from "@/lib/steam-check";
import {
  FairnessSummary,
  MemberLibrary,
  STEAM_REGIONS,
  SteamRegion,
} from "@/lib/types";
import {
  getAffiliateDeals,
  getTipJarUrl,
  hasAffiliatePartners,
} from "@/lib/monetization";
import {
  spinBatch,
  type BatchAssignment,
  type BatchMember,
} from "@/lib/batch-spin";
import { countOwed, owedByBuyer } from "@/lib/purchases";
import { getActiveSteamSale } from "@/lib/steam-sales";
import {
  CartBar,
  formatMoney,
  type BatchPerson,
} from "@/components/BatchSpin";
import { CartBudgetPanel } from "@/components/CartBudgetPanel";
import { BuySteps, type BuyStep } from "@/components/buy/BuySteps";
import { ReceiptBoard } from "@/components/buy/ReceiptBoard";
import {
  type BudgetBlock,
  CartToggle,
  DealCard,
  StoreHeaderImage,
  StorePrice,
} from "@/components/buy/DealCard";
import { MemberFace } from "@/components/FairShareWall";
import { SpinScreen } from "@/components/spin/SpinScreen";
import { useFamilyCart } from "@/components/useFamilyCart";
import { useLiveSpin } from "@/components/useLiveSpin";
import { usePurchases } from "@/components/usePurchases";
import {
  budgetKeyForMember,
  gameBudgetBlock,
  gameBudgetBlockLabel,
  hasActiveBudgets,
  summarizeCartBudgets,
} from "@/lib/cart-budget";
import { cartItemKey, isAddedBy, type FamilyCartItem } from "@/lib/family-cart";
import {
  AlertTriangle,
  Dices,
  Loader2,
  Search,
  Star,
  X,
} from "lucide-react";

type RouletteMode = "fairness" | "equal";
type BrowserTab = "discounts" | "wishlists" | "starred";
interface LocalSpin {
  id: string;
  assignments: BatchAssignment[];
  members: BatchMember[];
  people: Map<string, BatchPerson>;
  headerImages: Map<number, string>;
  claimed: boolean;
}
type SortMode = "popular" | "discount" | "price-asc" | "price-desc";

const SORT_LABELS: Record<SortMode, string> = {
  popular: "Popular",
  discount: "Biggest discount",
  "price-asc": "Lowest price",
  "price-desc": "Highest price",
};

function sortGames<T extends EnrichedStoreGame>(items: T[], mode: SortMode): T[] {
  if (mode === "popular") return items;
  const price = (g: EnrichedStoreGame) => (g.isFree ? 0 : g.finalPriceCents);
  const sorted = [...items];
  if (mode === "discount") {
    sorted.sort((a, b) => b.discountPercent - a.discountPercent);
  } else if (mode === "price-asc") {
    sorted.sort((a, b) => price(a) - price(b));
  } else {
    sorted.sort((a, b) => price(b) - price(a));
  }
  return sorted;
}

interface ClaimedGameEntry {
  byName: string;
  at: string;
}

type ClaimedGamesMap = Record<string, ClaimedGameEntry>;

const STARRED_STORAGE_KEY = "sft_starred_games_v1";
const CLAIMED_STORAGE_KEY = "sft_claimed_games_v1";

interface GameCheckerCardProps {
  activeLibraries: MemberLibrary[];
  waitlistLibraries: MemberLibrary[];
  region: SteamRegion;
  fairness?: FairnessSummary;
  currentUserName?: string;
  currentUserSteamId64?: string;
  /** Saved family the viewer belongs to; its cart is shared with the other members. */
  familySlug?: string;
  familyRole?: "owner" | "active" | "waitlist";
}

function toEnrichedStoreGame(r: SteamGameCheckResult): EnrichedStoreGame {
  return {
    appid: r.appid,
    name: r.name,
    headerImage: r.headerImage,
    storeUrl: r.storeUrl,
    isFree: r.isFree,
    familySharingSupported: r.familySharingSupported,
    discountPercent: r.priceOverview?.discountPercent ?? 0,
    initialFormatted: r.priceOverview?.initialFormatted ?? "",
    finalFormatted: r.isFree ? "Free" : r.priceOverview?.finalFormatted ?? "",
    finalPriceCents: r.priceOverview
      ? Math.round(r.priceOverview.final * 100)
      : 0,
  };
}

function buildAnnouncementText(result: SteamGameCheckResult): string {
  const priceLabel = result.isFree
    ? "Free"
    : result.priceOverview?.finalFormatted || "Price N/A";
  const discount = result.priceOverview?.discountPercent ?? 0;
  const pricePart =
    discount > 0 ? `${priceLabel}, -${discount}%` : priceLabel;
  return `🛒 I'll buy ${result.name} (${pricePart}) for the Steam Family! ${result.storeUrl}`;
}

function loadStarredFromStorage(): EnrichedStoreGame[] {
  try {
    const raw = window.localStorage.getItem(STARRED_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is EnrichedStoreGame =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof item.appid === "number" &&
        typeof item.name === "string"
    );
  } catch {
    return [];
  }
}

function saveStarredToStorage(games: EnrichedStoreGame[]): void {
  try {
    window.localStorage.setItem(STARRED_STORAGE_KEY, JSON.stringify(games));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function loadClaimedFromStorage(): ClaimedGamesMap {
  try {
    const raw = window.localStorage.getItem(CLAIMED_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const clean: ClaimedGamesMap = {};
    for (const [key, val] of Object.entries(parsed)) {
      if (
        val &&
        typeof val === "object" &&
        typeof (val as ClaimedGameEntry).byName === "string" &&
        typeof (val as ClaimedGameEntry).at === "string"
      ) {
        clean[key] = {
          byName: (val as ClaimedGameEntry).byName,
          at: (val as ClaimedGameEntry).at,
        };
      }
    }
    return clean;
  } catch {
    return {};
  }
}

function saveClaimedToStorage(claimed: ClaimedGamesMap): void {
  try {
    window.localStorage.setItem(CLAIMED_STORAGE_KEY, JSON.stringify(claimed));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red";
const mainButton =
  "inline-flex min-h-13 cursor-pointer items-center justify-center gap-2 bg-bt-red px-8 py-2 font-condensed text-xl font-bold text-bt-on-accent transition-colors [clip-path:polygon(12px_0,100%_0,calc(100%_-_12px)_100%,0_100%)] hover:bg-bt-red-hover disabled:cursor-not-allowed disabled:opacity-50 focus-visible:underline focus-visible:decoration-2 focus-visible:underline-offset-4";
const quietButton = `inline-flex min-h-11 cursor-pointer items-center gap-2 font-condensed text-lg font-bold text-white underline decoration-bt-red decoration-2 underline-offset-4 transition-colors hover:text-bt-red disabled:cursor-not-allowed disabled:opacity-50 ${focus}`;

/** Loading, trouble or nothing to show, with at most one way out. */
function Notice({
  children,
  loading = false,
  action,
}: {
  children: ReactNode;
  loading?: boolean;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-6 gap-y-2 border-l-4 border-bt-red bg-bt-surface px-6 py-6 font-sans text-lg text-bt-muted max-lg:px-4"
    >
      {loading && <Loader2 className="h-6 w-6 animate-spin text-bt-red" aria-hidden="true" />}
      <p className="min-w-0 max-w-[70ch]">{children}</p>
      {action && (
        <button type="button" onClick={action.onClick} className={quietButton}>
          {action.label}
        </button>
      )}
    </div>
  );
}

/** The answer in a few words: does the family need to buy this? */
function verdictFor(game: SteamGameCheckResult, ownerCount: number): string {
  if (ownerCount > 0) {
    return game.familySharingSupported
      ? "You already have it"
      : "Owned, but it can't be shared";
  }
  if (game.isFree) return "It's free, just grab it";
  return game.familySharingSupported
    ? "Nobody has it, one copy does it"
    : "Everyone needs their own copy";
}

export function GameCheckerCard({
  activeLibraries,
  waitlistLibraries,
  region,
  fairness,
  currentUserName,
  currentUserSteamId64,
  familySlug,
  familyRole,
}: GameCheckerCardProps) {
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SteamGameCheckResult | null>(null);
  const [rouletteMode, setRouletteMode] = useState<RouletteMode>("fairness");
  const [excludeOwnersFromRoulette, setExcludeOwnersFromRoulette] =
    useState(true);
  const [spinning, setSpinning] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number | null>(null);
  const [winnerId, setWinnerId] = useState<string | null>(null);

  const [starredGames, setStarredGames] = useState<EnrichedStoreGame[]>([]);
  const [claimedGames, setClaimedGames] = useState<ClaimedGamesMap>({});
  const [justClaimedState, setJustClaimedState] = useState<{
    appid: number;
    copied: boolean;
  } | null>(null);

  const [activeTab, setActiveTab] = useState<BrowserTab>("discounts");
  const [hideOwnedFilter, setHideOwnedFilter] = useState(false);
  const [familyShareOnlyFilter, setFamilyShareOnlyFilter] = useState(false);
  const [discounts, setDiscounts] = useState<EnrichedStoreGame[]>([]);
  const [discountsLoading, setDiscountsLoading] = useState(false);
  const [discountsError, setDiscountsError] = useState<string | null>(null);

  const [wishlists, setWishlists] = useState<FamilyWishlistGame[]>([]);
  const [wishlistPrivateMembers, setWishlistPrivateMembers] = useState<
    string[]
  >([]);
  const [wishlistsLoading, setWishlistsLoading] = useState(false);
  const [wishlistsError, setWishlistsError] = useState<string | null>(null);

  const [sortMode, setSortMode] = useState<SortMode>("popular");
  const [priceCap, setPriceCap] = useState("");
  const [eventMode, setEventMode] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("steamft-event-mode-v1");
      if (saved === "1") queueMicrotask(() => setEventMode(true));
    } catch {
      // ignore storage errors
    }
  }, []);

  const budgetMembers = useMemo(
    () =>
      activeLibraries.map((lib) => ({
        memberId: lib.member.id,
        steamId64: lib.steamId64,
        name: lib.personaName || lib.member.name,
      })),
    [activeLibraries]
  );

  // Shared carts charge whoever is signed in, so find that account on the roster.
  const viewerMember = useMemo(
    () =>
      currentUserSteamId64
        ? budgetMembers.find((m) => m.steamId64 === currentUserSteamId64)
        : undefined,
    [budgetMembers, currentUserSteamId64]
  );

  const regionCurrency = STEAM_REGIONS[region].currency;
  // Saved-family members always have the 50% cap enforced; elsewhere only with budgets on.
  const enforceBudgetCap =
    Boolean(familySlug) && (familyRole === "owner" || familyRole === "active")
      ? true
      : eventMode;
  const {
    items: cartItems,
    games: cart,
    budgets: cartBudgets,
    shared: cartShared,
    error: cartError,
    budgetRejectTick,
    clearError: clearCartError,
    toggle: rawToggleCart,
    remove: removeFromCart,
    removeClaimed: removeClaimedFromCart,
    canRemove: canRemoveFromCart,
    clear: clearCart,
    setBudget: setCartBudget,
    clearBudgets: clearCartBudgets,
  } = useFamilyCart({
    familySlug,
    role: familyRole,
    userName: currentUserName,
    userSteamId64: currentUserSteamId64,
    currency: regionCurrency,
    enforceBudgetCap,
    userOnRoster: budgetMembers.length > 0 ? Boolean(viewerMember) : undefined,
    isOwner: familyRole === "owner",
  });

  // Whose 50% wheel cap a new pick is charged to.
  //  - Shared (saved-family) cart: whoever is signed in (web Steam/Discord login, or the
  //    Discord Activity participant). The server decides from the session, not from us.
  //  - The family owner may switch to adding for a member who isn't signed in (secondary).
  //  - Local cart (no login): the "adding as" member chosen on this device.
  const isFamilyOwner = cartShared && familyRole === "owner";
  const viewerKey = cartShared && viewerMember ? budgetKeyForMember(viewerMember) : undefined;

  const [localActorKey, setLocalActorKey] = useState<string>("");
  const localActor = useMemo(() => {
    if (cartShared || budgetMembers.length === 0) return null;
    const chosen =
      budgetMembers.find((m) => budgetKeyForMember(m) === localActorKey) ??
      budgetMembers.find(
        (m) => Boolean(currentUserSteamId64) && m.steamId64 === currentUserSteamId64
      ) ??
      budgetMembers[0];
    return { key: budgetKeyForMember(chosen), name: chosen.name };
  }, [cartShared, budgetMembers, localActorKey, currentUserSteamId64]);

  // Owner only: members (other than the owner) with a Steam account the pick can be saved to.
  // Who has never signed in is not recorded anywhere, so every other member is offered.
  const ownerProxyOptions = useMemo(
    () =>
      isFamilyOwner
        ? budgetMembers
            .filter(
              (m) =>
                /^\d{17}$/.test(m.steamId64 ?? "") && m.steamId64 !== currentUserSteamId64
            )
            .map((m) => ({ key: m.steamId64 as string, name: m.name }))
        : [],
    [isFamilyOwner, budgetMembers, currentUserSteamId64]
  );
  const [ownerProxyKey, setOwnerProxyKey] = useState<string | null>(null);
  const ownerProxy =
    (eventMode || hasActiveBudgets(cartBudgets)) && ownerProxyKey
      ? (ownerProxyOptions.find((o) => o.key === ownerProxyKey) ?? null)
      : null;

  const chargedKey = cartShared ? (ownerProxy?.key ?? viewerKey) : localActor?.key;

  const toggleCart = useCallback(
    (game: EnrichedStoreGame) => {
      if (cartShared) {
        if (ownerProxy) rawToggleCart(game, ownerProxy);
        else rawToggleCart(game);
      } else if (localActor) {
        rawToggleCart(game, localActor);
      } else {
        rawToggleCart(game);
      }
    },
    [cartShared, ownerProxy, localActor, rawToggleCart]
  );

  // Grey out games the next pick can't afford, using the same actor and rule as toggleCart
  // (useFamilyCart charges the passed actor, else the signed-in account).
  const pickActor = cartShared ? ownerProxy : localActor;
  const pickActorKey = pickActor?.key ?? currentUserSteamId64 ?? "";
  const pickActorName = pickActor?.name ?? currentUserName ?? "Someone";
  const pickForOtherName =
    pickActor && pickActor.key !== currentUserSteamId64 ? pickActor.name : undefined;
  const budgetBlockFor = useCallback(
    (game: EnrichedStoreGame): BudgetBlock | null => {
      if (!enforceBudgetCap || !pickActorKey) return null;
      const block = gameBudgetBlock(cartItems, cartBudgets, pickActorKey, game, pickActorName);
      if (!block) return null;
      return {
        label: gameBudgetBlockLabel(block, pickForOtherName),
        detail:
          block.reason === "no-budget"
            ? "set it in Budgets"
            : `${formatMoney(block.shortCents, regionCurrency)} short`,
      };
    },
    [
      enforceBudgetCap,
      pickActorKey,
      pickActorName,
      pickForOtherName,
      cartItems,
      cartBudgets,
      regionCurrency,
    ]
  );

  const budgetSummary = useMemo(
    () => summarizeCartBudgets(cartItems, budgetMembers, cartBudgets),
    [cartItems, budgetMembers, cartBudgets]
  );

  // In a shared family, active DB budgets keep budgets on for everyone so the
  // UI never disagrees with server-side 50% cap enforcement.
  const effectiveEventMode = cartShared
    ? eventMode || budgetSummary.active
    : eventMode;
  const canToggleEventMode = !(
    cartShared &&
    budgetSummary.active &&
    familyRole !== "owner"
  );

  const removableCount = cartItems.filter(canRemoveFromCart).length;
  // A family member who doesn't own the family only ever clears their own games.
  const clearsOwnOnly = cartShared && familyRole !== "owner";

  const askClearCart = async () => {
    const count = `${removableCount} ${removableCount === 1 ? "game" : "games"}`;
    const byOthers = cartShared
      ? cartItems.filter((item) => item.addedBySteamId64 !== currentUserSteamId64).length
      : 0;
    const ok = await confirmAction(
      clearsOwnOnly
        ? {
            title: "Clear your games?",
            body: `This takes the ${count} you added out of the family cart. Everyone else's games stay.`,
            confirmLabel: "Clear mine",
          }
        : {
            title: "Clear the whole cart?",
            body:
              byOthers > 0
                ? `This removes all ${count} for everyone, including ${byOthers} added by other people. It can't be undone.`
                : `This removes ${count}. It can't be undone.`,
            confirmLabel: "Clear cart",
          }
    );
    if (ok) clearCart();
  };

  const askRemoveFromCart = async (item: FamilyCartItem) => {
    // Your own game is one click to add back; someone else's would be charged to you instead.
    if (cartShared && item.addedBySteamId64 !== currentUserSteamId64) {
      const ok = await confirmAction({
        title: `Remove ${item.addedByName}'s game?`,
        body: `${item.game.name} will leave the family cart.`,
        confirmLabel: "Remove",
      });
      if (!ok) return;
    }
    removeFromCart(item);
  };

  const askClearBudgets = async () => {
    const ok = await confirmAction({
      title: "Reset all budgets?",
      body: cartShared
        ? "This clears the budget of every family member. The games in the cart stay."
        : "This clears every budget on this device. The games in the cart stay.",
      confirmLabel: "Reset budgets",
    });
    if (ok) clearCartBudgets();
  };

  const toggleEventMode = useCallback(async () => {
    if (!canToggleEventMode) return;
    const next = !effectiveEventMode;
    if (!next) {
      const clearsBudgets = cartShared && budgetSummary.active;
      const ok = await confirmAction({
        title: "Turn off budgets?",
        body: clearsBudgets
          ? "This clears the budget of every family member. The games in the cart stay."
          : "They stop counting until you turn them back on. The games in the cart stay.",
        confirmLabel: "Turn off",
        cancelLabel: "Keep them",
      });
      if (!ok) return;
    }
    setEventMode(next);
    try {
      window.localStorage.setItem("steamft-event-mode-v1", next ? "1" : "0");
    } catch {
      // ignore storage errors
    }
    if (!next && cartShared && budgetSummary.active) {
      clearCartBudgets();
    }
  }, [
    canToggleEventMode,
    effectiveEventMode,
    cartShared,
    budgetSummary.active,
    clearCartBudgets,
  ]);

  const avatarBySteamIdOrName = useMemo(() => {
    const bySid = new Map<string, string>();
    const byName = new Map<string, string>();
    for (const lib of activeLibraries) {
      if (!lib.avatarUrl) continue;
      if (lib.steamId64) bySid.set(lib.steamId64, lib.avatarUrl);
      const display = (lib.personaName || lib.member.name).trim().toLowerCase();
      if (display) byName.set(display, lib.avatarUrl);
    }
    return { bySid, byName };
  }, [activeLibraries]);
  const [step, setStep] = useState<Exclude<BuyStep, "spin">>("budgets");
  /** The last spin on this screen, kept as it was: the cart and budgets change after it. */
  const [batch, setBatch] = useState<LocalSpin | null>(null);
  const [batchOpen, setBatchOpen] = useState(false);
  /** The spin that was reopened from the Receipt step, so its wheels are skipped. */
  const [receiptOf, setReceiptOf] = useState<string | null>(null);
  const [activeSale, setActiveSale] =
    useState<ReturnType<typeof getActiveSteamSale>>(null);

  useEffect(() => {
    // Client clock only, so SSR never disagrees with the browser.
    queueMicrotask(() => {
      setActiveSale(getActiveSteamSale());
    });
  }, []);

  const liveSpinEnabled = cartShared && Boolean(familySlug);
  const {
    liveSpin,
    lastSpin: lastLiveSpin,
    reopen: reopenLiveSpin,
    serverNow,
    starting: liveSpinStarting,
    error: liveSpinError,
    startSpin: startLiveSpinSession,
    markClaimed: markLiveSpinClaimed,
    dismiss: dismissLiveSpin,
  } = useLiveSpin({
    familySlug,
    enabled: liveSpinEnabled,
  });

  // Who still has to buy what, for families that share a cart.
  const {
    purchases,
    loaded: purchasesLoaded,
    busy: purchasesBusy,
    error: purchasesError,
    saveSpin,
    correct: correctPurchase,
    remove: removePurchase,
  } = usePurchases(liveSpinEnabled ? familySlug : undefined);
  const owedById = useMemo(() => {
    const owed = owedByBuyer(purchases, regionCurrency);
    return new Map(activeLibraries.map((l) => [l.member.id, owed.get(l.steamId64) ?? 0]));
  }, [purchases, regionCurrency, activeLibraries]);
  const owedGames = purchases.filter((p) => p.status === "owed").length;

  const spinTimersRef = useRef<number[]>([]);
  const checkAbortRef = useRef<AbortController | null>(null);
  const claimFeedbackTimerRef = useRef<number | null>(null);
  const spotlightRef = useRef<HTMLDivElement | null>(null);
  const rouletteRef = useRef<HTMLDivElement | null>(null);

  const clearSpinTimers = useCallback(() => {
    for (const timer of spinTimersRef.current) {
      window.clearTimeout(timer);
    }
    spinTimersRef.current = [];
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      setStarredGames(loadStarredFromStorage());
      setClaimedGames(loadClaimedFromStorage());
    });

    return () => {
      clearSpinTimers();
      checkAbortRef.current?.abort();
      if (claimFeedbackTimerRef.current !== null) {
        window.clearTimeout(claimFeedbackTimerRef.current);
      }
    };
  }, [clearSpinTimers]);

  const fetchDiscounts = useCallback(async (targetRegion: SteamRegion, signal?: AbortSignal) => {
    setDiscountsLoading(true);
    setDiscountsError(null);
    try {
      const res = await fetch(
        `/api/steam/discounts?region=${encodeURIComponent(targetRegion)}`,
        { signal }
      );
      const data = (await res.json()) as {
        items?: EnrichedStoreGame[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || "Failed to load Steam discounts");
      }
      setDiscounts(data.items ?? []);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setDiscountsError(
        err instanceof Error ? err.message : "Failed to load Steam discounts"
      );
    } finally {
      if (!signal?.aborted) {
        setDiscountsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => {
      if (!controller.signal.aborted) {
        void fetchDiscounts(region, controller.signal);
      }
    });
    return () => controller.abort();
  }, [region, fetchDiscounts]);

  const wishlistMembersPayload = useMemo(
    () =>
      activeLibraries.map((l) => ({
        memberId: l.member.id,
        name: l.personaName || l.member.name,
        steamId64: l.steamId64,
      })),
    [activeLibraries]
  );

  const wishlistMembersKey = useMemo(
    () =>
      wishlistMembersPayload
        .map((m) => `${m.memberId}:${m.steamId64}:${m.name}`)
        .join("|"),
    [wishlistMembersPayload]
  );

  const fetchWishlists = useCallback(
    async (
      targetRegion: SteamRegion,
      members: Array<{ memberId: string; name: string; steamId64: string }>,
      signal?: AbortSignal
    ) => {
      if (members.length === 0) {
        setWishlists([]);
        setWishlistPrivateMembers([]);
        setWishlistsError(null);
        setWishlistsLoading(false);
        return;
      }

      setWishlistsLoading(true);
      setWishlistsError(null);
      try {
        const res = await fetch("/api/steam/wishlists", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ region: targetRegion, members }),
          signal,
        });
        const data = (await res.json()) as {
          items?: FamilyWishlistGame[];
          privateMembers?: string[];
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error || "Failed to load family wishlists");
        }
        setWishlists(data.items ?? []);
        setWishlistPrivateMembers(data.privateMembers ?? []);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setWishlistsError(
          err instanceof Error ? err.message : "Failed to load family wishlists"
        );
      } finally {
        if (!signal?.aborted) {
          setWishlistsLoading(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => {
      if (!controller.signal.aborted) {
        void fetchWishlists(region, wishlistMembersPayload, controller.signal);
      }
    });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [region, wishlistMembersKey, fetchWishlists]);

  const runCheck = useCallback(
    async (searchQuery: string, targetRegion: SteamRegion = region) => {
      const trimmed = searchQuery.trim();
      if (!trimmed) return;

      checkAbortRef.current?.abort();
      const controller = new AbortController();
      checkAbortRef.current = controller;

      clearSpinTimers();
      setSpinning(false);
      setHighlightedIndex(null);
      setWinnerId(null);
      setLoading(true);
      setError(null);
      try {
        const res = await fetch("/api/steam/check", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: trimmed, region: targetRegion }),
          signal: controller.signal,
        });
        const data = (await res.json()) as SteamGameCheckResult & {
          error?: string;
        };
        if (controller.signal.aborted) return;
        if (!res.ok) {
          throw new Error(data.error || "Failed to check game");
        }
        setResult(data);
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Failed to check game");
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    },
    [clearSpinTimers, region]
  );

  // Re-fetch currently inspected game when the active Steam pricing region changes
  useEffect(() => {
    if (!result || result.region === region) return;
    queueMicrotask(() => {
      void runCheck(String(result.appid), region);
    });
  }, [region, result, runCheck]);

  // Cancel any in-flight roulette spin if the active family roster changes
  useEffect(() => {
    clearSpinTimers();
    queueMicrotask(() => {
      setSpinning(false);
      setHighlightedIndex(null);
      setWinnerId(null);
    });
  }, [wishlistMembersKey, clearSpinTimers]);

  function inspectFromBrowser(appid: number) {
    spotlightRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
    void runCheck(String(appid));
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void runCheck(query);
  }

  const toggleStar = useCallback((game: EnrichedStoreGame) => {
    setStarredGames((prev) => {
      const exists = prev.some((item) => item.appid === game.appid);
      const next = exists
        ? prev.filter((item) => item.appid !== game.appid)
        : [game, ...prev];
      saveStarredToStorage(next);
      return next;
    });
  }, []);

  const starredAppIds = useMemo(
    () => new Set(starredGames.map((g) => g.appid)),
    [starredGames]
  );

  const ownedByAppId = useMemo(() => {
    const map = new Map<number, string[]>();
    for (const lib of activeLibraries) {
      const ownerName = lib.personaName || lib.member.name;
      for (const game of lib.games) {
        const list = map.get(game.appid);
        if (list) {
          if (!list.includes(ownerName)) list.push(ownerName);
        } else {
          map.set(game.appid, [ownerName]);
        }
      }
    }
    return map;
  }, [activeLibraries]);

  const handleAnnounceClaim = useCallback(
    async (gameResult: SteamGameCheckResult) => {
      const byName =
        currentUserName || activeLibraries[0]?.member.name || "Me";
      const nextEntry: ClaimedGameEntry = {
        byName,
        at: new Date().toISOString(),
      };
      setClaimedGames((prev) => {
        const next: ClaimedGamesMap = {
          ...prev,
          [String(gameResult.appid)]: nextEntry,
        };
        saveClaimedToStorage(next);
        return next;
      });

      const announcement = buildAnnouncementText(gameResult);
      let copied = false;
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(announcement);
          copied = true;
        }
      } catch {
        // Clipboard access may be blocked in non-HTTPS contexts
      }

      if (claimFeedbackTimerRef.current !== null) {
        window.clearTimeout(claimFeedbackTimerRef.current);
      }
      setJustClaimedState({ appid: gameResult.appid, copied });
      claimFeedbackTimerRef.current = window.setTimeout(() => {
        setJustClaimedState(null);
      }, 3200);
    },
    [activeLibraries, currentUserName]
  );

  const handleUnclaim = useCallback((appid: number) => {
    setClaimedGames((prev) => {
      const next = { ...prev };
      delete next[String(appid)];
      saveClaimedToStorage(next);
      return next;
    });
    setJustClaimedState((prev) => (prev?.appid === appid ? null : prev));
  }, []);

  const ownership = useMemo(() => {
    if (!result) return { activeOwners: [], waitlistOwners: [] };
    const activeOwners = activeLibraries.filter((lib) =>
      lib.games.some((g) => g.appid === result.appid)
    );
    const waitlistOwners = waitlistLibraries.filter((lib) =>
      lib.games.some((g) => g.appid === result.appid)
    );
    return { activeOwners, waitlistOwners };
  }, [result, activeLibraries, waitlistLibraries]);

  const activeOwnerIdSet = useMemo(
    () => new Set(ownership.activeOwners.map((o) => o.member.id)),
    [ownership.activeOwners]
  );

  const canExcludeOwners =
    activeOwnerIdSet.size > 0 && activeOwnerIdSet.size < activeLibraries.length;

  const rouletteEntries = useMemo(() => {
    if (activeLibraries.length === 0) return [];
    const eligibleLibraries =
      canExcludeOwners && excludeOwnersFromRoulette
        ? activeLibraries.filter((lib) => !activeOwnerIdSet.has(lib.member.id))
        : activeLibraries;

    const weighted = eligibleLibraries.map((lib) => {
      const fairnessMember = fairness?.members.find(
        (m) => m.memberId === lib.member.id
      );
      // Games they still have to buy count as given already.
      const delta =
        (fairnessMember?.deltaFromAverageValue ?? 0) + (owedById.get(lib.member.id) ?? 0) / 100;
      const weight =
        rouletteMode === "equal"
          ? 1
          : Math.max(10, delta < 0 ? Math.abs(delta) + 50 : 25);
      const displayName = lib.personaName || lib.member.name;
      return {
        memberId: lib.member.id,
        displayName,
        avatarUrl: lib.avatarUrl,
        weight,
        isUpNext: fairnessMember?.isUpNext ?? false,
        alreadyOwns: activeOwnerIdSet.has(lib.member.id),
      };
    });

    const totalWeight = weighted.reduce((sum, entry) => sum + entry.weight, 0);
    return weighted.map((entry) => {
      const odds = totalWeight > 0 ? (entry.weight / totalWeight) * 100 : 0;
      const oddsLabel = `${odds.toFixed(1).replace(/\.0$/, "")}%`;
      return {
        ...entry,
        odds,
        oddsLabel,
      };
    });
  }, [
    activeLibraries,
    fairness,
    rouletteMode,
    canExcludeOwners,
    excludeOwnersFromRoulette,
    activeOwnerIdSet,
    owedById,
  ]);

  const selectedWinner = useMemo(
    () => rouletteEntries.find((entry) => entry.memberId === winnerId) ?? null,
    [rouletteEntries, winnerId]
  );

  function handleModeChange(nextMode: RouletteMode) {
    if (nextMode === rouletteMode) return;
    clearSpinTimers();
    setSpinning(false);
    setHighlightedIndex(null);
    setWinnerId(null);
    setRouletteMode(nextMode);
  }

  function handleToggleExcludeOwners() {
    clearSpinTimers();
    setSpinning(false);
    setHighlightedIndex(null);
    setWinnerId(null);
    setExcludeOwnersFromRoulette((prev) => !prev);
  }

  function spinRoulette() {
    if (rouletteEntries.length === 0 || spinning) return;

    clearSpinTimers();
    setWinnerId(null);
    setSpinning(true);

    const totalWeight = rouletteEntries.reduce(
      (sum, entry) => sum + entry.weight,
      0
    );
    let roll = Math.random() * totalWeight;
    let winnerIdx = rouletteEntries.length - 1;
    for (let i = 0; i < rouletteEntries.length; i++) {
      roll -= rouletteEntries[i].weight;
      if (roll <= 0) {
        winnerIdx = i;
        break;
      }
    }

    const n = rouletteEntries.length;
    const startIdx =
      highlightedIndex !== null ? (highlightedIndex + 1) % n : 0;
    const baseSteps = n === 1 ? 6 : Math.max(14, n * 3);
    const offset = (winnerIdx - startIdx + n) % n;
    const remainder = (baseSteps - 1) % n;
    const steps = baseSteps + ((offset - remainder + n) % n);

    const rawDelays = Array.from({ length: steps }, (_, i) => {
      const t = steps > 1 ? i / (steps - 1) : 1;
      return 38 + 185 * t * t;
    });
    const rawTotal = rawDelays.slice(1).reduce((sum, d) => sum + d, 0);
    const targetDurationMs = n === 1 ? 650 : 1400;
    const scale = rawTotal > 0 ? targetDurationMs / rawTotal : 1;

    setHighlightedIndex(startIdx);
    let elapsed = 0;
    for (let i = 1; i < steps; i++) {
      const idx = (startIdx + i) % n;
      const isLast = i === steps - 1;
      elapsed += rawDelays[i] * scale;
      const timer = window.setTimeout(() => {
        setHighlightedIndex(idx);
        if (isLast) {
          setSpinning(false);
          setWinnerId(rouletteEntries[winnerIdx].memberId);
        }
      }, elapsed);
      spinTimersRef.current.push(timer);
    }
  }

  // Merge fresh live pricing from current discounts/wishlists onto bookmarked Starred entries
  const livePriceByAppId = useMemo(() => {
    const map = new Map<number, EnrichedStoreGame>();
    for (const item of wishlists) {
      map.set(item.appid, item);
    }
    for (const item of discounts) {
      map.set(item.appid, item);
    }
    return map;
  }, [discounts, wishlists]);

  const hydratedStarredGames = useMemo(
    () =>
      starredGames.map((item) => livePriceByAppId.get(item.appid) ?? item),
    [starredGames, livePriceByAppId]
  );

  const priceCapCents = useMemo(() => {
    const n = Number(priceCap.replace(",", "."));
    return priceCap.trim() !== "" && Number.isFinite(n) && n >= 0
      ? Math.round(n * 100)
      : null;
  }, [priceCap]);

  const matchesBrowserFilters = useCallback(
    (item: EnrichedStoreGame) => {
      if (hideOwnedFilter && (ownedByAppId.get(item.appid)?.length ?? 0) > 0) {
        return false;
      }
      if (
        familyShareOnlyFilter &&
        !item.isFree &&
        !item.familySharingSupported
      ) {
        return false;
      }
      if (
        priceCapCents !== null &&
        !item.isFree &&
        item.finalPriceCents > priceCapCents
      ) {
        return false;
      }
      return true;
    },
    [hideOwnedFilter, familyShareOnlyFilter, ownedByAppId, priceCapCents]
  );

  const filteredDiscounts = useMemo(
    () => sortGames(discounts.filter(matchesBrowserFilters), sortMode),
    [discounts, matchesBrowserFilters, sortMode]
  );
  const filteredWishlists = useMemo(
    () => sortGames(wishlists.filter(matchesBrowserFilters), sortMode),
    [wishlists, matchesBrowserFilters, sortMode]
  );
  const filteredStarred = useMemo(
    () => sortGames(hydratedStarredGames.filter(matchesBrowserFilters), sortMode),
    [hydratedStarredGames, matchesBrowserFilters, sortMode]
  );
  const hasBrowserFilters =
    hideOwnedFilter || familyShareOnlyFilter || priceCapCents !== null;

  function clearBrowserFilters() {
    setHideOwnedFilter(false);
    setFamilyShareOnlyFilter(false);
    setPriceCap("");
  }

  // Who in the family wishlisted each game, so deals can show it too.
  const wishedByAppId = useMemo(() => {
    const map = new Map<number, FamilyWishlistGame["wishedBy"]>();
    for (const item of wishlists) map.set(item.appid, item.wishedBy);
    return map;
  }, [wishlists]);

  const avatarById = useMemo(() => {
    const map = new Map<string, string | undefined>();
    for (const lib of activeLibraries) map.set(lib.member.id, lib.avatarUrl);
    return map;
  }, [activeLibraries]);

  // ---- Spin cart -------------------------------------------------------
  // Per game: whether the person picking has their own copy, and who else has one.
  const cartCopiesByAppId = useMemo(() => {
    const map = new Map<number, { own: boolean; others: string[] }>();
    for (const item of cartItems) {
      const copies = map.get(item.game.appid) ?? { own: false, others: [] };
      if (isAddedBy(item, pickActorKey, pickActorName)) copies.own = true;
      else copies.others.push(item.addedByName);
      map.set(item.game.appid, copies);
    }
    return map;
  }, [cartItems, pickActorKey, pickActorName]);

  const batchMembers = useMemo<BatchMember[]>(
    () =>
      activeLibraries.map((lib) => {
        const fairnessMember = fairness?.members.find(
          (m) => m.memberId === lib.member.id
        );
        const member: BatchMember = {
          memberId: lib.member.id,
          name: lib.personaName || lib.member.name,
          baseDelta:
            rouletteMode === "fairness"
              ? fairnessMember?.deltaFromAverageValue ?? 0
              : 0,
          budgetCents:
            // Turned off, budgets are hidden, so they can't decide anything either.
            effectiveEventMode
              ? (cartBudgets[budgetKeyForMember({ memberId: lib.member.id, steamId64: lib.steamId64 })] ?? 0)
              : 0,
        };
        return countOwed(member, owedById.get(lib.member.id) ?? 0, rouletteMode === "fairness");
      }),
    [activeLibraries, fairness, rouletteMode, cartBudgets, effectiveEventMode, owedById]
  );

  const batchPeople = useMemo(() => {
    const map = new Map<string, BatchPerson>();
    for (const lib of activeLibraries) {
      map.set(lib.member.id, {
        memberId: lib.member.id,
        name: lib.personaName || lib.member.name,
        avatarUrl: lib.avatarUrl,
      });
    }
    return map;
  }, [activeLibraries]);

  const ownerIdsByAppId = useMemo(() => {
    const map = new Map<number, string[]>();
    for (const lib of activeLibraries) {
      for (const g of lib.games) {
        const list = map.get(g.appid);
        if (list) list.push(lib.member.id);
        else map.set(g.appid, [lib.member.id]);
      }
    }
    return map;
  }, [activeLibraries]);

  const budgetsDecide = batchMembers.some((m) => (m.budgetCents ?? 0) > 0);
  /** Spinning now would treat it as a spin without budgets, and charge people twice. */
  const budgetsUsedUp = effectiveEventMode && budgetSummary.active && !budgetsDecide;
  const batchModeLabel = `${budgetsDecide ? "Budget" : rouletteMode === "fairness" ? "Fairness" : "Equal"} odds${
    excludeOwnersFromRoulette ? ", owners skipped" : ""
  }`;

  const runBatchSpin = useCallback(() => {
    if (cartItems.length === 0 || batchMembers.length === 0 || budgetsUsedUp) return;
    const games = cartItems.map(({ game: g, addedBySteamId64 }) => ({
      appid: g.appid,
      name: g.name,
      priceCents: g.isFree ? 0 : g.finalPriceCents,
      ownerIds: ownerIdsByAppId.get(g.appid) ?? [],
      addedBy: addedBySteamId64,
    }));
    const assignments = spinBatch(games, batchMembers, {
      excludeOwners: excludeOwnersFromRoulette,
    }).map((a) => ({ ...a, currency: regionCurrency }));

    if (liveSpinEnabled) {
      const headerImages: Record<string, string> = {};
      for (const g of cart) {
        if (g.headerImage) headerImages[String(g.appid)] = g.headerImage;
      }
      const membersPayload = batchMembers.map((m) => ({
        ...m,
        avatarUrl: batchPeople.get(m.memberId)?.avatarUrl,
      }));
      void startLiveSpinSession({
        modeLabel: batchModeLabel,
        members: membersPayload,
        assignments,
        headerImages,
      });
      return;
    }

    setBatch({
      id: `local-${Date.now()}`,
      assignments,
      members: batchMembers,
      people: batchPeople,
      headerImages: new Map(cart.map((g) => [g.appid, g.headerImage])),
      claimed: false,
    });
    setBatchOpen(true);
  }, [
    cart,
    cartItems,
    batchMembers,
    batchPeople,
    batchModeLabel,
    budgetsUsedUp,
    regionCurrency,
    ownerIdsByAppId,
    excludeOwnersFromRoulette,
    liveSpinEnabled,
    startLiveSpinSession,
  ]);

  const localSpin = batchOpen ? batch : null;
  const openSpinId = liveSpin?.spinId ?? localSpin?.id ?? null;
  const lastSpinId = (liveSpinEnabled ? lastLiveSpin?.spinId : batch?.id) ?? null;
  const activeModalAssignments = (liveSpin ?? localSpin)?.assignments ?? null;
  const activeModalPeople = useMemo(() => {
    if (!liveSpin) return localSpin?.people ?? batchPeople;
    const map = new Map<string, BatchPerson>();
    for (const m of liveSpin.members) {
      map.set(m.memberId, {
        memberId: m.memberId,
        name: m.name,
        avatarUrl: m.avatarUrl ?? batchPeople.get(m.memberId)?.avatarUrl,
      });
    }
    return map;
  }, [liveSpin, localSpin, batchPeople]);
  const liveHeaderImages = useMemo(() => {
    const map = new Map<number, string>();
    for (const [k, v] of Object.entries(liveSpin?.headerImages ?? {})) {
      const id = Number(k);
      if (Number.isInteger(id)) map.set(id, v);
    }
    return map;
  }, [liveSpin]);

  const saveBatchClaims = useCallback(() => {
    if (!activeModalAssignments) return;
    const at = new Date().toISOString();
    setClaimedGames((prev) => {
      const next: ClaimedGamesMap = { ...prev };
      const namesByAppId = new Map<number, string[]>();
      for (const a of activeModalAssignments) {
        const person = a.memberId ? activeModalPeople.get(a.memberId) : undefined;
        if (person) {
          namesByAppId.set(a.appid, [...(namesByAppId.get(a.appid) ?? []), person.name]);
        }
      }
      for (const [appid, names] of namesByAppId) {
        next[String(appid)] = { byName: names.join(", "), at };
      }
      saveClaimedToStorage(next);
      return next;
    });
    // Only the copies that were just claimed leave the cart; anything a family member added
    // while the spin was open stays.
    removeClaimedFromCart(
      activeModalAssignments
        .filter((a) => a.memberId)
        .map((a) => ({ appid: a.appid, addedBySteamId64: a.addedBy }))
    );
    if (liveSpin) {
      void markLiveSpinClaimed(liveSpin.spinId);
    } else {
      setBatch((prev) => prev && { ...prev, claimed: true });
    }
  }, [
    activeModalAssignments,
    activeModalPeople,
    removeClaimedFromCart,
    liveSpin,
    markLiveSpinClaimed,
  ]);

  function closeSpin() {
    if (liveSpin) dismissLiveSpin();
    setBatchOpen(false);
  }

  function openReceipt() {
    setReceiptOf(lastSpinId);
    if (liveSpinEnabled) reopenLiveSpin();
    else setBatchOpen(true);
  }

  function goToStep(next: Exclude<BuyStep, "spin">) {
    setStep(next);
    window.scrollTo({ top: 0 });
  }

  function goToReceipt() {
    closeSpin();
    goToStep("receipt");
  }

  /** Puts the spin on the family's receipt, then takes its games out of the cart. */
  async function saveReceipt(): Promise<boolean> {
    if (!liveSpin) return false;
    const firstTime = liveSpin.status !== "claimed";
    if (!(await saveSpin(liveSpin.spinId, regionCurrency))) return false;
    // An older spin was taken out of the cart when it was claimed.
    if (firstTime) saveBatchClaims();
    goToReceipt();
    return true;
  }

  const onReceipt = (spinId: string) => purchases.some((p) => p.spinId === spinId);
  const lastSpinUnsaved =
    purchasesLoaded &&
    Boolean(lastLiveSpin?.assignments.some((a) => a.memberId && a.priceCents > 0)) &&
    !onReceipt(lastLiveSpin?.spinId ?? "");

  const regionInfo = STEAM_REGIONS[region];
  const resultClaim = result ? claimedGames[String(result.appid)] : undefined;
  const resultStarred = result ? starredAppIds.has(result.appid) : false;
  const resultGame = result ? toEnrichedStoreGame(result) : null;
  const resultCopies = result ? cartCopiesByAppId.get(result.appid) : undefined;
  const resultDeals = result && !result.isFree ? getAffiliateDeals(result.name) : [];
  const resultAlternatives = (result?.alternatives ?? []).filter(
    (alt) => alt.appid !== result?.appid
  );

  const spinButtonLabel = liveSpinStarting
    ? "Starting the spin..."
    : cartItems.length === 1
      ? "Spin 1 game"
      : `Spin all ${cartItems.length} games`;
  const spinBlockedBecause =
    cartItems.length === 0
      ? "Add a game to the cart first"
      : batchMembers.length === 0
        ? "Add family members first"
        : liveSpinStarting
          ? "The spin is starting"
          : budgetsUsedUp
            ? "Every budget is taken by games people still have to buy"
            : undefined;

  const filtersOut = hasBrowserFilters
    ? { label: "Clear filters", onClick: clearBrowserFilters }
    : undefined;

  const dealGrid = (
    games: Array<EnrichedStoreGame & Partial<Pick<FamilyWishlistGame, "wishedBy">>>
  ) => (
    <div className="grid grid-cols-1 gap-x-7 gap-y-10 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 max-lg:gap-y-7">
      {games.map((item) => (
        <DealCard
          key={item.appid}
          game={item}
          isStarred={starredAppIds.has(item.appid)}
          isClaimed={Boolean(claimedGames[String(item.appid)])}
          owners={ownedByAppId.get(item.appid) ?? []}
          isSelected={result?.appid === item.appid}
          wishedBy={item.wishedBy ?? wishedByAppId.get(item.appid)}
          inCart={cartCopiesByAppId.get(item.appid)?.own ?? false}
          cartOthers={cartCopiesByAppId.get(item.appid)?.others}
          budgetBlock={budgetBlockFor(item)}
          onInspect={inspectFromBrowser}
          onToggleStar={toggleStar}
          onToggleCart={toggleCart}
        />
      ))}
    </div>
  );

  return (
    <div className="space-y-7">
      <BuySteps
        className="text-white"
        step={step}
        blocked={{
          spin: spinBlockedBecause,
          receipt:
            lastSpinId || purchases.length > 0
              ? undefined
              : "Spin first, then see who buys what here",
        }}
        onStep={(next) => {
          if (next === "spin") runBatchSpin();
          else if (next === "receipt" && !liveSpinEnabled) openReceipt();
          else setStep(next);
        }}
      />

      {step === "cart" && (
        <div className="space-y-14 max-lg:space-y-10">
          <section aria-labelledby="check-title">
            <h3
              id="check-title"
              className="origin-left -rotate-2 text-balance font-display text-[clamp(3.25rem,6.6vw,8rem)] leading-[0.88] text-white"
            >
              What are we buying?
            </h3>
            <form
              onSubmit={handleSubmit}
              className="mt-8 flex items-end gap-5 max-lg:mt-6 max-md:flex-col max-md:items-stretch max-md:gap-3"
            >
              <div className="relative min-w-0 flex-1">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-0 top-1/2 h-9 w-9 -translate-y-1/2 text-bt-red max-lg:h-7 max-lg:w-7"
                />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Game name or Steam link"
                  aria-label="Game name, Steam link or app number"
                  className="h-20 w-full border-b-4 border-bt-border bg-transparent pl-14 pr-2 font-condensed text-4xl font-bold text-white transition-colors placeholder:text-bt-muted focus:border-bt-red focus:outline-none max-lg:h-16 max-lg:pl-10 max-lg:text-2xl"
                />
              </div>
              <button type="submit" disabled={loading || !query.trim()} className={mainButton}>
                {loading ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Checking
                  </>
                ) : (
                  "Check game"
                )}
              </button>
            </form>
            {error && (
              <p role="alert" className="mt-4 border-l-4 border-bt-red pl-4 font-sans text-lg text-white">
                {error}
              </p>
            )}
          </section>

          {/* The checked game. The ref stays mounted so a check can scroll to it. */}
          <div ref={spotlightRef} className="scroll-mt-20 empty:hidden">
            {result && resultGame && (
              <section
                aria-labelledby="result-title"
                className="grid gap-x-12 gap-y-6 bg-bt-surface p-8 lg:grid-cols-[minmax(0,460px)_minmax(0,1fr)] max-lg:p-4"
              >
                <div className="min-w-0">
                  <div className="relative aspect-[460/215] w-full bg-bt-bg">
                    <StoreHeaderImage
                      key={result.headerImage}
                      src={result.headerImage}
                      alt=""
                      appid={result.appid}
                    />
                    {result.priceOverview && result.priceOverview.discountPercent > 0 && (
                      <span className="absolute -bottom-3 left-4 -rotate-3 bg-bt-red px-3 pb-0.5 pt-1.5 font-display text-5xl leading-none text-bt-on-accent">
                        -{result.priceOverview.discountPercent}%
                      </span>
                    )}
                  </div>
                  <p className="mt-6 font-condensed text-4xl font-bold leading-none tabular-nums text-white">
                    <StorePrice {...resultGame} />
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-x-6">
                    <a
                      href={result.storeUrl}
                      target="_blank"
                      rel="noreferrer"
                      title={`App ${result.appid}`}
                      className={quietButton}
                    >
                      Open on Steam
                    </a>
                    {resultDeals.map((deal) => (
                      <a
                        key={deal.id}
                        href={deal.url}
                        target="_blank"
                        rel="noopener noreferrer sponsored"
                        className={quietButton}
                      >
                        {deal.label}
                      </a>
                    ))}
                  </div>
                  {resultDeals.length > 0 && (
                    <p className="mt-1 font-sans text-base text-bt-muted">
                      SteamFT may earn a small commission from these stores, at no extra cost to you.
                    </p>
                  )}
                </div>

                <div className="min-w-0">
                  <h3
                    id="result-title"
                    className="break-words font-condensed text-2xl font-bold leading-tight text-white"
                  >
                    {result.name}
                  </h3>
                  <p className="mt-2 origin-left -rotate-1 text-balance font-display text-[clamp(2.5rem,4.4vw,5rem)] leading-[0.92] text-white">
                    {verdictFor(result, ownership.activeOwners.length)}
                  </p>
                  <p className="mt-4 max-w-[62ch] font-sans text-lg leading-relaxed text-bt-muted">
                    {ownership.activeOwners.length > 0 && (
                      <>
                        Owned by{" "}
                        <strong className="font-semibold text-bt-ink">
                          {ownership.activeOwners
                            .map((o) => o.personaName || o.member.name)
                            .join(", ")}
                        </strong>
                        .{" "}
                      </>
                    )}
                    {ownership.waitlistOwners.length > 0 && (
                      <>
                        On the waitlist, owned by{" "}
                        <strong className="font-semibold text-bt-ink">
                          {ownership.waitlistOwners
                            .map((o) => o.personaName || o.member.name)
                            .join(", ")}
                        </strong>
                        .{" "}
                      </>
                    )}
                    {result.familySharingNote}
                  </p>
                  {resultClaim && (
                    <p className="mt-3 font-sans text-lg text-white">
                      {resultClaim.byName} said they&apos;ll buy it.
                    </p>
                  )}

                  <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
                    <CartToggle
                      name={result.name}
                      inCart={resultCopies?.own ?? false}
                      othersCount={resultCopies?.others.length ?? 0}
                      block={budgetBlockFor(resultGame)}
                      onToggle={() => toggleCart(resultGame)}
                      main
                      className="min-h-13 px-8 text-xl"
                    />
                    <button
                      type="button"
                      onClick={() => handleAnnounceClaim(result)}
                      title="Copies a message you can paste to the others"
                      className={quietButton}
                    >
                      {justClaimedState?.appid === result.appid
                        ? justClaimedState.copied
                          ? "Message copied"
                          : "Claimed"
                        : resultClaim
                          ? "Copy the message again"
                          : "I'll buy this one"}
                    </button>
                    {resultClaim && (
                      <button
                        type="button"
                        onClick={() => handleUnclaim(result.appid)}
                        className={quietButton}
                      >
                        Undo that
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => toggleStar(resultGame)}
                      aria-pressed={resultStarred}
                      className={quietButton}
                    >
                      <Star
                        aria-hidden="true"
                        className={`h-5 w-5 ${resultStarred ? "fill-bt-red text-bt-red" : ""}`}
                      />
                      {resultStarred ? "Starred" : "Star it for later"}
                    </button>
                  </div>
                </div>

                {activeLibraries.length > 0 && (
                  <div ref={rouletteRef} className="border-t-2 border-bt-border pt-6 lg:col-span-2">
                    <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
                      <h4 className="font-display text-4xl leading-none text-white">
                        Spin for just this one
                      </h4>
                      <div className="-ml-3 flex flex-wrap items-center">
                        <div role="group" aria-label="How the odds work" className="flex">
                          {(
                            [
                              ["fairness", "Fair odds"],
                              ["equal", "Same odds"],
                            ] as const
                          ).map(([mode, label]) => (
                            <button
                              key={mode}
                              type="button"
                              onClick={() => handleModeChange(mode)}
                              aria-pressed={rouletteMode === mode}
                              className={`min-h-11 cursor-pointer border-b-[3px] px-3 font-condensed text-lg font-bold transition-colors ${focus} ${
                                rouletteMode === mode
                                  ? "border-bt-red text-white"
                                  : "border-transparent text-bt-muted hover:text-white"
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                        {canExcludeOwners && (
                          <label className="ml-3 inline-flex min-h-11 cursor-pointer items-center gap-2.5 font-sans text-base text-white">
                            <input
                              type="checkbox"
                              checked={excludeOwnersFromRoulette}
                              onChange={handleToggleExcludeOwners}
                              className="h-5 w-5 accent-bt-red"
                            />
                            Leave out who owns it
                          </label>
                        )}
                      </div>
                    </div>
                    <p className="mt-2 font-sans text-base text-bt-muted">
                      {rouletteMode === "fairness"
                        ? "Whoever is further behind on their share gets a bigger chance."
                        : "Everyone gets the same chance."}
                    </p>
                    <ul className="mt-4 grid gap-x-10 sm:grid-cols-2">
                      {rouletteEntries.map((entry, idx) => {
                        const lit =
                          (spinning && highlightedIndex === idx) ||
                          (!spinning && selectedWinner?.memberId === entry.memberId);
                        return (
                          <li
                            key={entry.memberId}
                            className={`flex items-center gap-3 border-l-4 py-1.5 pl-3 font-condensed text-xl font-bold ${
                              lit ? "border-bt-red bg-bt-elevated text-white" : "border-transparent text-bt-muted"
                            }`}
                          >
                            <MemberFace
                              name={entry.displayName}
                              avatarUrl={entry.avatarUrl ?? ""}
                              className="h-10 w-10 text-base"
                            />
                            <span className="min-w-0 flex-1 truncate">{entry.displayName}</span>
                            <span className="pr-3 tabular-nums">{entry.oddsLabel}</span>
                          </li>
                        );
                      })}
                    </ul>
                    <div className="mt-5 flex flex-wrap items-center gap-x-8 gap-y-3">
                      <button
                        type="button"
                        onClick={spinRoulette}
                        disabled={spinning}
                        className={`inline-flex min-h-12 cursor-pointer items-center gap-2 border-2 border-bt-red px-6 font-condensed text-lg font-bold text-white transition-colors hover:bg-bt-red hover:text-bt-on-accent disabled:cursor-not-allowed disabled:opacity-60 ${focus}`}
                      >
                        <Dices className="h-5 w-5" aria-hidden="true" />
                        {spinning ? "Spinning" : selectedWinner ? "Spin again" : "Spin"}
                      </button>
                      <p
                        aria-live="polite"
                        className="min-w-0 -rotate-1 break-words font-display text-4xl leading-none text-white"
                      >
                        {selectedWinner && !spinning
                          ? `${selectedWinner.displayName} buys it`
                          : ""}
                      </p>
                    </div>
                  </div>
                )}

                {resultAlternatives.length > 0 && (
                  <div className="border-t-2 border-bt-border pt-5 lg:col-span-2">
                    <p className="font-condensed text-xl font-bold text-white">Not this one?</p>
                    <div className="mt-1 flex flex-wrap gap-x-6">
                      {resultAlternatives.map((alt) => (
                        <button
                          key={alt.appid}
                          type="button"
                          onClick={() => void runCheck(String(alt.appid))}
                          className={`${quietButton} text-left`}
                        >
                          {alt.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            )}
          </div>

          <section aria-label="Games to pick from">
            {activeSale && (
              <div className="relative isolate mb-8 flex flex-wrap items-end justify-between gap-x-12 gap-y-2 px-8 pb-10 pt-7 max-lg:mb-6 max-lg:px-4 max-lg:pb-8 max-lg:pt-5">
                <div
                  aria-hidden="true"
                  className="absolute inset-0 -z-10 bg-bt-red [clip-path:polygon(0_0,100%_0,100%_calc(100%_-_20px),0_100%)]"
                />
                <p className="origin-left -rotate-1 font-display text-[clamp(2.5rem,4.6vw,5.5rem)] leading-[0.9] text-bt-on-accent">
                  {activeSale.name}
                </p>
                <p className="max-w-[44ch] font-sans text-lg leading-snug text-bt-on-accent">
                  {activeSale.daysLeft} {activeSale.daysLeft === 1 ? "day" : "days"} left, until{" "}
                  {activeSale.endsAt.toLocaleDateString(undefined, {
                    day: "numeric",
                    month: "long",
                  })}
                  . Add a few deals, then spin: the wheel splits the cart by money.
                </p>
              </div>
            )}

            <div className="mb-8 flex flex-wrap items-center justify-between gap-x-8 gap-y-3 border-b border-bt-border max-lg:mb-6 max-lg:pb-4">
              <div
                id="sft-game-browser"
                role="tablist"
                aria-label="Game browser tabs"
                className="-ml-3 flex flex-wrap max-lg:ml-0 max-lg:w-full"
              >
                {(
                  [
                    ["discounts", "Deals", discounts.length],
                    ["wishlists", "Wishlists", wishlists.length],
                    ["starred", "Starred", starredGames.length],
                  ] as const
                ).map(([tab, label, total]) => (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === tab}
                    onClick={() => setActiveTab(tab)}
                    className={`min-h-14 cursor-pointer border-b-4 px-3 font-condensed text-2xl font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-bt-red max-lg:flex-1 max-lg:px-1 max-lg:text-xl ${
                      activeTab === tab
                        ? "border-bt-red text-white"
                        : "border-transparent text-bt-muted hover:text-white"
                    }`}
                  >
                    {label}
                    {total > 0 && <span className="ml-2 tabular-nums text-bt-muted">{total}</span>}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 font-sans text-base text-white">
                <label className="inline-flex min-h-11 cursor-pointer items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={hideOwnedFilter}
                    onChange={() => setHideOwnedFilter((prev) => !prev)}
                    className="h-5 w-5 accent-bt-red"
                  />
                  Hide owned
                </label>
                <label className="inline-flex min-h-11 cursor-pointer items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={familyShareOnlyFilter}
                    onChange={() => setFamilyShareOnlyFilter((prev) => !prev)}
                    className="h-5 w-5 accent-bt-red"
                  />
                  Can be shared
                </label>
                <label className="inline-flex min-h-11 items-center gap-1.5 border border-bt-border bg-bt-surface px-3 focus-within:border-bt-red">
                  <span className="text-bt-muted">Up to {regionInfo.symbol}</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={priceCap}
                    onChange={(e) => setPriceCap(e.target.value.replace(/[^0-9.,]/g, ""))}
                    placeholder="any"
                    aria-label={`Maximum price in ${regionInfo.currency}`}
                    className="w-14 bg-transparent text-base text-white outline-none placeholder:text-bt-muted"
                  />
                </label>
                <select
                  value={sortMode}
                  onChange={(e) => setSortMode(e.target.value as SortMode)}
                  aria-label="Sort games"
                  className="min-h-11 cursor-pointer border border-bt-border bg-bt-surface px-3 font-condensed text-lg font-bold text-white focus:border-bt-red focus:outline-none"
                >
                  {(Object.keys(SORT_LABELS) as SortMode[]).map((m) => (
                    <option key={m} value={m}>
                      {SORT_LABELS[m]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {activeTab === "discounts" &&
              (discountsLoading ? (
                <Notice loading>Getting today&apos;s deals from Steam.</Notice>
              ) : discountsError ? (
                <Notice action={{ label: "Try again", onClick: () => void fetchDiscounts(region) }}>
                  {discountsError}
                </Notice>
              ) : discounts.length === 0 ? (
                <Notice>
                  Steam shows no deals for {regionInfo.label} right now. You can still check any game
                  by name above.
                </Notice>
              ) : filteredDiscounts.length === 0 ? (
                <Notice action={filtersOut}>Your filters hide all {discounts.length} deals.</Notice>
              ) : (
                dealGrid(filteredDiscounts)
              ))}

            {activeTab === "wishlists" && (
              <div className="space-y-6">
                {wishlistPrivateMembers.length > 0 && (
                  <p className="font-sans text-base text-bt-muted">
                    Wishlist empty or private:{" "}
                    <strong className="font-semibold text-bt-ink">
                      {wishlistPrivateMembers.join(", ")}
                    </strong>
                    .
                  </p>
                )}
                {activeLibraries.length === 0 ? (
                  <Notice>Add members to your family to see what everyone wants.</Notice>
                ) : wishlistsLoading ? (
                  <Notice loading>Reading everyone&apos;s Steam wishlist.</Notice>
                ) : wishlistsError ? (
                  <Notice
                    action={{
                      label: "Try again",
                      onClick: () => void fetchWishlists(region, wishlistMembersPayload),
                    }}
                  >
                    {wishlistsError}
                  </Notice>
                ) : wishlists.length === 0 ? (
                  <Notice>Nobody in the family has a public wishlist with games on it.</Notice>
                ) : filteredWishlists.length === 0 ? (
                  <Notice action={filtersOut}>
                    Your filters hide all {wishlists.length} wished games.
                  </Notice>
                ) : (
                  dealGrid(filteredWishlists)
                )}
              </div>
            )}

            {activeTab === "starred" &&
              (hydratedStarredGames.length === 0 ? (
                <Notice>Nothing starred yet. Press the star on a game to keep it here.</Notice>
              ) : filteredStarred.length === 0 ? (
                <Notice action={filtersOut}>
                  Your filters hide all {hydratedStarredGames.length} starred games.
                </Notice>
              ) : (
                dealGrid(filteredStarred)
              ))}

            {(hasAffiliatePartners() || Boolean(getTipJarUrl())) && (
              <p className="mt-8 font-sans text-base text-bt-muted">
                {hasAffiliatePartners()
                  ? "Some store links may earn SteamFT a small commission, at no extra cost to you."
                  : "SteamFT is free and open source. Tips help pay for the server."}{" "}
                {getTipJarUrl() && (
                  <a
                    href={getTipJarUrl()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`text-white underline decoration-bt-red decoration-2 underline-offset-4 hover:text-bt-red ${focus}`}
                  >
                    Support on Ko-fi
                  </a>
                )}
              </p>
            )}
          </section>

          <section id="sft-cart" aria-labelledby="cart-title" className="scroll-mt-24">
            <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-2 border-b-4 border-bt-red pb-4">
              <h3 id="cart-title" className="font-display text-6xl leading-none text-white max-lg:text-5xl">
                Your cart
              </h3>
              {cart.length > 0 && (
                <p className="font-display text-6xl leading-none tabular-nums text-white max-lg:text-5xl">
                  {formatMoney(
                    cart.reduce((sum, g) => sum + (g.isFree ? 0 : g.finalPriceCents), 0),
                    regionInfo.currency
                  )}
                </p>
              )}
            </div>
            <p className="mt-3 font-sans text-lg text-bt-muted">
              {cartItems.length === 0
                ? "Nothing in it yet. Add a game, then spin to split the buying between you."
                : cartShared
                  ? "The whole family sees this cart."
                  : "Saved on this device only."}
            </p>

            {cartItems.length > 0 && (
              <>
                <ul className="mt-4 divide-y divide-bt-border">
                  {cartItems.map((item) => {
                    const adderAvatar =
                      (item.addedBySteamId64
                        ? avatarBySteamIdOrName.bySid.get(item.addedBySteamId64)
                        : undefined) ??
                      avatarBySteamIdOrName.byName.get(item.addedByName.trim().toLowerCase());
                    return (
                      <li
                        key={cartItemKey(item)}
                        className="flex items-center gap-5 py-3 max-lg:gap-3"
                      >
                        <span className="block aspect-[460/215] w-40 shrink-0 bg-bt-surface max-lg:w-24">
                          <StoreHeaderImage
                            src={item.game.headerImage}
                            alt=""
                            appid={item.game.appid}
                          />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-2 font-condensed text-xl font-bold leading-tight text-white">
                            {item.game.name}
                          </p>
                          <p className="mt-0.5 flex min-w-0 items-center gap-2 font-sans text-base text-bt-muted">
                            <MemberFace
                              name={item.addedByName}
                              avatarUrl={adderAvatar ?? ""}
                              className="h-6 w-6 text-base max-lg:hidden"
                            />
                            <span className="min-w-0 truncate">
                              Added by {item.addedByName}
                              {item.game.familySharingSupported ? "" : ". Can't be shared"}
                            </span>
                          </p>
                        </div>
                        <p className="shrink-0 text-right font-condensed text-xl font-bold leading-tight tabular-nums text-white">
                          {item.game.isFree ? "Free" : item.game.finalFormatted}
                          {item.game.discountPercent > 0 && (
                            <span className="block text-base text-bt-red">
                              {item.game.discountPercent}% off
                            </span>
                          )}
                        </p>
                        {canRemoveFromCart(item) && (
                          <button
                            type="button"
                            onClick={() => void askRemoveFromCart(item)}
                            aria-label={`Remove ${item.game.name} from cart, added by ${item.addedByName}`}
                            className={`inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center text-bt-muted transition-colors hover:text-bt-red ${focus}`}
                          >
                            <X className="h-6 w-6" />
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
                <div className="mt-6 flex flex-wrap items-center gap-x-8 gap-y-3">
                  <button
                    type="button"
                    onClick={runBatchSpin}
                    disabled={Boolean(spinBlockedBecause)}
                    className={mainButton}
                  >
                    {spinButtonLabel}
                  </button>
                  {removableCount > 0 && (
                    <button type="button" onClick={() => void askClearCart()} className={quietButton}>
                      {clearsOwnOnly ? "Clear my games" : "Clear cart"}
                    </button>
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {step === "budgets" && (
        <div className="space-y-10 max-lg:space-y-8">
          <CartBudgetPanel
            summary={budgetSummary}
            currency={regionInfo.currency}
            shared={cartShared}
            canEditAll={!cartShared || familyRole === "owner"}
            eventMode={effectiveEventMode}
            canToggleEventMode={canToggleEventMode}
            onToggleEventMode={() => void toggleEventMode()}
            budgetRejectTick={budgetRejectTick}
            currentUserSteamId64={currentUserSteamId64}
            avatarById={avatarById}
            owedById={owedById}
            viewerKey={viewerKey}
            chargedKey={chargedKey}
            localActor={
              localActor && budgetMembers.length > 1
                ? { key: localActor.key, onSelect: setLocalActorKey }
                : undefined
            }
            ownerProxy={
              ownerProxyOptions.length > 0
                ? {
                    options: ownerProxyOptions,
                    selectedKey: ownerProxy?.key ?? null,
                    onSelect: setOwnerProxyKey,
                  }
                : undefined
            }
            onSetBudget={setCartBudget}
            onClearBudgets={() => void askClearBudgets()}
          />
          <button type="button" onClick={() => goToStep("cart")} className={mainButton}>
            {cartItems.length === 0
              ? "Pick the games"
              : `Go to the cart, ${cartItems.length} ${cartItems.length === 1 ? "game" : "games"} in it`}
          </button>
          {owedGames > 0 && (
            <Notice action={{ label: "See the receipt", onClick: () => goToStep("receipt") }}>
              {owedGames === 1 ? "1 game" : `${owedGames} games`} from earlier spins still
              {owedGames === 1 ? " has" : " have"} to be bought.{" "}
              {budgetsUsedUp
                ? "They take up every budget, so there's nothing left to spin with."
                : "The next spin counts them as paid."}
            </Notice>
          )}
        </div>
      )}

      {step === "receipt" && (
        <div className="space-y-10 max-lg:space-y-8">
          {lastSpinUnsaved && (
            <Notice action={{ label: "Open the last spin", onClick: openReceipt }}>
              The last spin isn&apos;t on the receipt yet. Open it and save it, so nobody forgets
              what they have to buy.
            </Notice>
          )}
          {purchases.length > 0 ? (
            <ReceiptBoard
              purchases={purchases}
              libraries={activeLibraries}
              isOwner={familyRole === "owner"}
              busy={purchasesBusy}
              error={purchasesError}
              onCorrect={correctPurchase}
              onRemove={removePurchase}
            />
          ) : purchasesError ? (
            <Notice>{purchasesError}</Notice>
          ) : !purchasesLoaded ? (
            <Notice loading>Loading the receipt.</Notice>
          ) : (
            !lastSpinUnsaved && (
              <Notice action={{ label: "Go to the cart", onClick: () => goToStep("cart") }}>
                Nobody has to buy anything. Spin the cart and save it to fill the receipt.
              </Notice>
            )
          )}
        </div>
      )}

      {liveSpinError && !openSpinId && (
        <p role="alert" className="text-base text-red-300">
          {liveSpinError}
        </p>
      )}

      {/* Leave room so the fixed cart bar never hides the last row */}
      {step === "cart" && cart.length > 0 && <div aria-hidden="true" className="h-24 max-lg:h-28" />}

      {/* Bottom-right toast for budget cap & cart errors so it is always visible */}
      {cartError && (
        <div
          key={budgetRejectTick > 0 ? `toast-${budgetRejectTick}` : "toast-err"}
          role="alert"
          aria-live="assertive"
          className={`fixed right-4 z-50 max-w-sm border border-bt-red bg-bt-surface/95 backdrop-blur px-4 py-3 shadow-[0_14px_45px_rgba(232,0,45,0.35)] max-lg:left-3 max-lg:right-3 max-lg:max-w-none ${
            step === "cart" && cart.length > 0
              ? "bottom-24 sm:bottom-28 max-lg:bottom-[calc(var(--sft-tabbar-h,0px)+env(safe-area-inset-bottom)+7.5rem)]!"
              : "bottom-5 max-lg:bottom-[calc(var(--sft-tabbar-h,0px)+env(safe-area-inset-bottom)+0.75rem)]!"
          } ${budgetRejectTick > 0 ? "sft-shake-red" : ""}`}
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-bt-red mt-0.5" />
            <p className="text-xs font-medium text-white leading-snug flex-1">
              {cartError}
            </p>
            <button
              type="button"
              onClick={clearCartError}
              aria-label="Dismiss notification"
              className="sft-hit shrink-0 text-bt-muted hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* The Budgets step has its own totals and Spin button. */}
      {step === "cart" && (
      <CartBar
        items={cartItems}
        currency={regionInfo.currency}
        canSpin={!spinBlockedBecause}
        allowances={
          effectiveEventMode && budgetSummary.active
            ? budgetSummary.members.map((m) => ({
                key: m.key,
                name: m.name,
                budgetCents: m.budgetCents,
                capCents: m.capCents,
                remainingCents: m.remainingCents,
                overCapCents: m.overCapCents,
              }))
            : undefined
        }
        selfKey={cartShared ? viewerKey : localActor?.key}
        selfIsViewer={cartShared}
        localActorOptions={
          effectiveEventMode && !cartShared && budgetMembers.length > 1
            ? budgetMembers.map((m) => ({
                key: budgetKeyForMember(m),
                name: m.name,
              }))
            : undefined
        }
        onSelectLocalActor={setLocalActorKey}
        proxyFor={
          effectiveEventMode && ownerProxy
            ? { ...ownerProxy, onStop: () => setOwnerProxyKey(null) }
            : undefined
        }
        budgetRejectTick={budgetRejectTick}
        spinLabel="Spin all"
        onClear={removableCount > 0 ? () => void askClearCart() : undefined}
        clearLabel={clearsOwnOnly ? "Clear mine" : "Clear"}
        isLocked={(item) => !canRemoveFromCart(item)}
        onOpenCart={() => {
          setStep("cart");
          // After the cart is back on the page.
          requestAnimationFrame(() =>
            document
              .getElementById("sft-cart")
              ?.scrollIntoView({ behavior: "smooth", block: "start" })
          );
        }}
        onRemove={(item) => void askRemoveFromCart(item)}
        onSpin={runBatchSpin}
      />
      )}

      {activeModalAssignments && (
        <SpinScreen
          key={openSpinId}
          assignments={activeModalAssignments}
          members={liveSpin ? liveSpin.members : (localSpin?.members ?? batchMembers)}
          people={activeModalPeople}
          currency={regionInfo.currency}
          headerImages={localSpin && !liveSpin ? localSpin.headerImages : liveHeaderImages}
          liveSpin={liveSpin ?? undefined}
          now={liveSpin ? serverNow : undefined}
          startOnReceipt={openSpinId === receiptOf}
          claimed={liveSpin ? liveSpin.status === "claimed" : localSpin?.claimed}
          error={liveSpinError}
          onRespin={spinBlockedBecause ? undefined : runBatchSpin}
          onSaveClaims={saveBatchClaims}
          onSaveReceipt={liveSpin ? saveReceipt : undefined}
          onOpenReceipt={liveSpin && onReceipt(liveSpin.spinId) ? goToReceipt : undefined}
          onGoToStep={(next) => {
            closeSpin();
            setStep(next);
          }}
          onClose={closeSpin}
        />
      )}
    </div>
  );
}
