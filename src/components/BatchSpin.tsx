"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  Dices,
  Gamepad2,
  Loader2,
  RotateCcw,
  ShoppingCart,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import type { EnrichedStoreGame } from "@/lib/steam-check";
import {
  summarizeBatch,
  type BatchAssignment,
  type BatchMember,
} from "@/lib/batch-spin";

export interface BatchPerson {
  memberId: string;
  name: string;
  avatarUrl?: string;
}

function Avatar({ person, size = 28 }: { person?: BatchPerson; size?: number }) {
  const [failed, setFailed] = useState(false);
  const initial = (person?.name ?? "?").trim().charAt(0).toUpperCase() || "?";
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

export function CartBar({
  cart,
  currency,
  canSpin,
  onClear,
  onRemove,
  onSpin,
}: {
  cart: EnrichedStoreGame[];
  currency: string;
  canSpin: boolean;
  onClear: () => void;
  onRemove: (appid: number) => void;
  onSpin: () => void;
}) {
  const totalCents = cart.reduce(
    (sum, g) => sum + (g.isFree ? 0 : g.finalPriceCents),
    0
  );
  if (cart.length === 0) return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 px-3 pb-3 sm:px-6 sm:pb-5 pointer-events-none">
      <div className="mx-auto max-w-5xl pointer-events-auto sft-panel bg-bt-red shadow-[0_18px_60px_rgba(0,0,0,0.75)]">
        <div className="bg-bt-surface/95 backdrop-blur px-3.5 py-3 sm:px-5 flex flex-wrap items-center gap-x-4 gap-y-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShoppingCart className="h-5 w-5 text-bt-red shrink-0" />
            <div className="leading-tight">
              <div className="font-display text-lg text-white tracking-wide">
                {cart.length} {cart.length === 1 ? "GAME" : "GAMES"}
              </div>
              <div className="font-mono text-[11px] text-bt-muted">
                {formatMoney(totalCents, currency)} total
              </div>
            </div>
          </div>

          <ul className="flex flex-1 min-w-0 items-center gap-1.5 overflow-x-auto py-0.5">
            {cart.map((g) => (
              <li key={g.appid} className="relative shrink-0 group/chip">
                <button
                  type="button"
                  onClick={() => onRemove(g.appid)}
                  title={`Remove ${g.name}`}
                  aria-label={`Remove ${g.name} from cart`}
                  className="block h-9 w-[77px] overflow-hidden border border-bt-border bg-bt-bg cursor-pointer focus-visible:outline-2 focus-visible:outline-bt-red"
                >
                  {g.headerImage ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={g.headerImage} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <Gamepad2 className="m-auto h-4 w-4 text-bt-dim" />
                  )}
                  <span className="absolute inset-0 hidden items-center justify-center bg-black/70 group-hover/chip:flex">
                    <X className="h-4 w-4 text-white" />
                  </span>
                </button>
              </li>
            ))}
          </ul>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClear}
              className="px-2.5 py-2 border border-bt-border bg-bt-bg font-mono text-[10px] uppercase tracking-wider text-bt-muted hover:text-white hover:border-bt-red/60 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" /> Clear
            </button>
            <button
              type="button"
              onClick={onSpin}
              disabled={!canSpin}
              title={canSpin ? undefined : "Add your family members first"}
              className="p5-btn px-5 py-2.5 bg-bt-red text-white font-condensed font-bold uppercase tracking-wider text-sm inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Dices className="h-4 w-4" /> Spin all
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Result modal                                                        */
/* ------------------------------------------------------------------ */

const REVEAL_MS = 650;

