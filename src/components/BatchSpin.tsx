"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  Copy,
  Dices,
  FastForward,
  Gamepad2,
  RotateCcw,
  Share2,
  ShoppingCart,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { cartItemKey, type FamilyCartItem } from "@/lib/family-cart";
import {
  summarizeBatch,
  type BatchAssignment,
  type BatchMember,
} from "@/lib/batch-spin";
import { SpinWheel } from "@/components/SpinWheel";
import { SpinShareDialog } from "@/components/spin/SpinShareDialog";
import { buildSpinShareModel, initialOf, type SpinShareModel } from "@/lib/spin-share";
import { computeSyncedGameIndex } from "@/lib/live-spin";
import { oddsChanges, wheelSlices } from "@/lib/wheel";

export interface BatchPerson {
  memberId: string;
  name: string;
  avatarUrl?: string;
}

function Avatar({ person, size = 28 }: { person?: BatchPerson; size?: number }) {
  const [failed, setFailed] = useState(false);
  const initial = initialOf(person?.name ?? "?");
  if (!person?.avatarUrl || failed) {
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
      src={person.avatarUrl}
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

/* ------------------------------------------------------------------ */
/* Result modal                                                        */
/* ------------------------------------------------------------------ */

/** How long the winner stays on screen before the next wheel starts. */
const WINNER_HOLD_MS = 2400;

/** One game's wheel: the game, the spinning wheel, everyone's odds and how they moved. */
function WheelStage({
  assignment,
  gameNumber,
  gameCount,
  image,
  currency,
  members,
  people,
  previousOdds,
  landed,
  durationMs,
  onLanded,
  onNext,
}: {
  assignment: BatchAssignment;
  gameNumber: number;
  gameCount: number;
  image?: string;
  currency: string;
  members: BatchMember[];
  people: Map<string, BatchPerson>;
  previousOdds?: Record<string, number>;
  landed: boolean;
  durationMs: number;
  onLanded: () => void;
  onNext: () => void;
}) {
  const slices = useMemo(
    () =>
      wheelSlices(
        assignment.odds,
        members.map((m) => m.memberId)
      ),
    [assignment.odds, members]
  );
  const changes = useMemo(
    () => oddsChanges(previousOdds, assignment.odds),
    [previousOdds, assignment.odds]
  );
  const winnerId = assignment.memberId;
  const winner = winnerId ? people.get(winnerId) : undefined;
  const byOdds = [...slices].sort((a, b) => b.odds - a.odds);

  return (
    <section className="space-y-4 max-sm:flex max-sm:flex-col max-sm:gap-3 max-sm:space-y-0" aria-live="polite">
      <div className="flex items-center gap-3">
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={image}
            alt=""
            className="h-12 w-[104px] shrink-0 border border-bt-border object-cover"
          />
        ) : (
          <Gamepad2 className="h-6 w-6 shrink-0 text-bt-dim" />
        )}
        <div className="min-w-0 flex-1">
          <div className="font-sans text-[11px] font-medium uppercase tracking-wider text-bt-dim">
            Game {gameNumber} of {gameCount}
          </div>
          <div className="truncate text-base font-semibold text-white">{assignment.name}</div>
        </div>
        <div className="font-display text-xl text-white">
          {assignment.priceCents > 0 ? formatMoney(assignment.priceCents, currency) : "Free"}
        </div>
      </div>

      {/* Small phones: wheel, then who won, then the odds list, so the result is on screen */}
      <div className="grid items-center gap-4 sm:grid-cols-[minmax(0,1fr)_14rem] max-sm:contents">
        <SpinWheel
          slices={slices}
          people={people}
          winnerId={winnerId as string}
          durationMs={durationMs}
          onLanded={onLanded}
        />

        <ul className="space-y-1.5 max-sm:order-3">
          {byOdds.map((slice) => {
            const person = people.get(slice.memberId);
            const change = changes[slice.memberId];
            const isWinner = landed && slice.memberId === winnerId;
            return (
              <li
                key={slice.memberId}
                className={`flex items-center gap-2 border px-2 py-1.5 transition-colors ${
                  isWinner ? "border-bt-red bg-bt-red/15" : "border-bt-border bg-bt-bg/60"
                }`}
              >
                <Avatar person={person} size={24} />
                <span className="min-w-0 flex-1 truncate font-sans text-xs font-semibold text-white">
                  {person?.name ?? "?"}
                </span>
                <span className="font-display text-sm text-white">
                  {Math.round(slice.odds * 100)}%
                </span>
                {change !== null && change !== 0 && (
                  <span
                    className={`w-12 text-right font-sans text-[10px] font-semibold ${
                      change > 0 ? "text-emerald-400" : "text-bt-red"
                    }`}
                    title="Change since the last wheel"
                  >
                    {change > 0 ? "▲" : "▼"} {Math.abs(change)}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      <div className="flex min-h-[3.25rem] items-center justify-center max-sm:order-2">
        {landed && winner ? (
          <div className="sft-pop flex flex-wrap items-center justify-center gap-3 text-center">
            <Avatar person={winner} size={36} />
            <span className="font-display text-xl uppercase tracking-wide text-white">
              {winner.name} buys it
            </span>
            <button
              type="button"
              onClick={onNext}
              className="cursor-pointer max-lg:min-h-11 border border-bt-border bg-bt-bg px-3 py-1.5 max-lg:min-h-11 max-lg:px-4 max-lg:text-sm font-sans text-[11px] font-medium text-bt-muted transition-colors hover:border-bt-red/60 hover:text-white"
            >
              {gameNumber >= gameCount ? "See results" : "Next game"}
            </button>
          </div>
        ) : (
          <span className="font-sans text-xs font-medium uppercase tracking-widest text-bt-dim">
            Spinning…
          </span>
        )}
      </div>
    </section>
  );
}

/** Copies text, also where a frame such as the Discord Activity turns the clipboard API off. */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const field = document.createElement("textarea");
    field.value = text;
    field.readOnly = true;
    field.style.cssText = "position:fixed;top:0;left:0;opacity:0";
    document.body.appendChild(field);
    const focused = document.activeElement;
    field.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      // Blocked too; the button says so.
    }
    field.remove();
    if (focused instanceof HTMLElement) focused.focus();
    return ok;
  }
}

export function BatchSpinModal({
  assignments,
  members,
  people,
  currency,
  modeLabel,
  headerImages,
  budgetsByMemberId,
  liveSpin,
  onRespin,
  onSaveClaims,
  onClose,
}: {
  assignments: BatchAssignment[];
  members: BatchMember[];
  people: Map<string, BatchPerson>;
  currency: string;
  modeLabel: string;
  headerImages: Map<number, string>;
  budgetsByMemberId?: Map<string, number>;
  liveSpin?: {
    spinId: string;
    startedByName: string;
    startedAt: string;
    status: "active" | "claimed" | "closed";
  };
  onRespin: () => void;
  onSaveClaims: () => void;
  onClose: () => void;
}) {
  // Which game the wheel is on. Past the last game, the results are shown.
  const [stage, setStage] = useState(0);
  const [landed, setLanded] = useState(false);
  const [copied, setCopied] = useState<"yes" | "blocked" | null>(null);
  const [saved, setSaved] = useState(false);
  // The result as it was when Share was pressed, so a live update can't change it midway.
  const [sharing, setSharing] = useState<SpinShareModel | null>(null);

  const spinKey = liveSpin?.spinId ?? null;
  const liveStartedAt = liveSpin?.startedAt ?? null;
  const liveClaimed = liveSpin?.status === "claimed";

  // Marked as claimed here, or by anyone else watching the same live spin.
  const claimsSaved = saved || liveClaimed;

  // A new spin starts again from the first wheel (or synced position for late joiners).
  useEffect(() => {
    queueMicrotask(() => {
      const initialStage = liveStartedAt
        ? computeSyncedGameIndex(
            liveStartedAt,
            Date.now(),
            assignments.length,
            (assignments.length > 6 ? 4500 : 7000) + WINNER_HOLD_MS
          )
        : 0;
      setStage(initialStage);
      setLanded(false);
      setCopied(null);
      setSaved(false);
    });
  }, [assignments, spinKey, liveStartedAt]);

  const current = stage < assignments.length ? assignments[stage] : undefined;

  // A game nobody can buy (everyone owns it) has no wheel: move straight on.
  useEffect(() => {
    if (current && !current.memberId) queueMicrotask(() => setStage((s) => s + 1));
  }, [current]);

  // Once the wheel has stopped, show who won for a moment, then go to the next game.
  useEffect(() => {
    if (!landed) return;
    const timer = window.setTimeout(() => {
      setLanded(false);
      setStage((s) => s + 1);
    }, WINNER_HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [landed]);

  function nextWheel() {
    setLanded(false);
    setStage((s) => s + 1);
  }

  function skipToResults() {
    setLanded(false);
    setStage(assignments.length);
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const done = stage >= assignments.length;
  const summary = useMemo(
    () => summarizeBatch(assignments, members),
    [assignments, members]
  );
  const totalCents = assignments.reduce(
    (sum, a) => sum + (a.memberId ? a.priceCents : 0),
    0
  );

  function discordText(): string {
    const lines = ["🎰 SteamFT spin: who buys what"];
    for (const p of summary) {
      if (p.games.length === 0) continue;
      const games = p.games
        .map((g) => `${g.name} (${formatMoney(g.priceCents, currency)})`)
        .join(", ");
      lines.push(`• ${p.name}: ${formatMoney(p.totalCents, currency)} → ${games}`);
    }
    const skipped = assignments.filter((a) => !a.memberId);
    if (skipped.length > 0) {
      lines.push(`(skipped, everyone owns it: ${skipped.map((s) => s.name).join(", ")})`);
    }
    lines.push("https://steamft.com");
    return lines.join("\n");
  }

  function openShare() {
    setSharing(
      buildSpinShareModel({
        assignments,
        summary,
        people,
        headerImages,
        formatPrice: (cents) => formatMoney(cents, currency),
      })
    );
  }

  async function copy() {
    setCopied((await copyText(discordText())) ? "yes" : "blocked");
  }

  // Phones need the room for the wheel and the winner until these buttons can be used.
  const waiting = done ? "" : "max-sm:hidden";

  // Drawn on <body>: inside the page's <main> layer, the header and the phone tab bar would
  // cover the top and the buttons at the bottom.
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="batch-spin-title"
      className="sft-sheet-overlay fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sft-sheet p5-frame w-full max-w-2xl bg-bt-red/70 shadow-[0_24px_80px_rgba(0,0,0,0.85)]">
        <div className="bg-bt-surface flex max-h-[88vh] flex-col overflow-hidden">
          <div className="h-[2px] w-full bg-bt-red shrink-0" />
          <div className="flex items-center justify-between gap-3 border-b border-bt-border px-5 py-4 shrink-0">
            <div className="flex items-center gap-2.5">
              <Dices className="h-5 w-5 text-bt-red shrink-0" />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2
                    id="batch-spin-title"
                    className="font-display text-2xl tracking-wider uppercase text-white leading-none"
                  >
                    Who buys what
                  </h2>
                  {liveSpin && (
                    <span className="inline-flex items-center gap-1.5 border border-[#5865F2]/60 bg-[#5865F2]/20 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-[#c9cdfb]">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      Live in Discord · {liveSpin.startedByName}
                    </span>
                  )}
                </div>
                <p className="mt-1 font-sans text-[11px] text-bt-dim font-medium">
                  {assignments.length} games · {modeLabel} · balanced by money
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="cursor-pointer border border-bt-border bg-bt-elevated p-1.5 max-lg:h-11 max-lg:w-11 max-lg:inline-flex max-lg:items-center max-lg:justify-center text-bt-muted hover:border-bt-red hover:text-white transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="overflow-y-auto px-5 py-4 space-y-5">
            {!done && current?.memberId && (
              <WheelStage
                key={`${spinKey ?? ""}-${stage}`}
                assignment={current}
                gameNumber={stage + 1}
                gameCount={assignments.length}
                image={headerImages.get(current.appid)}
                currency={currency}
                members={members}
                people={people}
                previousOdds={assignments
                  .slice(0, stage)
                  .reverse()
                  .find((a) => a.memberId)?.odds}
                landed={landed}
                durationMs={assignments.length > 6 ? 4500 : 7000}
                onLanded={() => setLanded(true)}
                onNext={nextWheel}
              />
            )}

            {done && (
            <ol className="space-y-2" aria-live="polite">
              {assignments.map((a, i) => {
                const winner = a.memberId ? people.get(a.memberId) : undefined;
                const odds = a.memberId ? a.odds[a.memberId] : undefined;
                return (
                  <li
                    key={`${a.appid}-${i}`}
                    className={`flex items-center gap-3 border px-2.5 py-2 transition-colors ${
                      winner
                        ? "border-bt-red/50 bg-bt-red/[0.07]"
                        : "border-bt-border bg-bt-bg/60"
                    }`}
                  >
                    <div className="hidden sm:block h-10 w-[86px] shrink-0 overflow-hidden border border-bt-border bg-bt-bg">
                      {headerImages.get(a.appid) ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={headerImages.get(a.appid)}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Gamepad2 className="m-auto mt-2.5 h-4 w-4 text-bt-dim" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="line-clamp-2 text-sm font-semibold leading-snug text-white">
                        {a.name}
                      </div>
                      <div className="font-sans text-[11px] text-bt-muted">
                        {a.priceCents > 0 ? formatMoney(a.priceCents, currency) : "Free"}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center justify-end gap-2 text-right sm:min-w-[8.5rem]">
                      {(
                        winner ? (
                          <>
                            <div className="leading-tight">
                              <div className="font-sans text-sm font-semibold text-white">
                                {winner.name}
                              </div>
                              {typeof odds === "number" && (
                                <div className="font-sans text-[11px] text-bt-dim">
                                  {Math.round(odds * 100)}% odds
                                </div>
                              )}
                            </div>
                            <span className="sft-pop">
                              <Avatar person={winner} size={30} />
                            </span>
                          </>
                        ) : (
                          <span className="font-sans text-[11px] text-bt-dim font-medium">
                            {a.skipReason === "everyone-owns"
                              ? "Everyone owns it"
                              : a.skipReason === "over-budget"
                                ? "Over everyone's budget"
                                : "Nobody to assign"}
                          </span>
                        )
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
            )}

            {done && (
              <section className="space-y-2.5">
                <div className="flex items-baseline justify-between gap-2 border-b border-bt-border pb-1.5">
                  <h3 className="font-condensed text-sm font-bold uppercase tracking-[0.14em] text-white inline-flex items-center gap-1.5">
                    <Tag className="h-3.5 w-3.5 text-bt-red" /> Per person
                  </h3>
                  <span className="font-sans text-[11px] text-bt-muted">
                    {formatMoney(totalCents, currency)} total
                  </span>
                </div>
                <ul className="grid gap-2 sm:grid-cols-2">
                  {summary.map((p) => {
                    const share = totalCents > 0 ? p.totalCents / totalCents : 0;
                    const memberBudget = budgetsByMemberId?.get(p.memberId) ?? 0;
                    return (
                      <li
                        key={p.memberId}
                        className="border border-bt-border bg-bt-bg/60 px-3 py-2.5"
                      >
                        <div className="flex items-center gap-2.5">
                          <Avatar person={people.get(p.memberId)} size={26} />
                          <span className="min-w-0 flex-1 truncate font-sans text-sm font-semibold text-white">
                            {p.name}
                          </span>
                          <span className="font-display text-base text-white">
                            {formatMoney(p.totalCents, currency)}
                            {memberBudget > 0 && (
                              <span className="ml-1 font-mono text-[10px] text-bt-muted">
                                / {formatMoney(memberBudget, currency)}
                              </span>
                            )}
                          </span>
                        </div>
                        <div className="mt-2 h-1.5 w-full bg-bt-elevated">
                          <div
                            className="h-full bg-bt-red"
                            style={{ width: `${Math.round(share * 100)}%` }}
                          />
                        </div>
                        <div className="mt-1.5 font-sans text-[11px] text-bt-muted line-clamp-2">
                          {p.games.length > 0
                            ? p.games.map((g) => g.name).join(" · ")
                            : "Nothing this round"}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-bt-border px-5 py-3.5 shrink-0">
            {!done && (
              <button
                type="button"
                onClick={skipToResults}
                className="px-3 py-2 max-lg:min-h-11 border border-bt-border bg-bt-bg font-sans text-[11px] text-bt-muted hover:text-white hover:border-bt-red/60 inline-flex items-center gap-1.5 cursor-pointer max-lg:min-h-11 font-medium"
              >
                <FastForward className="h-3.5 w-3.5" /> Skip to results
              </button>
            )}
            <button
              type="button"
              onClick={onRespin}
              disabled={!done}
              title={done ? undefined : "Available once the results are in"}
              className={`px-3 py-2 max-lg:min-h-11 border border-bt-border bg-bt-bg font-sans text-[11px] text-bt-muted hover:text-white hover:border-bt-red/60 inline-flex items-center gap-1.5 cursor-pointer max-lg:min-h-11 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:text-bt-muted disabled:hover:border-bt-border font-medium ${waiting}`}
            >
              <RotateCcw className="h-3.5 w-3.5" /> Respin
            </button>
            <button
              type="button"
              onClick={() => {
                onSaveClaims();
                setSaved(true);
              }}
              disabled={!done || claimsSaved}
              className={`px-3 py-2 max-lg:min-h-11 border border-bt-border bg-bt-bg font-sans text-[11px] text-bt-muted hover:text-white hover:border-bt-red/60 inline-flex items-center gap-1.5 cursor-pointer max-lg:min-h-11 disabled:opacity-50 disabled:cursor-not-allowed font-medium ${waiting}`}
            >
              <Check className="h-3.5 w-3.5" /> {claimsSaved ? "Claims saved" : "Mark as claimed"}
            </button>
            <button
              type="button"
              onClick={() => void copy()}
              disabled={!done}
              className={`px-3 py-2 max-lg:min-h-11 border border-bt-border bg-bt-bg font-sans text-[11px] text-bt-muted hover:text-white hover:border-bt-red/60 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed font-medium ${waiting}`}
            >
              {copied === "yes" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied === "yes" ? "Copied" : copied === "blocked" ? "Copy blocked" : "Copy text"}
            </button>
            <button
              type="button"
              onClick={openShare}
              disabled={!done || !assignments.some((a) => a.memberId)}
              className={`p5-btn px-4 py-2 max-lg:min-h-11 max-sm:basis-full bg-bt-red text-white font-condensed font-bold uppercase tracking-wider text-sm inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${waiting}`}
            >
              <Share2 className="h-4 w-4" /> Share picture
            </button>
          </div>
        </div>
      </div>
      {sharing && <SpinShareDialog model={sharing} onClose={() => setSharing(null)} />}
    </div>,
    document.body
  );
}
