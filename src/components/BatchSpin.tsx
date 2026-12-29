"use client";

import { useState } from "react";
import { Dices, Gamepad2, ShoppingCart, Trash2, X } from "lucide-react";
import { cartItemKey, type FamilyCartItem } from "@/lib/family-cart";
import { activityImageUrl, isDiscordActivityEnvironment } from "@/lib/discord-activity";
import { initialOf } from "@/lib/spin-share";

export interface BatchPerson {
  memberId: string;
  name: string;
  avatarUrl?: string;
}

export function Avatar({ person, size = 28 }: { person?: BatchPerson; size?: number }) {
  const [failed, setFailed] = useState(false);
  const [inActivity] = useState(isDiscordActivityEnvironment);
  const initial = initialOf(person?.name ?? "?");
  const picture = activityImageUrl(person?.avatarUrl, inActivity);
  if (!picture || failed) {
    return (
      <span
        style={{ width: size, height: size }}
        className="inline-flex shrink-0 items-center justify-center bg-bt-elevated border border-bt-border font-display text-sm text-white"
        aria-hidden="true"
      >
        {initial}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={picture}
      alt=""
      width={size}
      height={size}
      onError={() => setFailed(true)}
      style={{ width: size, height: size }}
      className="shrink-0 border border-bt-border object-cover"
    />
  );
}

export function formatMoney(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
    }).format(cents / 100);
  } catch {
    return (cents / 100).toFixed(2);
  }
}

/* ------------------------------------------------------------------ */
/* Cart bar                                                            */
/* ------------------------------------------------------------------ */

/** One member's remaining wheel-pick allowance, shown in the cart bar in Event Mode. */
export interface CartBarAllowance {
  key: string;
  name: string;
  budgetCents: number;
  capCents: number;
  remainingCents: number;
  overCapCents: number;
}

function allowanceLeft(a: CartBarAllowance, currency: string): string {
  if (a.budgetCents <= 0) return "no budget";
  if (a.overCapCents > 0) return `over by ${formatMoney(a.overCapCents, currency)}`;
  return `${formatMoney(a.remainingCents, currency)} left`;
}

function allowanceOf(a: CartBarAllowance, currency: string): string {
  if (a.budgetCents <= 0) return "no budget set";
  if (a.overCapCents > 0) return `over by ${formatMoney(a.overCapCents, currency)}`;
  return `${formatMoney(a.remainingCents, currency)} of ${formatMoney(a.capCents, currency)} left`;
}

