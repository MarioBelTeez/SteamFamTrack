"use client";

import { confirmAction } from "@/components/ConfirmDialog";
import {
  FormEvent,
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
import { getActiveSteamSale } from "@/lib/steam-sales";
import { initialOf } from "@/lib/spin-share";
import {
  CartBar,
  formatMoney,
  type BatchPerson,
} from "@/components/BatchSpin";
import { CartBudgetPanel } from "@/components/CartBudgetPanel";
import { BuySteps } from "@/components/buy/BuySteps";
import { SpinScreen } from "@/components/spin/SpinScreen";
import { useFamilyCart } from "@/components/useFamilyCart";
import { useLiveSpin } from "@/components/useLiveSpin";
import {
  budgetKeyForMember,
  gameBudgetBlock,
  gameBudgetBlockLabel,
  summarizeCartBudgets,
} from "@/lib/cart-budget";
import { cartItemKey, isAddedBy, type FamilyCartItem } from "@/lib/family-cart";
import {
  AlertTriangle,
  ArrowUpDown,
  Check,
  Heart,
  Plus,
  Snowflake,
  CheckCircle2,
  Copy,
  Dices,
  ExternalLink,
  Flame,
  Gamepad2,
  Gift,
  Loader2,
  Lock,
  Megaphone,
  RotateCcw,
  Scale,
  Search,
  ShieldAlert,
  ShoppingCart,
  Sparkles,
  Star,
  Tag,
  Trophy,
  Users,
  Wallet,
  X,
  XCircle,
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

interface BrowseBudgetBlock {
  /** "Over budget" */
  label: string;
  /** "€4.00 left" / "Set it in Budgets" */
  detail: string;
}

interface BrowseGameCardProps {
  game: EnrichedStoreGame;
  isStarred: boolean;
  claim?: ClaimedGameEntry;
  owners: string[];
  isSelected: boolean;
  wishedBy?: Array<{ memberId: string; name: string; steamId64: string }>;
  wishCount?: number;
  avatarById?: Map<string, string | undefined>;
  /** The person picking already has their own copy in the cart. */
  inCart: boolean;
  /** Other members with a copy in the cart. */
  cartOthers?: string[];
  /** Set when this game no longer fits the picker's budget: greyed out, add disabled. */
  budgetBlock?: BrowseBudgetBlock | null;
  onInspect: (appid: number) => void;
  onToggleStar: (game: EnrichedStoreGame) => void;
  onToggleCart: (game: EnrichedStoreGame) => void;
}

function StoreHeaderImage({
  src,
  alt,
  appid,
  hoverZoom = false,
}: {
  src: string;
  alt: string;
  appid: number;
  hoverZoom?: boolean;
}) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-bt-bg px-4 text-center">
        <Gamepad2 className="h-7 w-7 text-bt-dim" aria-hidden="true" />
        <span className="font-sans text-[11px] text-bt-dim font-medium">
          No art · app {appid}
        </span>
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
      className={
        hoverZoom
          ? "w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          : "w-full h-full object-cover"
      }
    />
  );
}

