"use client";

import type { CSSProperties } from "react";
import type { BatchAssignment, BatchPersonSummary } from "@/lib/batch-spin";
import { Avatar, formatMoney, type BatchPerson } from "@/components/BatchSpin";

const LEAN = [-1.2, 0.7, -0.5, 1.1, -1, 0.5];

const SKIP_TEXT: Record<NonNullable<BatchAssignment["skipReason"]>, string> = {
  "everyone-owns": "Everyone has it already",
  "over-budget": "Over everyone's budget",
  "no-members": "Nobody to buy it",
};

/** Who buys what, biggest spender first. */
export function SpinReceipt({
  summary,
  skipped,
  people,
  currency,
  hasBudgets,
  titleId,
}: {
  summary: BatchPersonSummary[];
  /** Games nobody got. */
  skipped: BatchAssignment[];
  people: Map<string, BatchPerson>;
  currency: string;
  hasBudgets: boolean;
  titleId: string;
}) {
  const count = summary.reduce((sum, p) => sum + p.games.length, 0);
  const totalCents = summary.reduce((sum, p) => sum + p.totalCents, 0);

  return (
    <section className="spin-receipt" aria-labelledby={titleId} tabIndex={0}>
      <h2 id={titleId}>
        Who buys <span>what</span>
      </h2>
      <p>
        {count} {count === 1 ? "game" : "games"}, {formatMoney(totalCents, currency)} in total.
        {hasBudgets ? " Everyone stayed within their budget." : ""}
      </p>
      <div className="spin-bills">
        {summary.map((p, i) => (
          <article key={p.memberId} style={{ "--lean": `${LEAN[i % LEAN.length]}deg` } as CSSProperties}>
            <h3>
              <Avatar person={people.get(p.memberId)} size={46} />
              <span>{p.name}</span>
              <b>{formatMoney(p.totalCents, currency)}</b>
            </h3>
            <ul>
              {p.games.map((g, n) => (
                <li key={`${g.appid}-${n}`}>
                  <span>{g.name}</span>
                  <span>{g.priceCents > 0 ? formatMoney(g.priceCents, currency) : "Free"}</span>
                </li>
              ))}
              {p.games.length === 0 && <li>Nothing this time</li>}
            </ul>
          </article>
        ))}
        {skipped.length > 0 && (
          <article className="is-skipped">
            <h3>
              <span>Not bought</span>
            </h3>
            <ul>
              {skipped.map((a, i) => (
                <li key={`${a.appid}-${i}`}>
                  <span>{a.name}</span>
                  <span>{SKIP_TEXT[a.skipReason ?? "no-members"]}</span>
                </li>
              ))}
            </ul>
          </article>
        )}
      </div>
    </section>
  );
}