export function BatchSpinModal({
  assignments,
  members,
  people,
  currency,
  modeLabel,
  headerImages,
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
  onRespin: () => void;
  onSaveClaims: () => void;
  onClose: () => void;
}) {
  const [revealed, setRevealed] = useState(0);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const timers = useRef<number[]>([]);

  // Reveal the rows one by one; restart whenever a new spin comes in.
  useEffect(() => {
    for (const t of timers.current) window.clearTimeout(t);
    timers.current = [];
    queueMicrotask(() => {
      setRevealed(0);
      setCopied(false);
      setSaved(false);
    });
    assignments.forEach((_, i) => {
      timers.current.push(
        window.setTimeout(() => setRevealed(i + 1), REVEAL_MS * (i + 1))
      );
    });
    const pending = timers.current;
    return () => {
      for (const t of pending) window.clearTimeout(t);
    };
  }, [assignments]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const done = revealed >= assignments.length;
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

  async function copy() {
    try {
      await navigator.clipboard.writeText(discordText());
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="batch-spin-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="p5-frame w-full max-w-2xl bg-bt-red/70 shadow-[0_24px_80px_rgba(0,0,0,0.85)]">
        <div className="bg-bt-surface flex max-h-[88vh] flex-col overflow-hidden">
          <div className="h-[2px] w-full bg-bt-red shrink-0" />
          <div className="flex items-center justify-between gap-3 border-b border-bt-border px-5 py-4 shrink-0">
            <div className="flex items-center gap-2.5">
              <Dices className="h-5 w-5 text-bt-red shrink-0" />
              <div>
                <h2
                  id="batch-spin-title"
                  className="font-display text-2xl tracking-wider uppercase text-white leading-none"
                >
                  Who buys what
                </h2>
                <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.16em] text-bt-dim">
                  {assignments.length} games · {modeLabel} · balanced by money
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="cursor-pointer border border-bt-border bg-bt-elevated p-1.5 text-bt-muted hover:border-bt-red hover:text-white transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="overflow-y-auto px-5 py-4 space-y-5">
            <ol className="space-y-2" aria-live="polite">
              {assignments.map((a, i) => {
                const isShown = i < revealed;
                const isRolling = i === revealed && !done;
                const winner = a.memberId ? people.get(a.memberId) : undefined;
                const odds = a.memberId ? a.odds[a.memberId] : undefined;
                return (
                  <li
                    key={a.appid}
                    className={`flex items-center gap-3 border px-2.5 py-2 transition-colors ${
                      isShown && winner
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
                      <div className="font-mono text-[11px] text-bt-muted">
                        {a.priceCents > 0 ? formatMoney(a.priceCents, currency) : "Free"}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center justify-end gap-2 text-right sm:min-w-[8.5rem]">
                      {isShown ? (
                        winner ? (
                          <>
                            <div className="leading-tight">
                              <div className="font-condensed text-sm font-bold uppercase tracking-wide text-white">
                                {winner.name}
                              </div>
                              {typeof odds === "number" && (
                                <div className="font-mono text-[10px] text-bt-dim">
                                  {Math.round(odds * 100)}% odds
                                </div>
                              )}
                            </div>
                            <span className="sft-pop">
                              <Avatar person={winner} size={30} />
                            </span>
                          </>
                        ) : (
                          <span className="font-mono text-[10px] uppercase tracking-wider text-bt-dim">
                            {a.skipReason === "everyone-owns"
                              ? "Everyone owns it"
                              : "Nobody to assign"}
                          </span>
                        )
                      ) : isRolling ? (
                        <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-bt-red">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Rolling
                        </span>
                      ) : (
                        <span className="font-mono text-[10px] text-bt-dim">…</span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>

            {done && (
              <section className="space-y-2.5">
                <div className="flex items-baseline justify-between gap-2 border-b border-bt-border pb-1.5">
                  <h3 className="font-condensed text-sm font-bold uppercase tracking-[0.14em] text-white inline-flex items-center gap-1.5">
                    <Tag className="h-3.5 w-3.5 text-bt-red" /> Per person
                  </h3>
                  <span className="font-mono text-[11px] text-bt-muted">
                    {formatMoney(totalCents, currency)} total
                  </span>
                </div>
                <ul className="grid gap-2 sm:grid-cols-2">
                  {summary.map((p) => {
                    const share = totalCents > 0 ? p.totalCents / totalCents : 0;
                    return (
                      <li
                        key={p.memberId}
                        className="border border-bt-border bg-bt-bg/60 px-3 py-2.5"
                      >
                        <div className="flex items-center gap-2.5">
                          <Avatar person={people.get(p.memberId)} size={26} />
                          <span className="min-w-0 flex-1 truncate font-condensed text-sm font-bold uppercase tracking-wide text-white">
                            {p.name}
                          </span>
                          <span className="font-display text-base text-white">
                            {formatMoney(p.totalCents, currency)}
                          </span>
                        </div>
                        <div className="mt-2 h-1.5 w-full bg-bt-elevated">
                          <div
                            className="h-full bg-bt-red"
                            style={{ width: `${Math.round(share * 100)}%` }}
                          />
                        </div>
                        <div className="mt-1.5 font-mono text-[10px] text-bt-muted line-clamp-2">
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
            <button
              type="button"
              onClick={onRespin}
              className="px-3 py-2 border border-bt-border bg-bt-bg font-mono text-[11px] uppercase tracking-wider text-bt-muted hover:text-white hover:border-bt-red/60 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Respin
            </button>
            <button
              type="button"
              onClick={() => {
                onSaveClaims();
                setSaved(true);
              }}
              disabled={!done || saved}
              className="px-3 py-2 border border-bt-border bg-bt-bg font-mono text-[11px] uppercase tracking-wider text-bt-muted hover:text-white hover:border-bt-red/60 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Check className="h-3.5 w-3.5" /> {saved ? "Claims saved" : "Mark as claimed"}
            </button>
            <button
              type="button"
              onClick={() => void copy()}
              disabled={!done}
              className="p5-btn px-4 py-2 bg-bt-red text-white font-condensed font-bold uppercase tracking-wider text-sm inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? "Copied" : "Copy for Discord"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
