"use client";

import { useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  UserRound,
  Wallet,
} from "lucide-react";
import {
  BUDGET_STEP_CENTS,
  MAX_MEMBER_BUDGET_CENTS,
  roundBudgetToStep,
  stepBudgetCents,
  type CartBudgetSummary,
  type MemberBudgetStatus,
} from "@/lib/cart-budget";
import { formatMoney } from "@/components/BatchSpin";

/** The arrows, the native spinner and typed values all move in steps of 5. */
const BUDGET_STEP_UNITS = BUDGET_STEP_CENTS / 100;

interface CartBudgetPanelProps {
  summary: CartBudgetSummary;
  currency: string;
  shared: boolean;
  canEditAll: boolean;
  eventMode: boolean;
  onToggleEventMode: () => void;
  budgetRejectTick: number;
  currentUserSteamId64?: string;
  avatarById: Map<string, string | undefined>;
  /** Member whose 50% cap new picks are charged to ("Picking for"). */
  actorKey?: string;
  /** Budget keys of members that can be picked for (shared carts need a Steam account). */
  pickableKeys: string[];
  onSelectActor: (key: string) => void;
  onSetBudget: (memberKey: string, budgetCents: number) => void;
  onClearBudgets: () => void;
}

function MemberBudgetRow({
  member,
  currency,
  avatarUrl,
  canEdit,
  isCurrentActor,
  budgetRejectTick,
  showActorSelect,
  onSelectActor,
  onCommitBudget,
}: {
  member: MemberBudgetStatus;
  currency: string;
  avatarUrl?: string;
  canEdit: boolean;
  isCurrentActor: boolean;
  budgetRejectTick: number;
  showActorSelect: boolean;
  onSelectActor?: () => void;
  onCommitBudget: (cents: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const displayValue =
    draft !== null
      ? draft
      : member.budgetCents > 0
        ? String(
            member.budgetCents % 100 === 0
              ? member.budgetCents / 100
              : (member.budgetCents / 100).toFixed(2)
          )
        : "";

  const commit = () => {
    if (draft === null) return;
    const trimmed = draft.trim().replace(",", ".");
    setDraft(null);
    if (!trimmed) {
      if (member.budgetCents !== 0) onCommitBudget(0);
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) return;
    // Nearest multiple of 5, never below 0 (23 -> 25, 22 -> 20).
    const cents = roundBudgetToStep(Math.round(parsed * 100));
    if (cents !== member.budgetCents) onCommitBudget(cents);
  };

  const stepBy = (direction: 1 | -1) => {
    if (!canEdit) return;
    setDraft(null);
    const next = stepBudgetCents(member.budgetCents, direction);
    if (next !== member.budgetCents) onCommitBudget(next);
  };

  const pct =
    member.capCents > 0
      ? Math.min(100, Math.round((member.usedCents / member.capCents) * 100))
      : member.usedCents > 0
        ? 100
        : 0;
  const isOver = member.overCapCents > 0;
  const shakeBalance = isCurrentActor && budgetRejectTick > 0;

  return (
    <li
      className={`border px-3 py-2.5 space-y-2 transition-colors ${
        isCurrentActor
          ? "border-bt-red/60 bg-bt-red/[0.06]"
          : "border-bt-border bg-bt-bg/60"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={avatarUrl}
              alt=""
              className="h-7 w-7 shrink-0 border border-bt-border object-cover"
            />
          ) : (
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center border border-bt-border bg-bt-elevated font-display text-xs text-white">
              {member.name.slice(0, 1).toUpperCase()}
            </span>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-sm font-semibold text-white">
                {member.name}
              </span>
              {showActorSelect && onSelectActor && (
                <button
                  type="button"
                  onClick={onSelectActor}
                  className={`px-1.5 py-0.5 text-[10px] font-mono uppercase tracking-wider border cursor-pointer transition-colors ${
                    isCurrentActor
                      ? "bg-bt-red border-bt-red text-white font-bold"
                      : "bg-bt-surface border-bt-border text-bt-muted hover:text-white"
                  }`}
                >
                  {isCurrentActor ? "Picking" : "Pick for"}
                </button>
              )}
            </div>
            <div className="font-mono text-[10px] text-bt-muted tabular-nums">
              50% cap:{" "}
              <span className="text-white">
                {formatMoney(member.capCents, currency)}
              </span>
            </div>
          </div>
        </div>

        {/* Sleek left/right stepper arrows flanking the budget input */}
        <div className="flex items-center shrink-0">
          <span className="sr-only">{member.name} budget contribution</span>
          <button
            type="button"
            disabled={!canEdit || member.budgetCents <= 0}
            onClick={() => stepBy(-1)}
            aria-label={`Decrease ${member.name} budget by ${BUDGET_STEP_UNITS}`}
            title="-5"
            className="h-7 w-6 inline-flex items-center justify-center border border-r-0 border-bt-border bg-bt-elevated text-bt-muted hover:text-white hover:border-bt-red/70 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <input
            type="number"
            min={0}
            max={MAX_MEMBER_BUDGET_CENTS / 100}
            step={BUDGET_STEP_UNITS}
            inputMode="decimal"
            disabled={!canEdit}
            value={displayValue}
            placeholder="0"
            aria-label={`${member.name} budget`}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.currentTarget.blur();
              }
            }}
            className="h-7 w-16 border border-bt-border bg-bt-surface px-1.5 text-center font-mono text-xs tabular-nums text-white outline-none focus:border-bt-red disabled:opacity-50 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
          />
          <button
            type="button"
            disabled={!canEdit || member.budgetCents >= MAX_MEMBER_BUDGET_CENTS}
            onClick={() => stepBy(1)}
            aria-label={`Increase ${member.name} budget by ${BUDGET_STEP_UNITS}`}
            title="+5"
            className="h-7 w-6 inline-flex items-center justify-center border border-l-0 border-bt-border bg-bt-elevated text-bt-muted hover:text-white hover:border-bt-red/70 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="space-y-1">
        <div className="h-1.5 w-full bg-bt-elevated overflow-hidden">
          <div
            className={`h-full transition-all ${
              isOver ? "bg-amber-400" : "bg-bt-red"
            }`}
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="flex items-center justify-between gap-2 font-mono text-[10px] tabular-nums">
          <span className="text-bt-muted">
            Added {formatMoney(member.usedCents, currency)} /{" "}
            {formatMoney(member.capCents, currency)}
          </span>
          <span
            key={shakeBalance ? `rej-${budgetRejectTick}` : "ok"}
            className={`px-1.5 py-0.5 border border-transparent transition-colors ${
              shakeBalance ? "sft-shake-red" : ""
            } ${
              member.budgetCents <= 0
                ? "text-bt-dim"
                : isOver
                  ? "text-amber-300 font-semibold"
                  : "text-emerald-300"
            }`}
          >
            {member.budgetCents <= 0
              ? "No budget set"
              : isOver
                ? `Over cap by ${formatMoney(member.overCapCents, currency)}`
                : `${formatMoney(member.remainingCents, currency)} left`}
          </span>
        </div>
      </div>
    </li>
  );
}

export function CartBudgetPanel({
  summary,
  currency,
  shared,
  canEditAll,
  eventMode,
  onToggleEventMode,
  budgetRejectTick,
  currentUserSteamId64,
  avatarById,
  actorKey,
  pickableKeys,
  onSelectActor,
  onSetBudget,
  onClearBudgets,
}: CartBudgetPanelProps) {
  if (summary.members.length === 0) return null;
  const pickable = new Set(pickableKeys);
  const pickableMembers = summary.members.filter((m) => pickable.has(m.key));
  const actor = summary.members.find((m) => m.key === actorKey);

  return (
    <section className="border border-bt-border bg-bt-surface/70 p-4 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Sparkles
              className={`h-3.5 w-3.5 ${
                eventMode ? "text-bt-red" : "text-bt-dim"
              }`}
            />
            <span className="font-condensed text-xs font-bold uppercase tracking-[0.16em] text-white">
              Event Mode
            </span>
            <span
              className={`px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider border ${
                eventMode
                  ? "border-bt-red/60 bg-bt-red/15 text-white"
                  : "border-bt-border bg-bt-bg text-bt-dim"
              }`}
            >
              {eventMode ? "On" : "Off"}
            </span>
          </div>
          <p className="text-xs text-bt-muted">
            {eventMode
              ? "Each member can add games worth up to 50% of their own budget ($100 → $50, $25 → $12.50). Someone else's budget never changes yours. Budgets go in steps of 5."
              : "Turn on Event Mode for sale nights: each member's wheel picks are capped at 50% of their own budget."}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {eventMode && summary.active && canEditAll && (
            <button
              type="button"
              onClick={onClearBudgets}
              className="px-2.5 py-1 border border-bt-border bg-bt-bg font-sans text-[11px] text-bt-muted hover:border-bt-red hover:text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <RotateCcw className="h-3 w-3" /> Reset budgets
            </button>
          )}
          <button
            type="button"
            role="switch"
            aria-checked={eventMode}
            onClick={onToggleEventMode}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center border transition-colors cursor-pointer ${
              eventMode
                ? "border-bt-red bg-bt-red"
                : "border-bt-border bg-bt-bg hover:border-bt-muted"
            }`}
          >
            <span className="sr-only">Toggle Event Mode</span>
            <span
              className={`inline-block h-4 w-4 bg-white transition-transform ${
                eventMode ? "translate-x-5" : "translate-x-1"
              }`}
            />
          </button>
        </div>
      </div>

      {eventMode && (
        <>
          {summary.active && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="border border-bt-border bg-bt-bg/70 px-3 py-2">
                <div className="font-mono text-[10px] uppercase tracking-wider text-bt-dim inline-flex items-center gap-1">
                  <Wallet className="h-3 w-3" /> Total pot
                </div>
                <div className="font-display text-xl text-white tabular-nums">
                  {formatMoney(summary.totalPotCents, currency)}
                </div>
              </div>
              <div
                key={budgetRejectTick > 0 ? `cap-${budgetRejectTick}` : "cap-0"}
                className={`border border-bt-border bg-bt-bg/70 px-3 py-2 ${
                  budgetRejectTick > 0 ? "sft-shake-red" : ""
                }`}
              >
                <div className="font-mono text-[10px] uppercase tracking-wider text-bt-dim">
                  Picked so far
                </div>
                <div className="font-display text-xl text-white tabular-nums">
                  {formatMoney(summary.totalAddedCents, currency)}
                </div>
              </div>
              <div className="border border-emerald-500/30 bg-emerald-500/[0.06] px-3 py-2">
                <div className="font-mono text-[10px] uppercase tracking-wider text-emerald-300 inline-flex items-center gap-1">
                  <ShieldCheck className="h-3 w-3" /> Protected pot
                </div>
                <div className="font-display text-xl text-white tabular-nums">
                  {formatMoney(summary.protectedPotCents, currency)}
                </div>
              </div>
            </div>
          )}

          {actor && pickableMembers.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 border border-bt-red/40 bg-bt-red/[0.05] px-3 py-2">
              <label
                htmlFor="sft-picking-for"
                className="inline-flex items-center gap-1.5 font-condensed text-xs font-bold uppercase tracking-[0.14em] text-white"
              >
                <UserRound className="h-3.5 w-3.5 text-bt-red" /> Picking for
              </label>
              <select
                id="sft-picking-for"
                value={actor.key}
                disabled={pickableMembers.length < 2}
                onChange={(e) => onSelectActor(e.target.value)}
                className="h-7 min-w-0 max-w-[14rem] border border-bt-border bg-bt-surface px-2 font-sans text-xs text-white outline-none focus:border-bt-red cursor-pointer disabled:cursor-default"
              >
                {pickableMembers.map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.name}
                    {Boolean(currentUserSteamId64) && m.steamId64 === currentUserSteamId64
                      ? " (you)"
                      : ""}
                  </option>
                ))}
              </select>
              {actor && (
                <span className="font-mono text-[11px] tabular-nums text-bt-muted">
                  {actor.budgetCents <= 0
                    ? "no budget set yet"
                    : `${formatMoney(actor.remainingCents, currency)} of ${formatMoney(actor.capCents, currency)} left`}
                </span>
              )}
              <span className="basis-full text-[11px] text-bt-dim">
                New games you add count against this member&apos;s 50%. Removing a game frees
                the allowance of whoever it was added for.
              </span>
            </div>
          )}

          <ul className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {summary.members.map((member) => {
              const isSelf =
                Boolean(currentUserSteamId64) &&
                member.steamId64 === currentUserSteamId64;
              // The shared cart saves budgets per Steam account.
              const canEdit =
                (canEditAll || isSelf) && (!shared || Boolean(member.steamId64));
              const isCurrentActor = member.key === actorKey;
              return (
                <MemberBudgetRow
                  key={member.key}
                  member={member}
                  currency={currency}
                  avatarUrl={avatarById.get(member.memberId)}
                  canEdit={canEdit}
                  isCurrentActor={isCurrentActor}
                  budgetRejectTick={budgetRejectTick}
                  showActorSelect={
                    Boolean(actorKey) &&
                    pickableMembers.length > 1 &&
                    pickable.has(member.key)
                  }
                  onSelectActor={() => onSelectActor(member.key)}
                  onCommitBudget={(cents) => onSetBudget(member.key, cents)}
                />
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
