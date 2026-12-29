"use client";

import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import {
  BUDGET_STEP_CENTS,
  MAX_MEMBER_BUDGET_CENTS,
  clampBudgetCents,
  stepBudgetCents,
  type CartBudgetSummary,
  type MemberBudgetStatus,
} from "@/lib/cart-budget";
import { formatMoney } from "@/components/BatchSpin";
import { MemberFace } from "@/components/FairShareWall";

const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red";
const quietButton = `inline-flex min-h-11 cursor-pointer items-center font-condensed text-lg font-bold text-white underline decoration-bt-red decoration-2 underline-offset-4 transition-colors hover:text-bt-red ${focus}`;
const select =
  "min-h-11 min-w-0 max-w-full cursor-pointer border border-bt-border bg-bt-surface px-3 font-sans text-base text-white outline-none focus:border-bt-red";
const stepButton = `inline-flex h-14 w-12 shrink-0 cursor-pointer items-center justify-center bg-bt-surface text-white transition-colors hover:bg-bt-red hover:text-bt-on-accent disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-bt-surface disabled:hover:text-white ${focus}`;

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
  /** Cents each member still has to spend on games from earlier spins, by member id. */
  owedById: Map<string, number>;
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
  owedCents,
  canEdit,
  isCurrentActor,
  isViewer,
  budgetRejectTick,
  onCommitBudget,
}: {
  member: MemberBudgetStatus;
  currency: string;
  avatarUrl?: string;
  owedCents: number;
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

  const isOver = member.overCapCents > 0;
  const shake = isCurrentActor && budgetRejectTick > 0;

  return (
    <li className="flex items-center gap-5 py-5 max-sm:flex-col max-sm:items-stretch max-sm:gap-3">
      <div className="flex min-w-0 flex-1 items-center gap-5 max-lg:gap-4">
        <MemberFace
          name={member.name}
          avatarUrl={avatarUrl ?? ""}
          className={`h-20 w-20 text-3xl max-lg:h-14 max-lg:w-14 max-lg:text-2xl ${
            isViewer ? "outline-4 outline-bt-red" : ""
          }`}
        />
        <div className="min-w-0">
          <p className="break-words font-condensed text-2xl font-bold leading-tight text-white">
            {member.name}
            {isViewer && " (you)"}
          </p>
          <p
            key={shake ? `rej-${budgetRejectTick}` : "ok"}
            className={`font-sans text-base tabular-nums ${shake ? "sft-shake-red" : ""} ${
              isOver ? "font-semibold text-white" : "text-bt-muted"
            }`}
          >
            {member.budgetCents <= 0
              ? "No budget yet"
              : isOver
                ? `Picked ${formatMoney(member.overCapCents, currency)} too much`
                : `Can pick games worth ${formatMoney(member.remainingCents, currency)}`}
          </p>
          {owedCents > 0 && (
            <p className="font-sans text-base tabular-nums text-bt-muted">
              {formatMoney(owedCents, currency)} goes to games they still have to buy
            </p>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center">
        <button
          type="button"
          disabled={!canEdit || member.budgetCents <= 0}
          onClick={() => stepBy(-1)}
          aria-label={`Decrease ${member.name} budget by ${BUDGET_STEP_UNITS}`}
          className={stepButton}
        >
          <Minus aria-hidden="true" className="h-6 w-6" />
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
          aria-label={`${member.name} budget in ${currency}`}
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
          className="h-14 w-32 border-b-4 border-bt-border bg-transparent px-1 text-center font-display text-5xl! leading-none tabular-nums text-white outline-none transition-colors placeholder:text-bt-muted focus:border-bt-red disabled:opacity-60 max-sm:flex-1 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        <button
          type="button"
          disabled={!canEdit || member.budgetCents >= MAX_MEMBER_BUDGET_CENTS}
          onClick={() => stepBy(1)}
          aria-label={`Increase ${member.name} budget by ${BUDGET_STEP_UNITS}`}
          className={stepButton}
        >
          <Plus aria-hidden="true" className="h-6 w-6" />
        </button>
      </div>
    </li>
  );
}

/** Owner only: put picks on the budget of someone who can't sign in right now. */
function OwnerProxyControl({
  proxy,
}: {
  proxy: NonNullable<CartBudgetPanelProps["ownerProxy"]>;
}) {
  return (
    <label className="flex flex-wrap items-center gap-x-4 gap-y-2 font-sans text-base text-bt-muted">
      Games I add count for
      <select
        value={proxy.selectedKey ?? ""}
        onChange={(e) => proxy.onSelect(e.target.value || null)}
        className={select}
      >
        <option value="">me</option>
        {proxy.options.map((o) => (
          <option key={o.key} value={o.key}>
            {o.name}
          </option>
        ))}
      </select>
    </label>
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
  owedById,
  viewerKey,
  chargedKey,
  localActor,
  ownerProxy,
  onSetBudget,
  onClearBudgets,
}: CartBudgetPanelProps) {
  if (summary.members.length === 0) return null;

  return (
    <section aria-labelledby="budgets-title">
      <h3
        id="budgets-title"
        className="origin-left -rotate-2 text-balance font-display text-[clamp(3.25rem,6.6vw,8rem)] leading-[0.88] text-white"
      >
        {summary.active && eventMode
          ? `${formatMoney(summary.totalPotCents, currency)} to spend`
          : "Who can spend what?"}
      </h3>
      <p className="mt-8 max-w-[62ch] font-sans text-lg leading-relaxed text-bt-muted max-lg:mt-6">
        {eventMode
          ? "Everyone can pick games for up to half of their own budget. On the wheel, more money left means a bigger slice, and nobody gets a game they can't pay for."
          : "Set what everyone can spend and nobody gets a game they can't pay for. Or skip it and spin without budgets."}
        {eventMode && summary.totalAddedCents > 0
          ? ` ${formatMoney(summary.totalAddedCents, currency)} is in the cart so far.`
          : ""}
      </p>

      <div className="mt-6 flex flex-wrap items-center gap-x-8 gap-y-3">
        <button
          type="button"
          role="switch"
          aria-checked={eventMode}
          disabled={!canToggleEventMode}
          onClick={onToggleEventMode}
          className={`inline-flex min-h-11 items-center gap-4 font-condensed text-xl font-bold text-white ${
            canToggleEventMode ? "cursor-pointer" : "cursor-not-allowed"
          } ${focus}`}
        >
          <span
            aria-hidden="true"
            className={`relative h-8 w-16 shrink-0 transition-colors ${
              eventMode ? "bg-bt-red" : "bg-bt-elevated"
            }`}
          >
            <span
              className={`absolute left-1 top-1 h-6 w-6 transition-transform ${
                eventMode ? "translate-x-8 bg-bt-on-accent" : "bg-bt-muted"
              }`}
            />
          </span>
          Use budgets
        </button>
        {!canToggleEventMode && (
          <p className="font-sans text-base text-bt-muted">Only the owner can turn them off.</p>
        )}
        {eventMode && summary.active && canEditAll && (
          <button type="button" onClick={onClearBudgets} className={quietButton}>
            Reset budgets
          </button>
        )}
      </div>

      {eventMode && (
        <>
          {shared && !viewerKey && (
            <p className="mt-6 max-w-[70ch] border-l-4 border-bt-red bg-bt-surface px-5 py-4 font-sans text-base text-white">
              The Steam account you signed in with isn&apos;t in this family, so you have no
              budget to pick with. Ask the owner to add your Steam profile, or sign in with the
              one that&apos;s listed. In Discord, link that account first.
            </p>
          )}
          <ul className="mt-8 grid gap-x-16 border-t-2 border-bt-red xl:grid-cols-2 max-xl:divide-y max-xl:divide-bt-border max-lg:mt-6">
            {summary.members.map((member) => {
              const isSelf =
                Boolean(currentUserSteamId64) && member.steamId64 === currentUserSteamId64;
              return (
                <MemberBudgetRow
                  key={member.key}
                  member={member}
                  currency={currency}
                  avatarUrl={avatarById.get(member.memberId)}
                  owedCents={owedById.get(member.memberId) ?? 0}
                  // The shared cart saves budgets per Steam account.
                  canEdit={(canEditAll || isSelf) && (!shared || Boolean(member.steamId64))}
                  isCurrentActor={member.key === chargedKey}
                  isViewer={shared && member.key === viewerKey}
                  budgetRejectTick={budgetRejectTick}
                  onCommitBudget={(cents) => onSetBudget(member.key, cents)}
                />
              );
            })}
          </ul>
          <div className="mt-4">
            {shared && ownerProxy && <OwnerProxyControl proxy={ownerProxy} />}
            {!shared && localActor && (
              <label className="flex flex-wrap items-center gap-x-4 gap-y-2 font-sans text-base text-bt-muted">
                Games I add count for
                <select
                  value={localActor.key}
                  onChange={(e) => localActor.onSelect(e.target.value)}
                  className={select}
                >
                  {summary.members.map((m) => (
                    <option key={m.key} value={m.key}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        </>
      )}
    </section>
  );
}
