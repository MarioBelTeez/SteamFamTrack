"use client";

import type { CSSProperties } from "react";
import type { BatchAssignment, BatchMember } from "@/lib/batch-spin";
import { Avatar, formatMoney, type BatchPerson } from "@/components/BatchSpin";
import { useCountTo } from "@/components/spin/useCountTo";

/** Neighbouring rows lean by different amounts. */
const LEAN = [-1.2, 0.7, -0.5, 1.1, -1, 0.5];
const SHIFT = [0, 8, -4, 6, -2, 4];

/** The row, with the lean it keeps for the whole spin. */
function PersonRow({
  index,
  member,
  person,
  spentCents,
  hasBudgets,
  chance,
  noChance,
  paidCents,
  payKey,
  currency,
}: {
  index: number;
  member: BatchMember;
  person?: BatchPerson;
  spentCents: number;
  hasBudgets: boolean;
  /** 0..1, undefined when not on this wheel, null once the spin is over. */
  chance: number | undefined | null;
  noChance: string;
  /** What this person just paid, while the winner is on screen. */
  paidCents?: number;
  payKey: string;
  currency: string;
}) {
  const budget = member.budgetCents ?? 0;
  const left = Math.max(0, budget - spentCents);
  const money = Math.round(useCountTo(hasBudgets ? left : spentCents));
  const percent = Math.round(useCountTo((chance ?? 0) * 100, 450));
  const out = chance === undefined;
  const style = {
    "--lean": `${LEAN[index % LEAN.length]}deg`,
    "--shift": `${SHIFT[index % SHIFT.length]}px`,
    "--left": budget > 0 ? left / budget : 0,
  } as CSSProperties;

  return (
    <li
      className={`spin-person ${out ? "is-out" : ""} ${paidCents !== undefined ? "is-hit" : ""}`}
      style={style}
    >
      <Avatar person={person} size={56} />
      <div className="spin-person-info">
        <div className="spin-person-name">{person?.name ?? member.name}</div>
        <div className="spin-person-money">
          {!hasBudgets
            ? `${formatMoney(money, currency)} so far`
            : budget > 0
              ? `${formatMoney(money, currency)} left of ${formatMoney(budget, currency)}`
              : "No budget"}
        </div>
        {hasBudgets && (
          <div className="spin-bar" aria-hidden="true">
            <u />
            <i />
          </div>
        )}
      </div>
      <div className="spin-person-chance">
        {chance === null ? formatMoney(spentCents, currency) : out ? noChance : `${percent}%`}
      </div>
      {paidCents !== undefined && (
        <div key={payKey} className="spin-pay" aria-hidden="true">
          {paidCents > 0 ? `-${formatMoney(paidCents, currency)}` : "Free"}
        </div>
      )}
    </li>
  );
}

/** Everyone in the spin: their money, their chance, and who just paid. */
export function SpinPeople({
  members,
  people,
  assignments,
  stage,
  landed,
  currency,
}: {
  members: BatchMember[];
  people: Map<string, BatchPerson>;
  assignments: BatchAssignment[];
  /** Current game, or the number of games once the spin is over. */
  stage: number;
  /** The wheel has stopped on this game's winner. */
  landed: boolean;
  currency: string;
}) {
  const current: BatchAssignment | undefined = assignments[stage];
  const settled = assignments.slice(0, landed ? stage + 1 : stage);
  const hasBudgets = members.some((m) => (m.budgetCents ?? 0) > 0);

  return (
    <ul
      className="spin-people"
      aria-label="Everyone in the spin"
      data-many={members.length > 6 || undefined}
      // Scrollable with the keyboard when the list is long.
      tabIndex={members.length > 6 ? 0 : undefined}
    >
      {members.map((m, i) => {
        const spentCents = settled.reduce(
          (sum, a) => sum + (a.memberId === m.memberId ? a.priceCents : 0),
          0
        );
        const cannotAfford =
          hasBudgets && current && (m.budgetCents ?? 0) - spentCents < current.priceCents;
        return (
          <PersonRow
            key={m.memberId}
            index={i}
            member={m}
            person={people.get(m.memberId)}
            spentCents={spentCents}
            hasBudgets={hasBudgets}
            chance={current ? current.odds[m.memberId] : null}
            noChance={cannotAfford ? "Can't afford" : "Has it"}
            paidCents={
              landed && current?.memberId === m.memberId ? current.priceCents : undefined
            }
            payKey={String(stage)}
            currency={currency}
          />
        );
      })}
    </ul>
  );
}