export function CartBar({
  items,
  currency,
  canSpin,
  allowances,
  selfKey,
  selfIsViewer = false,
  localActorOptions,
  onSelectLocalActor,
  proxyFor,
  budgetRejectTick = 0,
  spinLabel = "Spin all",
  onClear,
  clearLabel = "Clear",
  isLocked,
  onRemove,
  onSpin,
  onOpenCart,
}: {
  items: FamilyCartItem[];
  currency: string;
  canSpin: boolean;
  /** Each member's own remaining 50% allowance (no pooled cap: caps are per member). */
  allowances?: CartBarAllowance[];
  /** Whose allowance leads: the signed-in member (shared) or "adding as" member (local). */
  selfKey?: string;
  /** Shared cart: label the leading allowance "You" (picks follow the login). */
  selfIsViewer?: boolean;
  /** Local (unsaved) carts only: who this device adds picks as. */
  localActorOptions?: { key: string; name: string }[];
  onSelectLocalActor?: (key: string) => void;
  /** The family owner is adding for a member who isn't signed in. */
  proxyFor?: { key: string; name: string; onStop: () => void };
  budgetRejectTick?: number;
  spinLabel?: string;
  /** Left out when the viewer has nothing in the cart they may remove. */
  onClear?: () => void;
  clearLabel?: string;
  /** Games someone else added, which this viewer may not remove. */
  isLocked: (item: FamilyCartItem) => boolean;
  onRemove: (item: FamilyCartItem) => void;
  onSpin: () => void;
  /** Phones: tapping the count opens the full cart list (the thumbnail strip is hidden there). */
  onOpenCart?: () => void;
}) {
  const totalCents = items.reduce(
    (sum, { game: g }) => sum + (g.isFree ? 0 : g.finalPriceCents),
    0
  );
  if (items.length === 0) return null;

  const self = allowances?.find((a) => a.key === selfKey);
  const others = allowances?.filter((a) => a.key !== selfKey) ?? [];
  const selfLabel = selfIsViewer ? "You" : self?.name;
  const proxyAllowance = proxyFor ? allowances?.find((a) => a.key === proxyFor.key) : undefined;
  const showLocalSelect = Boolean(
    localActorOptions && localActorOptions.length > 1 && onSelectLocalActor
  );
  const showAllowanceRow = Boolean(allowances && allowances.length > 0) || showLocalSelect;
  const allowanceSummary = [
    self && selfLabel ? `${selfLabel}: ${allowanceOf(self, currency)}` : "",
    ...others.map((a) => `${a.name} ${allowanceLeft(a, currency)}`),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="sft-dock fixed inset-x-0 bottom-0 z-40 px-3 pb-3 sm:px-6 sm:pb-5 max-lg:px-2 max-lg:pb-2 pointer-events-none">
      <div className="mx-auto max-w-5xl pointer-events-auto sft-panel bg-bt-red shadow-[0_18px_60px_rgba(0,0,0,0.75)]">
        <div className="bg-bt-surface/95 backdrop-blur px-3.5 py-3 sm:px-5 max-lg:px-3 max-lg:py-2.5 flex flex-wrap items-center gap-x-4 gap-y-2.5 max-lg:gap-x-2 max-lg:gap-y-2">
          {/* Phone: the count opens the cart list */}
          <button
            type="button"
            onClick={onOpenCart}
            disabled={!onOpenCart}
            aria-label={`${items.length} ${items.length === 1 ? "game" : "games"} in cart, ${formatMoney(totalCents, currency)} total. Open cart`}
            className="lg:hidden flex min-h-11 min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer disabled:cursor-default"
          >
            <ShoppingCart className="h-5 w-5 text-bt-red shrink-0" />
            <span className="min-w-0 leading-tight">
              <span className="block font-display text-lg text-white tracking-wide">
                {items.length} {items.length === 1 ? "GAME" : "GAMES"}
              </span>
              <span
                key={budgetRejectTick > 0 ? `pbar-${budgetRejectTick}` : "pbar-0"}
                className={`block truncate font-sans text-xs text-bt-muted ${
                  budgetRejectTick > 0 ? "sft-shake-red" : ""
                }`}
              >
                {formatMoney(totalCents, currency)} total{onOpenCart ? " · View" : ""}
              </span>
            </span>
          </button>
          <div className="max-lg:hidden flex items-center gap-2.5 min-w-0">
            <ShoppingCart className="h-5 w-5 text-bt-red shrink-0" />
            <div className="leading-tight">
              <div className="font-display text-lg text-white tracking-wide">
                {items.length} {items.length === 1 ? "GAME" : "GAMES"}
              </div>
              <div
                key={budgetRejectTick > 0 ? `bar-${budgetRejectTick}` : "bar-0"}
                className={`font-sans text-[11px] text-bt-muted px-1 -mx-1 border border-transparent ${
                  budgetRejectTick > 0 ? "sft-shake-red" : ""
                }`}
              >
                {formatMoney(totalCents, currency)} total
              </div>
            </div>
          </div>

          <ul className="max-lg:hidden flex flex-1 min-w-0 items-center gap-1.5 overflow-x-auto py-0.5">
            {items.map((item) => {
              const g = item.game;
              const locked = isLocked(item);
              return (
              <li key={cartItemKey(item)} className="relative shrink-0 group/chip">
                <button
                  type="button"
                  onClick={() => onRemove(item)}
                  disabled={locked}
                  title={`${locked ? "" : "Remove "}${g.name} (added by ${item.addedByName})`}
                  aria-label={
                    locked
                      ? `${g.name}, added by ${item.addedByName}`
                      : `Remove ${g.name} from cart, added by ${item.addedByName}`
                  }
                  className="block h-9 w-[77px] overflow-hidden border border-bt-border bg-bt-bg cursor-pointer disabled:cursor-default focus-visible:outline-2 focus-visible:outline-bt-red"
                >
                  {g.headerImage ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={g.headerImage} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <Gamepad2 className="m-auto h-4 w-4 text-bt-dim" />
                  )}
                  {!locked && (
                    <span className="absolute inset-0 hidden items-center justify-center bg-black/70 group-hover/chip:flex">
                      <X className="h-4 w-4 text-white" />
                    </span>
                  )}
                </button>
              </li>
              );
            })}
          </ul>

          <div className="flex items-center gap-2 ml-auto">
            {onClear && (
              <button
                type="button"
                onClick={onClear}
                aria-label={clearLabel === "Clear" ? "Clear cart" : "Clear the games you added"}
                className="px-2.5 py-2 max-lg:min-h-11 max-lg:min-w-11 max-lg:justify-center border border-bt-border bg-bt-bg font-sans text-[11px] text-bt-muted hover:text-white hover:border-bt-red/60 inline-flex items-center gap-1.5 cursor-pointer max-lg:min-h-11 font-medium"
              >
                <Trash2 className="h-3.5 w-3.5 max-lg:h-4 max-lg:w-4" />
                <span className="max-sm:hidden">{clearLabel}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onSpin}
              disabled={!canSpin}
              title={canSpin ? undefined : "Add your family members first"}
              className="p5-btn px-5 py-2.5 max-lg:min-h-11 bg-bt-red text-white font-condensed font-bold uppercase tracking-wider text-sm inline-flex items-center gap-2 cursor-pointer max-lg:min-h-11 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Dices className="h-4 w-4" /> {spinLabel}
            </button>
          </div>

          {showAllowanceRow && (
            <div
              key={budgetRejectTick > 0 ? `allow-${budgetRejectTick}` : "allow-0"}
              className={`basis-full flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 border-t border-bt-border/70 pt-2 font-mono text-[11px] tabular-nums max-lg:flex-nowrap max-lg:overflow-hidden ${
                budgetRejectTick > 0 ? "sft-shake-red" : ""
              }`}
            >
              {showLocalSelect && localActorOptions && onSelectLocalActor && (
                <label className="inline-flex shrink-0 items-center gap-1.5 text-bt-muted">
                  <span className="font-sans uppercase tracking-wider text-[10px]">
                    Adding as
                  </span>
                  <select
                    value={selfKey ?? ""}
                    onChange={(e) => onSelectLocalActor(e.target.value)}
                    aria-label="Adding as"
                    className="h-6 max-lg:h-9 max-w-[9rem] border border-bt-border bg-bt-bg px-1.5 font-sans text-[11px] text-white outline-none focus:border-bt-red cursor-pointer"
                  >
                    {localActorOptions.map((o) => (
                      <option key={o.key} value={o.key}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {proxyFor && (
                <span className="inline-flex shrink-0 items-center gap-1.5 border border-amber-400/60 bg-amber-400/10 px-1.5 py-0.5 font-sans text-amber-200">
                  Adding for {proxyFor.name}
                  {proxyAllowance ? `: ${allowanceOf(proxyAllowance, currency)}` : ""}
                  <button
                    type="button"
                    onClick={proxyFor.onStop}
                    aria-label="Back to adding as me"
                    title="Back to adding as me"
                    className="sft-hit inline-flex items-center text-amber-200 hover:text-white cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}
              {self && selfLabel && (
                <span
                  className={`shrink-0 text-[13px] font-semibold ${
                    self.overCapCents > 0 ? "text-amber-300" : "text-white"
                  }`}
                >
                  {selfLabel}: {allowanceOf(self, currency)}
                </span>
              )}
              {others.length > 0 && (
                <p className="min-w-0 truncate text-bt-muted" title={allowanceSummary}>
                  {others.map((a, i) => (
                    <span key={a.key}>
                      {i > 0 && <span className="text-bt-dim"> · </span>}
                      <span className={a.overCapCents > 0 ? "text-amber-300" : undefined}>
                        {a.name} {allowanceLeft(a, currency)}
                      </span>
                    </span>
                  ))}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
