"use client";

import { useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  UserPlus,
  UserRound,
  Wallet,
  X,
} from "lucide-react";
import {
  BUDGET_STEP_CENTS,
  MAX_MEMBER_BUDGET_CENTS,
  clampBudgetCents,
  stepBudgetCents,
  type CartBudgetSummary,
  type MemberBudgetStatus,
} from "@/lib/cart-budget";
import { initialOf } from "@/lib/spin-share";
import { formatMoney } from "@/components/BatchSpin";

/** The arrows move in steps of 5; typed values are kept to the cent. */
const BUDGET_STEP_UNITS = BUDGET_STEP_CENTS / 100;

interface CartBudgetPanelProps {
  summary: CartBudgetSummary;
  currency: string;
  shared: boolean;
  canEditAll: boolean;
  eventMode: boolean;
  canToggleEventMode?: boolean;
  onToggleEventMode: () => void;
  budgetRejectTick: number;
  currentUserSteamId64?: string;
  avatarById: Map<string, string | undefined>;
  /** Shared cart: the signed-in member's budget key (undefined when not on the roster). */
  viewerKey?: string;
  /** Whose 50% cap new picks are charged to right now (viewer, owner's pick, or local). */
  chargedKey?: string;
  /** Local (unsaved) carts only: who this device is adding picks as. */
  localActor?: { key: string; onSelect: (key: string) => void };
  /** Family owner only: add picks for a member who isn't signed in. */
  ownerProxy?: {
    options: { key: string; name: string }[];
    selectedKey: string | null;
    onSelect: (key: string | null) => void;
  };
  onSetBudget: (memberKey: string, budgetCents: number) => void;
  onClearBudgets: () => void;
}

function MemberBudgetRow({
  member,
  currency,
  avatarUrl,
  canEdit,
  isCurrentActor,
  isViewer,
  budgetRejectTick,
  onCommitBudget,
}: {
  member: MemberBudgetStatus;
  currency: string;
  avatarUrl?: string;
  canEdit: boolean;
  isCurrentActor: boolean;
  isViewer: boolean;
  budgetRejectTick: number;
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
    const cents = clampBudgetCents(parsed * 100);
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
              {initialOf(member.name)}
            </span>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-sm font-semibold text-white">
                {member.name}
              </span>
              {isViewer && (
                <span className="px-1.5 py-0.5 text-[10px] font-mono uppercase tracking-wider border border-bt-red/60 text-white">
                  You
                </span>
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
            className="h-7 w-6 max-lg:h-11 max-lg:w-11 inline-flex items-center justify-center border border-r-0 border-bt-border bg-bt-elevated text-bt-muted hover:text-white hover:border-bt-red/70 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
          >
            <ChevronLeft className="h-3.5 w-3.5 max-lg:h-5 max-lg:w-5" />
          </button>
          <input
            type="number"
            min={0}
            max={MAX_MEMBER_BUDGET_CENTS / 100}
            step="any"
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
              } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                e.preventDefault();
                stepBy(e.key === "ArrowUp" ? 1 : -1);
              }
            }}
            className="h-7 w-16 max-lg:h-11 max-lg:w-[4.5rem] border border-bt-border bg-bt-surface px-1.5 text-center font-mono text-xs tabular-nums text-white outline-none focus:border-bt-red disabled:opacity-50 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
          />
          <button
            type="button"
            disabled={!canEdit || member.budgetCents >= MAX_MEMBER_BUDGET_CENTS}
            onClick={() => stepBy(1)}
            aria-label={`Increase ${member.name} budget by ${BUDGET_STEP_UNITS}`}
            title="+5"
            className="h-7 w-6 max-lg:h-11 max-lg:w-11 inline-flex items-center justify-center border border-l-0 border-bt-border bg-bt-elevated text-bt-muted hover:text-white hover:border-bt-red/70 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
          >
            <ChevronRight className="h-3.5 w-3.5 max-lg:h-5 max-lg:w-5" />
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

/** "$2.50 left", "no budget", "over by $1.00": one member's remaining allowance. */
export function allowanceLeftText(
  m: Pick<MemberBudgetStatus, "budgetCents" | "remainingCents" | "overCapCents">,
  currency: string
): string {
  if (m.budgetCents <= 0) return "no budget";
  if (m.overCapCents > 0) return `over by ${formatMoney(m.overCapCents, currency)}`;
  return `${formatMoney(m.remainingCents, currency)} left`;
}

