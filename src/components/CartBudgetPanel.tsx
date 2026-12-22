"use client";

import { useState } from "react";
import { RotateCcw, ShieldCheck, Wallet } from "lucide-react";
import {
  MAX_MEMBER_BUDGET_CENTS,
  type CartBudgetSummary,
  type MemberBudgetStatus,
} from "@/lib/cart-budget";
import { formatMoney } from "@/components/BatchSpin";

interface CartBudgetPanelProps {
  summary: CartBudgetSummary;
  currency: string;
  shared: boolean;
  canEditAll: boolean;
  currentUserSteamId64?: string;
  avatarById: Map<string, string | undefined>;
  /** In local (non-shared) mode, lets the user pick which member is adding games. */
  localActorKey?: string;
  onSelectLocalActor?: (key: string) => void;
  onSetBudget: (memberKey: string, budgetCents: number) => void;
  onClearBudgets: () => void;
}

function MemberBudgetRow({
  member,
  currency,
  avatarUrl,
  canEdit,
  isCurrentActor,
  showActorSelect,
  onSelectActor,
  onCommitBudget,
}: {
  member: MemberBudgetStatus;
  currency: string;
  avatarUrl?: string;
  canEdit: boolean;
  isCurrentActor: boolean;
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
    if (!Number.isFinite(parsed) || parsed < 0) return;
    const cents = Math.min(MAX_MEMBER_BUDGET_CENTS, Math.round(parsed * 100));
    if (cents !== member.budgetCents) onCommitBudget(cents);
  };

  const pct =
    member.capCents > 0
      ? Math.min(100, Math.round((member.usedCents / member.capCents) * 100))
      : member.usedCents > 0
        ? 100
        : 0;
  const isOver = member.overCapCents > 0;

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
                  {isCurrentActor ? "Adding" : "Pick as"}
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

        <label className="flex items-center gap-1.5 shrink-0">
          <span className="sr-only">{member.name} budget contribution</span>
          <span className="font-mono text-[10px] uppercase tracking-wider text-bt-dim">
            Budget
          </span>
          <input
            type="number"
            min={0}
            max={MAX_MEMBER_BUDGET_CENTS / 100}
            step="1"
            inputMode="decimal"
            disabled={!canEdit}
            value={displayValue}
            placeholder="0"
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.currentTarget.blur();
              }
            }}
            className="w-20 border border-bt-border bg-bt-surface px-2 py-1 text-right font-mono text-xs tabular-nums text-white outline-none focus:border-bt-red disabled:opacity-50"
          />
        </label>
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
          {member.budgetCents <= 0 ? (
            <span className="text-bt-dim">No budget set</span>
          ) : isOver ? (
            <span className="text-amber-300 font-semibold">
              Over cap by {formatMoney(member.overCapCents, currency)}
            </span>
          ) : (
            <span className="text-emerald-300">
              {formatMoney(member.remainingCents, currency)} left
            </span>
          )}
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
  currentUserSteamId64,
  avatarById,
  localActorKey,
  onSelectLocalActor,
  onSetBudget,
  onClearBudgets,
}: CartBudgetPanelProps) {
  if (summary.members.length === 0) return null;

  return (
    <section className="border border-bt-border bg-bt-surface/70 p-4 space-y-3.5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-1.5 font-condensed text-xs font-bold uppercase tracking-[0.16em] text-white">
            <Wallet className="h-3.5 w-3.5 text-bt-red" />
            Wheel Budget &amp; 50% Pick Cap
          </div>
          <p className="text-xs text-bt-muted">
            Each member&apos;s wheel additions are capped at 50% of their budget
            contribution (e.g. $20 → $10, $50 → $25) so picks stay proportional
            and half the pot stays protected.
          </p>
        </div>

        {summary.active && canEditAll && (
          <button
            type="button"
            onClick={onClearBudgets}
            className="px-2.5 py-1 border border-bt-border bg-bt-bg font-sans text-[11px] text-bt-muted hover:border-bt-red hover:text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <RotateCcw className="h-3 w-3" /> Reset budgets
          </button>
        )}
      </div>

      {summary.active && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div className="border border-bt-border bg-bt-bg/70 px-3 py-2">
            <div className="font-mono text-[10px] uppercase tracking-wider text-bt-dim">
              Total pot
            </div>
            <div className="font-display text-xl text-white tabular-nums">
              {formatMoney(summary.totalPotCents, currency)}
            </div>
          </div>
          <div className="border border-bt-border bg-bt-bg/70 px-3 py-2">
            <div className="font-mono text-[10px] uppercase tracking-wider text-bt-dim">
              Wheel picks (50% cap)
            </div>
            <div className="font-display text-xl text-white tabular-nums">
              {formatMoney(summary.totalAddedCents, currency)}{" "}
              <span className="font-mono text-xs text-bt-muted">
                / {formatMoney(summary.totalCapCents, currency)}
              </span>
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

      <ul className="grid grid-cols-1 md:grid-cols-2 gap-2">
        {summary.members.map((member) => {
          const isSelf =
            Boolean(currentUserSteamId64) &&
            member.steamId64 === currentUserSteamId64;
          const canEdit = canEditAll || isSelf;
          const isCurrentActor = shared
            ? isSelf
            : member.key === localActorKey;
          return (
            <MemberBudgetRow
              key={member.key}
              member={member}
              currency={currency}
              avatarUrl={avatarById.get(member.memberId)}
              canEdit={canEdit}
              isCurrentActor={isCurrentActor}
              showActorSelect={!shared && summary.members.length > 1}
              onSelectActor={
                !shared && onSelectLocalActor
                  ? () => onSelectLocalActor(member.key)
                  : undefined
              }
              onCommitBudget={(cents) => onSetBudget(member.key, cents)}
            />
          );
        })}
      </ul>
    </section>
  );
}