function BrowseGameCard({
  game,
  isStarred,
  claim,
  owners,
  isSelected,
  wishedBy,
  wishCount,
  avatarById,
  inCart,
  cartOthers = [],
  budgetBlock,
  onInspect,
  onToggleStar,
  onToggleCart,
}: BrowseGameCardProps) {
  const blocked = Boolean(budgetBlock) && !inCart;
  const blockedReason = blocked && budgetBlock ? `${budgetBlock.label} (${budgetBlock.detail})` : "";
  const cartLabel = inCart
    ? `In cart${cartOthers.length > 0 ? ` ×${cartOthers.length + 1}` : ""}`
    : cartOthers.length === 1
      ? `${cartOthers[0]} added this`
      : cartOthers.length > 1
        ? `${cartOthers.length} added this`
        : null;
  const cartTitle = cartOthers.length > 0 ? `Also in the cart: ${cartOthers.join(", ")}` : undefined;
  const addLabel =
    cartOthers.length > 0
      ? `Add another copy of ${game.name} to cart`
      : `Add ${game.name} to cart`;
  return (
    <article className="relative group">
      {/* Phone: compact row with thumb-sized cart and star buttons */}
      <div
        className={`lg:hidden flex items-stretch border bg-bt-elevated ${
          isSelected || inCart ? "border-bt-red" : "border-bt-border"
        }`}
      >
        <button
          type="button"
          onClick={() => onInspect(game.appid)}
          className="flex min-w-0 flex-1 items-center gap-3 p-2.5 text-left cursor-pointer max-lg:min-h-11 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-bt-red"
        >
          <div
            className={`relative h-[54px] w-[115px] shrink-0 overflow-hidden bg-bt-bg ${
              blocked ? "opacity-45 grayscale" : ""
            }`}
          >
            <StoreHeaderImage
              key={game.headerImage}
              src={game.headerImage}
              alt=""
              appid={game.appid}
            />
            {game.discountPercent > 0 && (
              <span className="absolute left-0 top-0 bg-emerald-400 px-1.5 py-0.5 font-display text-base leading-none text-black">
                -{game.discountPercent}%
              </span>
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div
              className={`line-clamp-2 font-condensed text-base font-bold leading-tight ${
                blocked ? "text-white/60" : "text-white"
              }`}
            >
              {game.name}
            </div>
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              {game.isFree ? (
                <span className="font-display text-base text-emerald-400">FREE</span>
              ) : game.finalFormatted ? (
                <>
                  <span className="font-display text-base text-white">{game.finalFormatted}</span>
                  {game.discountPercent > 0 && game.initialFormatted && (
                    <span className="font-sans text-xs text-bt-dim line-through">
                      {game.initialFormatted}
                    </span>
                  )}
                </>
              ) : (
                <span className="font-sans text-xs text-bt-muted">Price unavailable</span>
              )}
              {!game.isFree &&
                (game.familySharingSupported ? (
                  <span className="inline-flex items-center gap-1 font-sans text-xs text-emerald-300">
                    <CheckCircle2 className="h-3 w-3" /> Shareable
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 font-sans text-xs text-red-200">
                    <ShieldAlert className="h-3 w-3 text-bt-red" /> No sharing
                  </span>
                ))}
            </div>
            {blocked && budgetBlock && (
              <div className="font-sans text-xs font-semibold leading-snug text-amber-300">
                <span>
                  {budgetBlock.label}
                  <span className="block font-medium text-amber-200/80">{budgetBlock.detail}</span>
                </span>
              </div>
            )}
            {(cartLabel || claim || owners.length > 0 || (typeof wishCount === "number" && wishCount > 0) || (wishedBy && wishedBy.length > 0)) && (
              <div className="flex flex-wrap items-center gap-1.5 font-sans text-xs">
                {cartLabel && (
                  <span title={cartTitle} className="bg-white px-1.5 font-bold text-black">
                    {cartLabel}
                  </span>
                )}
                {claim && <span className="bg-bt-red px-1.5 font-bold text-white">Claimed</span>}
                {owners.length > 0 && (
                  <span className="inline-flex items-center gap-1 text-sky-200">
                    <Users className="h-3 w-3" />
                    {owners.length === 1 ? `Owned: ${owners[0]}` : `Owned (${owners.length})`}
                  </span>
                )}
                {wishedBy && wishedBy.length > 0 ? (
                  <span className="inline-flex min-w-0 items-center gap-1 text-pink-300">
                    <Heart className="h-3 w-3 shrink-0 fill-pink-400/80 text-pink-400" />
                    <span className="truncate">{wishedBy.map((w) => w.name).join(", ")}</span>
                  </span>
                ) : typeof wishCount === "number" && wishCount > 0 ? (
                  <span className="inline-flex items-center gap-1 text-pink-300">
                    <Heart className="h-3 w-3 fill-pink-400/80 text-pink-400" />
                    {wishCount} {wishCount === 1 ? "wants" : "want"} this
                  </span>
                ) : null}
              </div>
            )}
          </div>
        </button>
        <div className="flex w-12 shrink-0 flex-col border-l border-bt-border">
          <button
            type="button"
            data-keep-white="true"
            onClick={() => onToggleCart(game)}
            disabled={blocked}
            aria-pressed={inCart}
            aria-label={
              inCart
                ? `Remove ${game.name} from cart`
                : blocked
                  ? `Can't add ${game.name}: ${blockedReason}`
                  : addLabel
            }
            title={blocked ? blockedReason : undefined}
            className={`flex min-h-11 flex-1 items-center justify-center cursor-pointer disabled:cursor-not-allowed disabled:text-white/30 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-bt-red ${
              inCart ? "bg-bt-red text-white" : "text-white/85"
            }`}
          >
            {inCart ? <Check className="h-5 w-5" /> : <Plus className="h-5 w-5" />}
          </button>
          <button
            type="button"
            onClick={() => onToggleStar(game)}
            aria-pressed={isStarred}
            aria-label={isStarred ? `Unstar ${game.name}` : `Star ${game.name}`}
            className="flex min-h-11 flex-1 items-center justify-center border-t border-bt-border cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-amber-400"
          >
            <Star
              className={`h-5 w-5 ${isStarred ? "fill-amber-400 text-amber-400" : "text-bt-muted"}`}
            />
          </button>
        </div>
      </div>

      <div
        className={`max-lg:hidden sft-panel p5-frame-interactive h-full ${
          isSelected || inCart ? "bg-bt-red" : "bg-bt-border hover:bg-bt-red/75"
        }`}
      >
        <button
          type="button"
          onClick={() => onInspect(game.appid)}
          className="w-full h-full bg-bt-elevated flex flex-col overflow-hidden text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-bt-red"
        >
          <div
            className={`relative w-full aspect-[460/215] bg-bt-bg overflow-hidden border-b border-bt-border ${
              blocked ? "opacity-45 grayscale" : ""
            }`}
          >
            <StoreHeaderImage
              key={game.headerImage}
              src={game.headerImage}
              alt={game.name}
              appid={game.appid}
              hoverZoom
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/35 pointer-events-none" />

            <div className="absolute top-2 left-2.5 pr-20 flex flex-wrap items-center gap-1.5">
              {game.discountPercent > 0 && (
                <span className="p5-tag bg-emerald-400 px-2.5 py-1 shadow-[3px_3px_0_rgba(0,0,0,0.55)]">
                  <span className="p5-unskew font-display text-xl leading-none text-black">
                    -{game.discountPercent}%
                  </span>
                </span>
              )}
              {cartLabel && (
                <span
                  title={cartTitle}
                  className="px-2 py-0.5 bg-white text-black font-sans text-[11px] font-bold shadow"
                >
                  {cartLabel}
                </span>
              )}
              {claim && (
                <span className="px-2 py-0.5 bg-bt-red text-white font-sans text-[11px] font-bold shadow">
                  Claimed
                </span>
              )}
            </div>

            {typeof wishCount === "number" && wishCount > 0 && (
              <div className="absolute bottom-2 left-2">
                <span
                  data-keep-white="true"
                  className="px-2 py-0.5 bg-bt-red/95 border border-white/20 text-white font-sans text-[11px] font-bold shadow"
                >
                  {wishCount} {wishCount === 1 ? "WANTS" : "WANT"} THIS
                </span>
              </div>
            )}
          </div>

          <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-3.5 w-full">
            <div className="space-y-2.5">
              <h4
                className={`font-condensed font-bold text-lg sm:text-xl leading-tight group-hover:text-bt-red transition-colors line-clamp-2 ${
                  blocked ? "text-white/60" : "text-white"
                }`}
              >
                {game.name}
              </h4>

              <div className="flex flex-wrap items-center gap-2">
                {game.isFree ? (
                  <span className="px-2 py-1 bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-sans text-[11px] font-medium">
                    Free to Play
                  </span>
                ) : game.familySharingSupported ? (
                  <span className="px-2 py-1 bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-sans text-[11px] inline-flex items-center gap-1 font-medium">
                    <CheckCircle2 className="w-3 h-3" /> Family Share
                  </span>
                ) : (
                  <span className="px-2 py-1 bg-bt-red/15 border border-bt-red/40 text-red-200 font-sans text-[11px] inline-flex items-center gap-1 font-medium">
                    <ShieldAlert className="w-3 h-3 text-bt-red" /> No Sharing
                  </span>
                )}

                {owners.length > 0 && (
                  <span className="px-2 py-1 bg-sky-500/15 border border-sky-500/40 text-sky-200 font-sans text-[11px] inline-flex items-center gap-1 font-medium">
                    <Users className="w-3 h-3" />
                    {owners.length === 1
                      ? `Owned: ${owners[0]}`
                      : `Owned (${owners.length})`}
                  </span>
                )}
              </div>

              {wishedBy && wishedBy.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="inline-flex items-center gap-1 font-sans text-[11px] text-pink-300/90 font-medium">
                    <Heart className="h-3 w-3 fill-pink-400/80 text-pink-400" />
                    Wishlisted by
                  </span>
                  {wishedBy.map((w) => {
                    const avatar = avatarById?.get(w.memberId);
                    return (
                      <span
                        key={w.memberId}
                        className="inline-flex items-center gap-1 bg-bt-bg border border-bt-border pr-1.5 text-[11px] font-sans text-white"
                      >
                        {avatar ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={avatar} alt="" className="h-4 w-4 object-cover" />
                        ) : (
                          <span className="h-4 w-4 bg-bt-elevated" aria-hidden="true" />
                        )}
                        {w.name}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>

            {blocked && budgetBlock && (
              <div className="inline-flex items-center gap-1.5 self-start border border-amber-500/50 bg-amber-500/10 px-2 py-1 font-sans text-[11px] font-semibold text-amber-300">
                <Wallet className="h-3 w-3 shrink-0" aria-hidden="true" />
                {budgetBlock.label} · {budgetBlock.detail}
              </div>
            )}
            <div className="pt-2.5 border-t border-bt-border/70 flex items-baseline justify-between gap-2 w-full">
              <div className="flex items-baseline gap-2 min-w-0">
                {game.isFree ? (
                  <span className="font-display text-lg text-emerald-400">
                    FREE
                  </span>
                ) : game.finalFormatted ? (
                  <>
                    <span className="font-display text-lg text-white">
                      {game.finalFormatted}
                    </span>
                    {game.discountPercent > 0 && game.initialFormatted && (
                      <span className="font-sans text-[11px] text-bt-dim line-through truncate">
                        {game.initialFormatted}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="font-sans text-xs text-bt-muted">
                    Price unavailable
                  </span>
                )}
              </div>

              <span className="font-sans text-[11px] text-bt-dim group-hover:text-white transition-colors shrink-0 font-medium">
                Inspect →
              </span>
            </div>
          </div>
        </button>
      </div>

      {/* Sibling Cart + Star toggles avoid nested interactive buttons */}
      <button
        type="button"
        data-keep-white="true"
        onClick={() => onToggleCart(game)}
        disabled={blocked}
        aria-pressed={inCart}
        aria-label={
          inCart
            ? `Remove ${game.name} from cart`
            : blocked
              ? `Can't add ${game.name}: ${blockedReason}`
              : addLabel
        }
        title={inCart ? "Remove from the spin cart" : blocked ? blockedReason : cartOthers.length > 0 ? "Add another copy to the spin cart" : "Add to the spin cart"}
        className={`max-lg:hidden absolute top-2.5 right-12 z-10 w-8 h-8 flex items-center justify-center border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red ${
          inCart
            ? "bg-bt-red border-white/70 text-white"
            : blocked
              ? "bg-black/65 border-white/10 text-white/30 cursor-not-allowed"
              : "bg-black/65 border-white/20 text-white/80 hover:bg-bt-red/80 hover:text-white"
        }`}
      >
        {inCart ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
      </button>
      <button
        type="button"
        data-keep-white="true"
        onClick={() => onToggleStar(game)}
        aria-pressed={isStarred}
        aria-label={isStarred ? `Unstar ${game.name}` : `Star ${game.name}`}
        title={isStarred ? "Remove from Starred" : "Star this game"}
        className={`max-lg:hidden absolute top-2.5 right-3 z-10 w-8 h-8 flex items-center justify-center border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 ${
          isStarred
            ? "bg-black/80 border-amber-400/80 text-amber-400"
            : "bg-black/65 border-white/20 text-white/75 hover:text-amber-300 hover:border-amber-400/60"
        }`}
      >
        <Star
          className={`w-4 h-4 ${isStarred ? "fill-amber-400 text-amber-400" : ""}`}
        />
      </button>
    </article>
  );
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
  // Saved-family members always have the 50% cap enforced; elsewhere only in Event Mode.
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
    eventMode && ownerProxyKey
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
    (game: EnrichedStoreGame): BrowseBudgetBlock | null => {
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

  // In a shared family, active DB budgets keep Event Mode on for everyone so the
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
        title: "Turn off Event Mode?",
        body: clearsBudgets
          ? "This clears the budget of every family member. The games in the cart stay."
          : "Budgets and wheel limits are hidden until you turn it back on. The games in the cart stay.",
        confirmLabel: "Turn off",
        cancelLabel: "Keep it on",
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
  const [step, setStep] = useState<"cart" | "budgets">("cart");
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
      const delta = fairnessMember?.deltaFromAverageValue ?? 0;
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
        return {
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
      }),
    [activeLibraries, fairness, rouletteMode, cartBudgets, effectiveEventMode]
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
  const batchModeLabel = `${budgetsDecide ? "Budget" : rouletteMode === "fairness" ? "Fairness" : "Equal"} odds${
    excludeOwnersFromRoulette ? ", owners skipped" : ""
  }`;

  const runBatchSpin = useCallback(() => {
    if (cartItems.length === 0 || batchMembers.length === 0) return;
    const games = cartItems.map(({ game: g, addedBySteamId64 }) => ({
      appid: g.appid,
      name: g.name,
      priceCents: g.isFree ? 0 : g.finalPriceCents,
      ownerIds: ownerIdsByAppId.get(g.appid) ?? [],
      addedBy: addedBySteamId64,
    }));
    const assignments = spinBatch(games, batchMembers, {
      excludeOwners: excludeOwnersFromRoulette,
    });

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

  function handleSpinFromHero() {
    rouletteRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
    });
    spinRoulette();
  }

  const regionInfo = STEAM_REGIONS[region];
  const resultClaim = result ? claimedGames[String(result.appid)] : undefined;
  const resultStarred = result ? starredAppIds.has(result.appid) : false;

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
          : undefined;

  return (
    <div className="space-y-7">
      <BuySteps
        className="text-white"
        step={step}
        blocked={{
          spin: spinBlockedBecause,
          receipt: lastSpinId ? undefined : "Spin first, then see who buys what here",
        }}
        onStep={(next) => {
          if (next === "spin") runBatchSpin();
          else if (next === "receipt") openReceipt();
          else setStep(next);
        }}
      />

      {step === "cart" && (
      <>
      <div className="sft-panel bg-bt-border">
        <div className="bg-bt-surface p-6 sm:p-7 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-sans text-[11px] text-bt-red font-medium">
                Pre-purchase &amp; discount checker · {regionInfo.label}
              </div>
              <h2 className="font-display text-2xl sm:text-3xl tracking-wide text-white mt-1">
                SHOULD YOU BUY THIS GAME?
              </h2>
            </div>
            <span className="p5-tag bg-bt-elevated border border-bt-border px-3 py-1 text-bt-muted">
              <span className="p5-unskew inline-block font-sans text-[11px] font-medium">
                Live Steam store + family overlap
              </span>
            </span>
          </div>

        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-bt-dim absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Game title, AppID (e.g. 1245620), or Steam Store URL..."
              className="w-full bg-bt-surface border border-bt-border pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-bt-dim focus:outline-none focus:border-bt-red"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="p5-btn bg-bt-red hover:bg-bt-red/90 disabled:opacity-50 text-white px-5 py-2.5 font-condensed font-bold uppercase tracking-wider text-sm inline-flex items-center justify-center gap-2 cursor-pointer max-lg:min-h-11"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" /> Checking...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" /> Check Game
              </>
            )}
          </button>
        </form>

        {error && (
          <div className="border border-bt-red/50 bg-bt-red/10 px-4 py-3 text-sm text-red-200 flex items-center gap-2">
            <XCircle className="w-4 h-4 text-bt-red shrink-0" />
            <span>{error}</span>
          </div>
        )}
        </div>
      </div>

      {/* Spotlight Anchor & Hero Card */}
      <div ref={spotlightRef} className="scroll-mt-4">
        {result && (
          <div className="sft-panel bg-bt-border">
            <div className="bg-bt-surface overflow-hidden">
            <div className="grid grid-cols-1 lg:grid-cols-[460px_1fr]">
              {/* Left Hero Image & Pricing Column */}
              <div className="bg-bt-surface border-b lg:border-b-0 lg:border-r border-bt-border flex flex-col justify-between">
                <div className="relative w-full aspect-[460/215] bg-bt-bg overflow-hidden">
                  <StoreHeaderImage
                    key={result.headerImage}
                    src={result.headerImage}
                    alt={result.name}
                    appid={result.appid}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/30 pointer-events-none" />

                  <div className="absolute top-3 left-3 flex flex-wrap items-center gap-2">
                    {result.priceOverview &&
                      result.priceOverview.discountPercent > 0 && (
                        <span className="px-2.5 py-1 bg-emerald-500 text-black font-sans text-xs font-extrabold tracking-tight shadow-md inline-flex items-center gap-1">
                          <Tag className="w-3.5 h-3.5" />-
                          {result.priceOverview.discountPercent}%
                        </span>
                      )}
                    {resultClaim && (
                      <span className="px-2.5 py-1 bg-bt-red text-white font-sans text-[11px] font-bold shadow-md">
                        Claimed by {resultClaim.byName.toUpperCase()}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleStar(toEnrichedStoreGame(result))}
                    aria-label={
                      resultStarred
                        ? `Unstar ${result.name}`
                        : `Star ${result.name}`
                    }
                    title={
                      resultStarred ? "Remove from Starred" : "Star this game"
                    }
                    className={`absolute top-3 right-3 w-9 h-9 flex items-center justify-center border transition-colors cursor-pointer ${
                      resultStarred
                        ? "bg-black/85 border-amber-400 text-amber-400"
                        : "bg-black/70 border-white/25 text-white/80 hover:text-amber-300 hover:border-amber-400"
                    }`}
                  >
                    <Star
                      className={`w-4 h-4 ${
                        resultStarred ? "fill-amber-400 text-amber-400" : ""
                      }`}
                    />
                  </button>
                </div>

                <div className="p-4 sm:p-5 space-y-3 flex-1 flex flex-col justify-between">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-sans text-xs text-bt-dim">
                      APPID {result.appid}
                    </span>
                    <a
                      href={result.storeUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-sans text-xs text-bt-red hover:underline"
                    >
                      Steam Store <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>

                  <div className="border-t border-bt-border/70 pt-3">
                    <div className="font-sans text-[11px] text-bt-dim mb-1 font-medium">
                      Current price ({STEAM_REGIONS[result.region].code.toUpperCase()})
                    </div>
                    {result.isFree ? (
                      <div className="font-display text-3xl text-emerald-400">
                        FREE TO PLAY
                      </div>
                    ) : result.priceOverview ? (
                      <div className="flex items-baseline gap-2.5 flex-wrap">
                        {result.priceOverview.discountPercent > 0 && (
                          <span className="px-2 py-0.5 bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 font-sans text-xs font-bold inline-flex items-center gap-1">
                            <Tag className="w-3 h-3" />-
                            {result.priceOverview.discountPercent}%
                          </span>
                        )}
                        <span className="font-display text-3xl text-white">
                          {result.priceOverview.finalFormatted}
                        </span>
                        {result.priceOverview.discountPercent > 0 &&
                          result.priceOverview.initialFormatted && (
                            <span className="font-sans text-xs text-bt-dim line-through">
                              {result.priceOverview.initialFormatted}
                            </span>
                          )}
                      </div>
                    ) : (
                      <div className="font-sans text-xs text-bt-muted">
                        Price unavailable in this region
                      </div>
                    )}
                  </div>

                  {!result.isFree && (() => {
                    const deals = getAffiliateDeals(result.name);
                    if (deals.length === 0) return null;
                    return (
                      <div className="border-t border-bt-border/70 pt-3 space-y-2">
                        <div className="font-sans text-[11px] text-bt-dim font-medium">
                          Check authorized stores
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {deals.map((deal) => (
                            <a
                              key={deal.id}
                              href={deal.url}
                              target="_blank"
                              rel="noopener noreferrer sponsored"
                              className="inline-flex items-center gap-1 px-2 py-1 bg-bt-bg border border-bt-border hover:border-bt-red font-sans text-[11px] text-white transition-colors font-medium"
                            >
                              {deal.label}
                              <ExternalLink className="w-2.5 h-2.5 text-bt-red" />
                            </a>
                          ))}
                        </div>
                        <p className="font-sans text-[11px] text-bt-dim leading-snug">
                          Affiliate disclosure: SteamFT may earn a small commission at no extra cost to you.
                        </p>
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* Right Details, Action Buttons & Family Ownership Column */}
              <div className="p-5 sm:p-6 space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-display text-3xl sm:text-4xl text-white tracking-wide leading-none">
                      {result.name}
                    </h3>
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      {result.isFree ? (
                        <span className="p5-tag bg-emerald-500/15 border border-emerald-500/40 px-3 py-1 text-emerald-300">
                          <span className="p5-unskew inline-flex items-center gap-1.5 font-sans text-[11px] font-bold">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Free to Play
                          </span>
                        </span>
                      ) : result.familySharingSupported ? (
                        <span className="p5-tag bg-emerald-500/15 border border-emerald-500/40 px-3 py-1 text-emerald-300">
                          <span className="p5-unskew inline-flex items-center gap-1.5 font-sans text-[11px] font-bold">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Family
                            Sharing Supported
                          </span>
                        </span>
                      ) : (
                        <span className="p5-tag bg-bt-red/15 border border-bt-red/50 px-3 py-1 text-red-200">
                          <span className="p5-unskew inline-flex items-center gap-1.5 font-sans text-[11px] font-bold">
                            <ShieldAlert className="w-3.5 h-3.5 text-bt-red" />{" "}
                            Opted Out of Family Sharing
                          </span>
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-bt-muted mt-2">
                      {result.familySharingNote}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleStar(toEnrichedStoreGame(result))}
                    className={`px-3 py-1.5 border font-sans text-xs inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer max-lg:min-h-11 ${
                      resultStarred
                        ? "bg-amber-400/15 border-amber-400/70 text-amber-300 font-bold"
                        : "bg-bt-surface border-bt-border text-bt-muted hover:text-white hover:border-amber-400/60"
                    }`}
                  >
                    <Star
                      className={`w-3.5 h-3.5 ${
                        resultStarred ? "fill-amber-400 text-amber-400" : ""
                      }`}
                    />
                    {resultStarred ? "Starred" : "Star"}
                  </button>
                </div>

                {/* 2 Prominent Spotlight Action Buttons */}
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  {resultClaim ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleAnnounceClaim(result)}
                        className="p5-btn bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2.5 font-condensed font-bold uppercase tracking-wider text-sm inline-flex items-center justify-center gap-2 cursor-pointer max-lg:min-h-11"
                      >
                        {justClaimedState?.appid === result.appid ? (
                          <>
                            <Check className="w-4 h-4" />{" "}
                            {justClaimedState.copied
                              ? "Claimed & Copied!"
                              : "Claimed!"}
                          </>
                        ) : (
                          <>
                            <Copy className="w-4 h-4" /> Claimed by{" "}
                            {resultClaim.byName} (Copy)
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUnclaim(result.appid)}
                        className="px-3.5 py-2.5 bg-bt-surface hover:border-bt-red border border-bt-border font-sans text-xs text-bt-muted hover:text-white transition-colors cursor-pointer max-lg:min-h-11 font-medium"
                      >
                        Unclaim
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleAnnounceClaim(result)}
                      className="p5-btn bg-bt-red hover:bg-bt-red-hover text-white px-5 py-2.5 font-condensed font-bold uppercase tracking-wider text-sm inline-flex items-center justify-center gap-2 cursor-pointer max-lg:min-h-11"
                    >
                      <Megaphone className="w-4 h-4" /> Announce I&apos;ll Buy
                      This
                    </button>
                  )}

                  {activeLibraries.length > 0 && (
                    <button
                      type="button"
                      onClick={handleSpinFromHero}
                      disabled={spinning}
                      className="p5-btn bg-bt-surface hover:bg-bt-elevated border border-bt-border hover:border-bt-red disabled:opacity-60 text-white px-5 py-2.5 font-condensed font-bold uppercase tracking-wider text-sm inline-flex items-center justify-center gap-2 cursor-pointer max-lg:min-h-11 transition-colors"
                    >
                      {spinning ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin text-bt-red" />{" "}
                          Spinning...
                        </>
                      ) : (
                        <>
                          <Dices className="w-4 h-4 text-bt-red" /> Spin the
                          Wheel
                        </>
                      )}
                    </button>
                  )}
                </div>

                <div className="border-t border-bt-border pt-4 space-y-3">
                  <div className="font-sans text-[11px] text-bt-dim flex items-center gap-1.5 font-medium">
                    <Users className="w-3.5 h-3.5 text-bt-red" /> FAMILY
                    Ownership check
                  </div>

                  {ownership.activeOwners.length > 0 ? (
                    <div className="border border-emerald-500/40 bg-emerald-500/10 p-3.5 space-y-2">
                      <div className="text-sm font-semibold text-emerald-300">
                        {result.familySharingSupported
                          ? `Already in your family! (${ownership.activeOwners.length} member${ownership.activeOwners.length > 1 ? "s" : ""} own it)`
                          : `Owned by ${ownership.activeOwners.length} active member${ownership.activeOwners.length > 1 ? "s" : ""}, but Family Sharing is disabled`}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {ownership.activeOwners.map((owner) => (
                          <span
                            key={owner.member.id}
                            className="px-2.5 py-1 bg-bt-surface border border-bt-border text-xs font-sans text-white"
                          >
                            {owner.personaName || owner.member.name}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="border border-bt-border bg-bt-surface/70 p-3.5 text-sm text-bt-muted">
                      Nobody in your active 6-slot family owns{" "}
                      <span className="text-white font-medium">
                        {result.name}
                      </span>{" "}
                      yet.
                    </div>
                  )}

                  {ownership.waitlistOwners.length > 0 && (
                    <div className="text-xs font-sans text-bt-muted">
                      Waitlist owners:{" "}
                      <span className="text-white">
                        {ownership.waitlistOwners
                          .map((o) => o.personaName || o.member.name)
                          .join(", ")}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Buyer Roulette & Other Store Matches */}
            {(activeLibraries.length > 0 || result.alternatives.length > 1) && (
              <div className="p-5 sm:p-6 border-t border-bt-border space-y-5">
                {activeLibraries.length > 0 && (
                  <div ref={rouletteRef} className="space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-sans text-[11px] text-bt-dim flex items-center gap-1.5 font-medium">
                        <Dices className="w-3.5 h-3.5 text-bt-red" /> WHO BUYS
                        THIS? // BUYER ROULETTE
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {canExcludeOwners && (
                          <button
                            type="button"
                            onClick={handleToggleExcludeOwners}
                            aria-pressed={excludeOwnersFromRoulette}
                            className={`px-2.5 py-1 border font-sans text-[10px] transition-colors cursor-pointer max-lg:min-h-11 ${
                              excludeOwnersFromRoulette
                                ? "bg-emerald-500/15 border-emerald-500/50 text-emerald-300 font-bold"
                                : "bg-bt-bg border-bt-border text-bt-muted hover:text-white"
                            }`}
                          >
                            {excludeOwnersFromRoulette
                              ? `Excluding ${activeOwnerIdSet.size} Owner${activeOwnerIdSet.size > 1 ? "s" : ""}`
                              : "Including Owners"}
                          </button>
                        )}
                        <div
                          role="group"
                          aria-label="Buyer roulette odds mode"
                          className="inline-flex items-center bg-bt-bg border border-bt-border p-0.5"
                        >
                          <button
                            type="button"
                            onClick={() => handleModeChange("fairness")}
                            className={`px-2.5 py-1 font-sans text-[10px] inline-flex items-center gap-1 transition-colors cursor-pointer max-lg:min-h-11 ${
                              rouletteMode === "fairness"
                                ? "bg-bt-red text-white font-bold"
                                : "text-bt-muted hover:text-white"
                            }`}
                          >
                            <Scale className="w-3 h-3" /> Fairness-Weighted
                          </button>
                          <button
                            type="button"
                            onClick={() => handleModeChange("equal")}
                            className={`px-2.5 py-1 font-sans text-[10px] transition-colors cursor-pointer max-lg:min-h-11 ${
                              rouletteMode === "equal"
                                ? "bg-bt-red text-white font-bold"
                                : "text-bt-muted hover:text-white"
                            }`}
                          >
                            Equal Odds
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                      {rouletteEntries.map((entry, idx) => {
                        const isHighlighted =
                          spinning && highlightedIndex === idx;
                        const isWinner =
                          !spinning &&
                          selectedWinner?.memberId === entry.memberId;
                        return (
                          <div
                            key={entry.memberId}
                            className={`flex items-center justify-between gap-2 px-2.5 py-2 border transition-all duration-100 ${
                              isWinner
                                ? "border-bt-red bg-bt-red/20 shadow-[0_0_0_1px_var(--bt-red)]"
                                : isHighlighted
                                  ? "border-bt-red bg-bt-red/25 text-white scale-[1.02] shadow-[0_0_14px_rgb(var(--bt-accent-rgb)/0.45)]"
                                  : "border-bt-border bg-bt-surface/80"
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              {entry.avatarUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={entry.avatarUrl}
                                  alt={entry.displayName}
                                  className={`w-7 h-7 object-cover shrink-0 border ${
                                    isHighlighted || isWinner
                                      ? "border-bt-red"
                                      : "border-bt-border"
                                  }`}
                                />
                              ) : (
                                <div className="w-7 h-7 shrink-0 bg-bt-elevated border border-bt-border flex items-center justify-center font-sans text-[11px] font-bold text-bt-muted">
                                  {entry.displayName.slice(0, 2).toUpperCase()}
                                </div>
                              )}
                              <span
                                className={`text-xs font-medium truncate ${
                                  isHighlighted || isWinner
                                    ? "text-white font-semibold"
                                    : "text-white/90"
                                }`}
                              >
                                {entry.displayName}
                              </span>
                            </div>
                            <span
                              className={`font-mono text-[11px] tabular-nums shrink-0 px-1.5 py-0.5 border ${
                                isWinner || isHighlighted
                                  ? "border-bt-red/70 bg-bt-red/20 text-white font-bold"
                                  : "border-bt-border bg-bt-bg text-bt-muted"
                              }`}
                            >
                              {entry.oddsLabel}
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={spinRoulette}
                        disabled={spinning}
                        className="p5-btn bg-bt-red hover:bg-bt-red-hover disabled:opacity-60 text-white px-5 py-2.5 font-condensed font-bold uppercase tracking-wider text-sm inline-flex items-center justify-center gap-2 cursor-pointer max-lg:min-h-11"
                      >
                        {spinning ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            Spinning...
                          </>
                        ) : selectedWinner ? (
                          <>
                            <RotateCcw className="w-4 h-4" />
                            Spin Again
                          </>
                        ) : (
                          <>
                            <Dices className="w-4 h-4" />
                            Spin Buyer Roulette
                          </>
                        )}
                      </button>

                      <span className="font-sans text-[11px] text-bt-muted">
                        {rouletteMode === "fairness"
                          ? "Members behind group average carry higher odds"
                          : "Every active member has equal odds"}
                      </span>
                    </div>

                    {selectedWinner && !spinning && (
                      <div className="p5-frame-sm bg-bt-red">
                        <div className="bg-bt-red px-4 py-3.5 text-white flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            {selectedWinner.avatarUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={selectedWinner.avatarUrl}
                                alt={selectedWinner.displayName}
                                className="w-10 h-10 object-cover border-2 border-white/80 shrink-0"
                              />
                            ) : (
                              <div className="w-10 h-10 bg-black/30 border-2 border-white/80 flex items-center justify-center shrink-0">
                                <Trophy className="w-5 h-5 text-white" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="font-sans text-[11px] text-white/85 flex items-center gap-1.5 font-medium">
                                <Trophy className="w-3 h-3 shrink-0" />
                                ROULETTE VERDICT // {selectedWinner.oddsLabel}{" "}
                                ODDS
                              </div>
                              <div className="font-display text-xl sm:text-2xl tracking-wide leading-tight mt-0.5 break-words">
                                {selectedWinner.displayName.toUpperCase()} PAYS
                                THE TAB FOR {result.name.toUpperCase()}!
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={spinRoulette}
                            className="px-3 py-1.5 bg-black/25 hover:bg-black/40 border border-white/40 font-sans text-[11px] font-bold text-white inline-flex items-center gap-1.5 shrink-0 cursor-pointer max-lg:min-h-11 transition-colors"
                          >
                            <RotateCcw className="w-3.5 h-3.5" /> Spin Again
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {result.alternatives.length > 1 && (
                  <div
                    className={`${
                      activeLibraries.length > 0
                        ? "border-t border-bt-border pt-4"
                        : ""
                    } space-y-2`}
                  >
                    <div className="font-sans text-[11px] text-bt-dim font-medium">
                      Other store matches
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {result.alternatives
                        .filter((alt) => alt.appid !== result.appid)
                        .map((alt) => (
                          <button
                            key={alt.appid}
                            type="button"
                            onClick={() => void runCheck(String(alt.appid))}
                            className="px-2.5 py-1 bg-bt-surface hover:border-bt-red border border-bt-border text-xs text-bt-muted hover:text-white transition-colors cursor-pointer max-lg:min-h-11"
                          >
                            {alt.name}
                          </button>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            )}
            </div>
          </div>
        )}
      </div>

      {/* Games to pick from */}
      <div className="sft-panel bg-bt-border">
        <div className="bg-bt-surface p-5 sm:p-7 space-y-6">
        {cartError && (
          <div
            role="alert"
            className="border border-bt-red bg-bt-red/10 px-3 py-2 text-xs text-white"
          >
            {cartError}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-bt-border pb-4">
          <div
            id="sft-game-browser"
            role="tablist"
            aria-label="Game browser tabs"
            className="flex flex-wrap items-center gap-2 max-lg:grid max-lg:w-full max-lg:grid-cols-3"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "discounts"}
              onClick={() => setActiveTab("discounts")}
              className={`px-3.5 py-2 max-lg:min-h-11 max-lg:justify-center max-lg:px-2 border font-condensed font-bold uppercase tracking-wider text-sm inline-flex items-center gap-2 transition-colors cursor-pointer max-lg:min-h-11 ${
                activeTab === "discounts"
                  ? "bg-bt-red border-bt-red text-white"
                  : "bg-bt-surface border-bt-border text-bt-muted hover:text-white hover:border-bt-red/60"
              }`}
            >
              <Flame className="w-4 h-4" />
              <span className="max-lg:hidden">Popular Steam Discounts</span>
              <span className="lg:hidden">Deals</span>
              {discounts.length > 0 && (
                <span className="font-sans text-[11px] px-1.5 py-0.5 bg-black/25">
                  {discounts.length}
                </span>
              )}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "wishlists"}
              onClick={() => setActiveTab("wishlists")}
              className={`px-3.5 py-2 max-lg:min-h-11 max-lg:justify-center max-lg:px-2 border font-condensed font-bold uppercase tracking-wider text-sm inline-flex items-center gap-2 transition-colors cursor-pointer max-lg:min-h-11 ${
                activeTab === "wishlists"
                  ? "bg-bt-red border-bt-red text-white"
                  : "bg-bt-surface border-bt-border text-bt-muted hover:text-white hover:border-bt-red/60"
              }`}
            >
              <Gift className="w-4 h-4" />
              <span className="max-lg:hidden">Family Wishlists</span>
              <span className="lg:hidden">Wishlists</span>
              {wishlists.length > 0 && (
                <span className="font-sans text-[11px] px-1.5 py-0.5 bg-black/25">
                  {wishlists.length}
                </span>
              )}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "starred"}
              onClick={() => setActiveTab("starred")}
              className={`px-3.5 py-2 max-lg:min-h-11 max-lg:justify-center max-lg:px-2 border font-condensed font-bold uppercase tracking-wider text-sm inline-flex items-center gap-2 transition-colors cursor-pointer max-lg:min-h-11 ${
                activeTab === "starred"
                  ? "bg-bt-red border-bt-red text-white"
                  : "bg-bt-surface border-bt-border text-bt-muted hover:text-white hover:border-bt-red/60"
              }`}
            >
              <Star
                className={`w-4 h-4 ${
                  activeTab === "starred"
                    ? "fill-white text-white"
                    : "text-amber-400"
                }`}
              />
              Starred ({starredGames.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 max-lg:grid max-lg:w-full max-lg:grid-cols-2">
            <button
              type="button"
              onClick={() => setHideOwnedFilter((prev) => !prev)}
              aria-pressed={hideOwnedFilter}
              className={`px-2.5 py-1.5 max-lg:min-h-11 max-lg:text-sm border font-sans text-[10px] transition-colors cursor-pointer max-lg:min-h-11 ${
                hideOwnedFilter
                  ? "bg-bt-red/20 border-bt-red text-white font-bold"
                  : "bg-bt-bg border-bt-border text-bt-muted hover:text-white hover:border-bt-red/60"
              }`}
            >
              Hide Owned
            </button>
            <button
              type="button"
              onClick={() => setFamilyShareOnlyFilter((prev) => !prev)}
              aria-pressed={familyShareOnlyFilter}
              className={`px-2.5 py-1.5 max-lg:min-h-11 max-lg:text-sm border font-sans text-[10px] transition-colors cursor-pointer max-lg:min-h-11 ${
                familyShareOnlyFilter
                  ? "bg-emerald-500/20 border-emerald-500/60 text-emerald-300 font-bold"
                  : "bg-bt-bg border-bt-border text-bt-muted hover:text-white hover:border-emerald-500/50"
              }`}
            >
              Family Share Only
            </button>
            <label className="inline-flex items-center gap-1.5 border border-bt-border bg-bt-bg px-2 py-1 max-lg:min-h-11 max-lg:px-3 font-sans text-[11px] text-bt-muted focus-within:border-bt-red/70 font-medium">
              Max {regionInfo.symbol}
              <input
                type="text"
                inputMode="decimal"
                value={priceCap}
                onChange={(e) => setPriceCap(e.target.value.replace(/[^0-9.,]/g, ""))}
                placeholder="any"
                aria-label={`Maximum price in ${regionInfo.currency}`}
                className="w-12 max-lg:w-auto max-lg:min-w-0 max-lg:flex-1 bg-transparent text-white placeholder:text-bt-dim outline-none"
              />
            </label>
            <label className="inline-flex items-center gap-1.5 border border-bt-border bg-bt-bg px-2 py-1 max-lg:min-h-11 max-lg:px-3 font-sans text-[11px] text-bt-muted focus-within:border-bt-red/70 font-medium">
              <ArrowUpDown className="h-3 w-3" />
              <span className="sr-only">Sort games</span>
              <select
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as SortMode)}
                className="bg-transparent text-white outline-none cursor-pointer max-lg:min-h-11 uppercase max-lg:min-w-0 max-lg:flex-1"
              >
                {(Object.keys(SORT_LABELS) as SortMode[]).map((m) => (
                  <option key={m} value={m} className="bg-bt-surface normal-case">
                    {SORT_LABELS[m]}
                  </option>
                ))}
              </select>
            </label>
            <span className="hidden sm:inline font-sans text-[11px] text-bt-dim pl-1 font-medium">
              {regionInfo.code.toUpperCase()}
            </span>
          </div>
        </div>

        {/* Tab 1: Popular Steam Discounts */}
        {activeTab === "discounts" && (
          <div className="space-y-4">
            {activeSale && (
              <div className="p5-frame bg-bt-red">
                <div className="relative overflow-hidden bg-gradient-to-r from-bt-red/35 via-bt-surface to-bt-surface px-4 py-3.5 sm:px-5 flex flex-wrap items-center gap-x-5 gap-y-2">
                  <Snowflake
                    aria-hidden="true"
                    className="pointer-events-none absolute -right-4 -top-6 h-28 w-28 text-white/[0.05]"
                  />
                  <div className="flex items-center gap-3">
                    <span className="p5-tag bg-white px-2 py-0.5">
                      <span className="p5-unskew font-sans text-[11px] font-bold text-black">
                        Live
                      </span>
                    </span>
                    <div>
                      <div className="font-display text-2xl leading-none tracking-wide text-white uppercase">
                        {activeSale.name}
                      </div>
                      <div className="mt-1 font-sans text-[11px] text-bt-muted">
                        Ends{" "}
                        {activeSale.endsAt.toLocaleDateString(undefined, {
                          day: "numeric",
                          month: "short",
                        })}{" "}
                        ·{" "}
                        <span className="text-white">
                          {activeSale.daysLeft}{" "}
                          {activeSale.daysLeft === 1 ? "day" : "days"} left
                        </span>
                      </div>
                    </div>
                  </div>
                  <p className="relative max-w-md text-xs leading-relaxed text-bt-muted">
                    Tap <Plus className="inline h-3 w-3 align-[-2px] text-white" /> on
                    a few deals, then <span className="text-white font-semibold">Spin all</span>:
                    the wheel splits the whole cart, balanced by money.
                  </p>
                </div>
              </div>
            )}
            {(hasAffiliatePartners() || Boolean(getTipJarUrl())) && (
              <div className="border border-bt-border/80 bg-bt-surface/60 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-sans text-bt-muted">
                <span>
                  {hasAffiliatePartners()
                    ? "Affiliate disclosure: Partner store links inside game details may earn a small commission at no extra cost to you."
                    : "SteamFT is free and open source — tips help cover server and Steam API hosting."}
                </span>
                {getTipJarUrl() && (
                  <a
                    href={getTipJarUrl()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-white hover:text-bt-red underline underline-offset-2 shrink-0"
                  >
                    Support on Ko-fi <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            )}
            {discountsLoading ? (
              <div className="py-12 flex flex-col items-center justify-center gap-3 text-bt-muted">
                <Loader2 className="w-6 h-6 animate-spin text-bt-red" />
                <span className="font-sans text-xs font-medium">
                  Fetching live Steam discounts ({regionInfo.code.toUpperCase()})...
                </span>
              </div>
            ) : discountsError ? (
              <div className="border border-bt-red/50 bg-bt-red/10 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm text-red-200">
                  <XCircle className="w-4 h-4 text-bt-red shrink-0" />
                  <span>{discountsError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void fetchDiscounts(region)}
                  className="px-3 py-1.5 bg-bt-surface border border-bt-border hover:border-bt-red font-sans text-xs text-white cursor-pointer max-lg:min-h-11 font-medium"
                >
                  Retry
                </button>
              </div>
            ) : discounts.length === 0 ? (
              <div className="border border-bt-border bg-bt-surface/60 p-8 text-center text-sm text-bt-muted">
                No discounted Steam titles found for {regionInfo.label} right now.
              </div>
            ) : filteredDiscounts.length === 0 ? (
              <div className="border border-bt-border bg-bt-surface/60 p-8 text-center space-y-3">
                <div className="text-sm text-bt-muted">
                  All {discounts.length} discounts were filtered out by your active filters.
                </div>
                {hasBrowserFilters && (
                  <button
                    type="button"
                    onClick={clearBrowserFilters}
                    className="px-3 py-1.5 bg-bt-red text-white font-sans text-xs cursor-pointer max-lg:min-h-11 font-medium"
                  >
                    Clear Filters
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 max-lg:gap-2.5">
                {filteredDiscounts.map((item) => (
                  <BrowseGameCard
                    key={item.appid}
                    game={item}
                    isStarred={starredAppIds.has(item.appid)}
                    claim={claimedGames[String(item.appid)]}
                    owners={ownedByAppId.get(item.appid) ?? []}
                    isSelected={result?.appid === item.appid}
                    wishedBy={wishedByAppId.get(item.appid)}
                    avatarById={avatarById}
                    inCart={cartCopiesByAppId.get(item.appid)?.own ?? false}
                    cartOthers={cartCopiesByAppId.get(item.appid)?.others}
                    budgetBlock={budgetBlockFor(item)}
                    onInspect={inspectFromBrowser}
                    onToggleStar={toggleStar}
                    onToggleCart={toggleCart}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Family Wishlists */}
        {activeTab === "wishlists" && (
          <div className="space-y-4">
            {wishlistPrivateMembers.length > 0 && (
              <div className="border border-bt-border bg-bt-surface/70 px-3.5 py-2.5 flex items-center gap-2 text-xs font-sans text-bt-muted">
                <Lock className="w-3.5 h-3.5 text-bt-dim shrink-0" />
                <span>
                  Private or empty Steam wishlist:{" "}
                  <span className="text-white">
                    {wishlistPrivateMembers.join(", ")}
                  </span>
                </span>
              </div>
            )}

            {activeLibraries.length === 0 ? (
              <div className="border border-bt-border bg-bt-surface/60 p-8 text-center text-sm text-bt-muted">
                Add active family members to compare Steam wishlists.
              </div>
            ) : wishlistsLoading ? (
              <div className="py-12 flex flex-col items-center justify-center gap-3 text-bt-muted">
                <Loader2 className="w-6 h-6 animate-spin text-bt-red" />
                <span className="font-sans text-xs font-medium">
                  Scanning family Steam wishlists...
                </span>
              </div>
            ) : wishlistsError ? (
              <div className="border border-bt-red/50 bg-bt-red/10 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm text-red-200">
                  <XCircle className="w-4 h-4 text-bt-red shrink-0" />
                  <span>{wishlistsError}</span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void fetchWishlists(region, wishlistMembersPayload)
                  }
                  className="px-3 py-1.5 bg-bt-surface border border-bt-border hover:border-bt-red font-sans text-xs text-white cursor-pointer max-lg:min-h-11 font-medium"
                >
                  Retry
                </button>
              </div>
            ) : wishlists.length === 0 ? (
              <div className="border border-bt-border bg-bt-surface/60 p-8 text-center text-sm text-bt-muted">
                No public wishlist games found across your active family members.
              </div>
            ) : filteredWishlists.length === 0 ? (
              <div className="border border-bt-border bg-bt-surface/60 p-8 text-center space-y-3">
                <div className="text-sm text-bt-muted">
                  All {wishlists.length} wishlisted titles were filtered out by your active filters.
                </div>
                {hasBrowserFilters && (
                  <button
                    type="button"
                    onClick={clearBrowserFilters}
                    className="px-3 py-1.5 bg-bt-red text-white font-sans text-xs cursor-pointer max-lg:min-h-11 font-medium"
                  >
                    Clear Filters
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 max-lg:gap-2.5">
                {filteredWishlists.map((item) => (
                  <BrowseGameCard
                    key={item.appid}
                    game={item}
                    isStarred={starredAppIds.has(item.appid)}
                    claim={claimedGames[String(item.appid)]}
                    owners={ownedByAppId.get(item.appid) ?? []}
                    isSelected={result?.appid === item.appid}
                    wishedBy={item.wishedBy}
                    wishCount={item.wishCount}
                    avatarById={avatarById}
                    inCart={cartCopiesByAppId.get(item.appid)?.own ?? false}
                    cartOthers={cartCopiesByAppId.get(item.appid)?.others}
                    budgetBlock={budgetBlockFor(item)}
                    onInspect={inspectFromBrowser}
                    onToggleStar={toggleStar}
                    onToggleCart={toggleCart}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Starred */}
        {activeTab === "starred" && (
          <div className="space-y-4">
            {hydratedStarredGames.length === 0 ? (
              <div className="border border-bt-border bg-bt-surface/60 p-8 text-center space-y-2">
                <div className="flex justify-center">
                  <Star className="w-6 h-6 text-amber-400/70" />
                </div>
                <div className="text-sm text-bt-muted">
                  No starred games yet. Click the{" "}
                  <span className="text-amber-300 font-semibold">★</span> button
                  on any game to bookmark it for later.
                </div>
              </div>
            ) : filteredStarred.length === 0 ? (
              <div className="border border-bt-border bg-bt-surface/60 p-8 text-center space-y-3">
                <div className="text-sm text-bt-muted">
                  All {hydratedStarredGames.length} starred games were filtered out by your active filters.
                </div>
                {hasBrowserFilters && (
                  <button
                    type="button"
                    onClick={clearBrowserFilters}
                    className="px-3 py-1.5 bg-bt-red text-white font-sans text-xs cursor-pointer max-lg:min-h-11 font-medium"
                  >
                    Clear Filters
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 max-lg:gap-2.5">
                {filteredStarred.map((item) => (
                  <BrowseGameCard
                    key={item.appid}
                    game={item}
                    isStarred={true}
                    claim={claimedGames[String(item.appid)]}
                    owners={ownedByAppId.get(item.appid) ?? []}
                    isSelected={result?.appid === item.appid}
                    wishedBy={wishedByAppId.get(item.appid)}
                    avatarById={avatarById}
                    inCart={cartCopiesByAppId.get(item.appid)?.own ?? false}
                    cartOthers={cartCopiesByAppId.get(item.appid)?.others}
                    budgetBlock={budgetBlockFor(item)}
                    onInspect={inspectFromBrowser}
                    onToggleStar={toggleStar}
                    onToggleCart={toggleCart}
                  />
                ))}
              </div>
            )}
          </div>
        )}
        </div>
      </div>

      <section id="sft-cart" className="sft-panel bg-bt-border scroll-mt-24">
        <div className="bg-bt-surface p-5 sm:p-7 space-y-4">
            <h2 className="font-display text-2xl sm:text-3xl tracking-wide text-white">
              Your cart
            </h2>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-bt-muted">
              <span>
                {cartShared
                  ? "Shared with your family. Everyone sees the same cart."
                  : "Saved on this device only."}
              </span>
              {cart.length > 0 && (
                <span className="font-semibold text-white">
                  Total{" "}
                  {formatMoney(
                    cart.reduce(
                      (sum, g) => sum + (g.isFree ? 0 : g.finalPriceCents),
                      0
                    ),
                    regionInfo.currency
                  )}
                </span>
              )}
            </div>

            {cartItems.length === 0 ? (
              <div className="border border-bt-border bg-bt-surface/60 p-8 text-center space-y-2">
                <div className="flex justify-center">
                  <ShoppingCart className="w-6 h-6 text-bt-red/70" />
                </div>
                <div className="text-sm text-bt-muted">
                  The cart is empty. Click the{" "}
                  <span className="text-white font-semibold">+</span> button on
                  any game to add it, then spin to split the buying between you.
                </div>
              </div>
            ) : (
              <>
                <ul className="space-y-2.5">
                  {cartItems.map((item) => {
                    const adderAvatar =
                      (item.addedBySteamId64
                        ? avatarBySteamIdOrName.bySid.get(item.addedBySteamId64)
                        : undefined) ??
                      avatarBySteamIdOrName.byName.get(
                        item.addedByName.trim().toLowerCase()
                      );
                    return (
                      <li
                        key={cartItemKey(item)}
                        className="border border-bt-border bg-bt-surface/60 overflow-hidden"
                      >
                        {/* Top bar showing who added this game */}
                        <div className="h-[2px] w-full bg-bt-red/70" />
                        <div className="flex items-center justify-between gap-2 border-b border-bt-border/80 bg-bt-elevated/70 px-3 py-1.5">
                          <div className="flex items-center gap-2 min-w-0">
                            {adderAvatar ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={adderAvatar}
                                alt=""
                                className="h-4 w-4 shrink-0 border border-bt-border object-cover"
                              />
                            ) : (
                              <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center bg-bt-bg border border-bt-border font-mono text-[9px] text-white">
                                {initialOf(item.addedByName)}
                              </span>
                            )}
                            <span className="truncate font-mono text-[10px] uppercase tracking-wider text-bt-muted">
                              Added by{" "}
                              <strong className="text-white font-semibold">
                                {item.addedByName}
                              </strong>
                            </span>
                          </div>
                          <span className="font-mono text-[10px] font-semibold text-white tabular-nums shrink-0">
                            {item.game.isFree ? "Free" : item.game.finalFormatted}
                          </span>
                        </div>

                        <div className="flex items-center gap-3 p-2.5">
                          {item.game.headerImage && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={item.game.headerImage}
                              alt=""
                              className="h-12 w-24 max-sm:h-10 max-sm:w-[86px] shrink-0 object-cover"
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-semibold text-white">
                              {item.game.name}
                            </div>
                            <div className="text-[11px] text-bt-muted">
                              {item.game.discountPercent > 0
                                ? `-${item.game.discountPercent}% · `
                                : ""}
                              {item.game.familySharingSupported
                                ? "Family Sharing supported"
                                : "Excluded from Family Sharing"}
                            </div>
                          </div>
                          {canRemoveFromCart(item) && (
                            <button
                              type="button"
                              onClick={() => void askRemoveFromCart(item)}
                              aria-label={`Remove ${item.game.name} from cart, added by ${item.addedByName}`}
                              className="cursor-pointer border border-bt-border p-1.5 max-lg:h-11 max-lg:w-11 max-lg:inline-flex max-lg:items-center max-lg:justify-center text-bt-muted hover:border-bt-red hover:text-white transition-colors"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <div className="flex flex-wrap items-center gap-2 max-lg:grid max-lg:grid-cols-[1fr_auto]">
                  <button
                    type="button"
                    onClick={() => {
                      setStep("budgets");
                      window.scrollTo({ top: 0 });
                    }}
                    className="cursor-pointer min-h-12 justify-center bg-bt-red px-6 py-2 font-condensed text-lg font-bold text-white inline-flex items-center gap-2"
                  >
                    Set budgets
                  </button>
                  {removableCount > 0 && (
                    <button
                      type="button"
                      onClick={() => void askClearCart()}
                      className="cursor-pointer max-lg:min-h-11 border border-bt-border px-4 py-2 max-lg:min-h-12 font-condensed text-sm font-bold uppercase tracking-wider text-bt-muted hover:border-bt-red hover:text-white transition-colors"
                    >
                      {clearsOwnOnly ? "Clear my games" : "Clear cart"}
                    </button>
                  )}
                </div>
              </>
            )}
        </div>
      </section>
      </>
      )}

      {step === "budgets" && (
        <div className="space-y-5">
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
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <button
              type="button"
              onClick={cartItems.length === 0 ? () => setStep("cart") : runBatchSpin}
              disabled={cartItems.length > 0 && Boolean(spinBlockedBecause)}
              className="cursor-pointer min-h-12 justify-center bg-bt-red px-6 py-2 font-condensed text-lg font-bold text-white disabled:cursor-not-allowed disabled:opacity-50 inline-flex items-center gap-2"
            >
              <Dices className="h-5 w-5" />
              {cartItems.length === 0 ? "Add games to the cart" : spinButtonLabel}
            </button>
            <p className="text-base text-bt-muted">
              {cartItems.length > 0 && !budgetsDecide
                ? "No budgets yet, so anyone can get any game. "
                : ""}
              {liveSpinEnabled
                ? "Family members with the cart open watch the same wheel."
                : ""}
            </p>
          </div>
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
        canSpin={batchMembers.length > 0 && !liveSpinStarting}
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