/** "$2.50 of $12.50 left": the prominent figure for the member picks are charged to. */
function allowanceOfText(m: MemberBudgetStatus, currency: string): string {
  if (m.budgetCents <= 0) return "no budget set yet";
  if (m.overCapCents > 0) return `over by ${formatMoney(m.overCapCents, currency)}`;
  return `${formatMoney(m.remainingCents, currency)} of ${formatMoney(m.capCents, currency)} left`;
}

function OwnerProxyControl({
  proxy,
}: {
  proxy: NonNullable<CartBudgetPanelProps["ownerProxy"]>;
}) {
  const [open, setOpen] = useState(false);
  const selected = proxy.options.find((o) => o.key === proxy.selectedKey);

  if (selected) {
    return (
      <div className="flex flex-wrap items-center gap-2 border border-amber-400/50 bg-amber-400/[0.07] px-3 py-2 text-xs">
        <UserPlus className="h-3.5 w-3.5 text-amber-300" />
        <span className="text-white">
          Adding for <span className="font-semibold">{selected.name}</span>: new picks count
          against {selected.name}&apos;s 50%.
        </span>
        <button
          type="button"
          onClick={() => {
            proxy.onSelect(null);
            setOpen(false);
          }}
          className="ml-auto inline-flex items-center gap-1 border border-bt-border bg-bt-bg px-2 py-0.5 max-lg:min-h-11 text-[11px] text-bt-muted hover:border-bt-red hover:text-white cursor-pointer max-lg:min-h-11 transition-colors"
        >
          <X className="h-3 w-3" /> Back to adding as me
        </button>
      </div>
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 max-lg:min-h-11 text-[11px] text-bt-dim underline decoration-dotted underline-offset-2 hover:text-white cursor-pointer max-lg:min-h-11"
      >
        <UserPlus className="h-3 w-3" /> Add for a member who isn&apos;t signed in
      </button>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2 border border-bt-border bg-bt-bg/60 px-3 py-2 text-xs">
      <label htmlFor="sft-owner-proxy" className="text-bt-muted">
        Add for
      </label>
      <select
        id="sft-owner-proxy"
        defaultValue=""
        onChange={(e) => {
          if (e.target.value) proxy.onSelect(e.target.value);
        }}
        className="h-7 max-lg:h-11 min-w-0 max-w-[14rem] border border-bt-border bg-bt-surface px-2 font-sans text-xs text-white outline-none focus:border-bt-red cursor-pointer"
      >
        <option value="" disabled>
          Choose a member
        </option>
        {proxy.options.map((o) => (
          <option key={o.key} value={o.key}>
            {o.name}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={() => setOpen(false)}
        className="max-lg:min-h-11 text-[11px] text-bt-dim hover:text-white cursor-pointer max-lg:min-h-11"
      >
        Cancel
      </button>
      <span className="basis-full text-[11px] text-bt-dim">
        Owner only, for someone who can&apos;t sign in right now. Everyone else&apos;s picks
        follow their own login.
      </span>
    </div>
  );
}

export function CartBudgetPanel({
  summary,
  currency,
  shared,
  canEditAll,
  eventMode,
  canToggleEventMode = true,
  onToggleEventMode,
  budgetRejectTick,
  currentUserSteamId64,
  avatarById,
  viewerKey,
  chargedKey,
  localActor,
  ownerProxy,
  onSetBudget,
  onClearBudgets,
}: CartBudgetPanelProps) {
  if (summary.members.length === 0) return null;
  // The member whose allowance leads: the signed-in member (shared) or "adding as" (local).
  const selfKey = shared ? viewerKey : localActor?.key ?? chargedKey;
  const self = summary.members.find((m) => m.key === selfKey);
  const others = summary.members.filter((m) => m.key !== selfKey);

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
              ? "Each member can add games worth up to 50% of their own budget ($100 → $50, $25 → $12.50). Someone else's budget never changes yours. The arrows move by 5, or type any amount."
              : "Turn on Event Mode for sale nights: each member's wheel picks are capped at 50% of their own budget."}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {eventMode && summary.active && canEditAll && (
            <button
              type="button"
              onClick={onClearBudgets}
              className="px-2.5 py-1 max-lg:min-h-11 border border-bt-border bg-bt-bg font-sans text-[11px] text-bt-muted hover:border-bt-red hover:text-white inline-flex items-center gap-1.5 cursor-pointer max-lg:min-h-11 transition-colors"
            >
              <RotateCcw className="h-3 w-3" /> Reset budgets
            </button>
          )}
          <button
            type="button"
            role="switch"
            aria-checked={eventMode}
            disabled={!canToggleEventMode}
            title={
              canToggleEventMode
                ? undefined
                : "Only the family owner can turn off Event Mode while budgets are active"
            }
            onClick={onToggleEventMode}
            className={`sft-hit relative inline-flex h-6 w-11 shrink-0 items-center border transition-colors ${
              canToggleEventMode
                ? "cursor-pointer"
                : "cursor-not-allowed opacity-60"
            } ${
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

          <div
            key={budgetRejectTick > 0 ? `you-${budgetRejectTick}` : "you-0"}
            className={`space-y-1.5 border border-bt-red/40 bg-bt-red/[0.05] px-3 py-2.5 ${
              budgetRejectTick > 0 ? "sft-shake-red" : ""
            }`}
          >
            {!shared && localActor ? (
              <div className="flex flex-wrap items-center gap-2">
                <label
                  htmlFor="sft-adding-as"
                  className="inline-flex items-center gap-1.5 font-condensed text-xs font-bold uppercase tracking-[0.14em] text-white"
                >
                  <UserRound className="h-3.5 w-3.5 text-bt-red" /> Adding as
                </label>
                <select
                  id="sft-adding-as"
                  value={localActor.key}
                  onChange={(e) => localActor.onSelect(e.target.value)}
                  className="h-7 max-lg:h-11 min-w-0 max-w-[14rem] border border-bt-border bg-bt-surface px-2 font-sans text-xs text-white outline-none focus:border-bt-red cursor-pointer"
                >
                  {summary.members.map((m) => (
                    <option key={m.key} value={m.key}>
                      {m.name}
                    </option>
                  ))}
                </select>
                {self && (
                  <span className="font-display text-lg text-white tabular-nums">
                    {allowanceOfText(self, currency)}
                  </span>
                )}
                <span className="basis-full text-[11px] text-bt-dim">
                  Saved on this device only, so choose who each pick is for. Saved families
                  charge each pick to whoever is signed in.
                </span>
              </div>
            ) : self ? (
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="inline-flex items-center gap-1.5 font-condensed text-xs font-bold uppercase tracking-[0.14em] text-white">
                  <UserRound className="h-3.5 w-3.5 text-bt-red" /> {shared ? "You" : self.name}
                </span>
                <span
                  className={`font-display text-xl tabular-nums ${
                    self.overCapCents > 0 ? "text-amber-300" : "text-white"
                  }`}
                >
                  {allowanceOfText(self, currency)}
                </span>
                {shared && (
                  <span className="text-[11px] text-bt-dim">
                    Games you add count against your own 50%, because you&apos;re signed in.
                  </span>
                )}
              </div>
            ) : shared ? (
              <p className="text-xs text-amber-200">
                Your signed-in Steam account isn&apos;t on this family&apos;s roster, so you have no
                budget to pick with. Ask the owner to add your Steam profile, or sign in with
                the Steam account that is listed (in Discord, link that Steam account first).
              </p>
            ) : null}
            {others.length > 0 && (
              <p className="font-mono text-[11px] tabular-nums text-bt-muted">
                {others.map((m, i) => (
                  <span key={m.key}>
                    {i > 0 && <span className="text-bt-dim"> · </span>}
                    <span
                      className={
                        m.key === chargedKey
                          ? "text-amber-300 font-semibold"
                          : m.overCapCents > 0
                            ? "text-amber-300"
                            : undefined
                      }
                    >
                      {m.name} {allowanceLeftText(m, currency)}
                    </span>
                  </span>
                ))}
              </p>
            )}
          </div>

          {shared && ownerProxy && <OwnerProxyControl proxy={ownerProxy} />}

          <ul className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {summary.members.map((member) => {
              const isSelf =
                Boolean(currentUserSteamId64) &&
                member.steamId64 === currentUserSteamId64;
              // The shared cart saves budgets per Steam account.
              const canEdit =
                (canEditAll || isSelf) && (!shared || Boolean(member.steamId64));
              const isCurrentActor = member.key === chargedKey;
              return (
                <MemberBudgetRow
                  key={member.key}
                  member={member}
                  currency={currency}
                  avatarUrl={avatarById.get(member.memberId)}
                  canEdit={canEdit}
                  isCurrentActor={isCurrentActor}
                  isViewer={shared && member.key === viewerKey}
                  budgetRejectTick={budgetRejectTick}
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
