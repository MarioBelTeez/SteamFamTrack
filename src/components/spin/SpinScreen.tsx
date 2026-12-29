"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, Copy, Loader2, ReceiptText, RotateCcw, Share2, X } from "lucide-react";
import {
  summarizeBatch,
  type BatchAssignment,
  type BatchMember,
} from "@/lib/batch-spin";
import { activityImageUrl, isDiscordActivityEnvironment } from "@/lib/discord-activity";
import { buildSpinShareModel, type SpinShareModel } from "@/lib/spin-share";
import { gameTimingAt } from "@/lib/spin-timing";
import { wheelSlices } from "@/lib/wheel";
import { Avatar, formatMoney, type BatchPerson } from "@/components/BatchSpin";
import { BuySteps } from "@/components/buy/BuySteps";
import { SpinWheel } from "@/components/SpinWheel";
import { SpinPeople } from "@/components/spin/SpinPeople";
import { SpinReceipt } from "@/components/spin/SpinReceipt";
import { SpinShareDialog } from "@/components/spin/SpinShareDialog";
import { useSpinRun } from "@/components/spin/useSpinRun";
import "./spin.css";

/** Copies text, also where a frame such as the Discord Activity turns the clipboard API off. */
async function copyText(text: string, host: HTMLElement): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const field = document.createElement("textarea");
    field.value = text;
    field.readOnly = true;
    field.style.cssText = "position:fixed;top:0;left:0;opacity:0";
    // Inside the open dialog: the rest of the page can't take focus.
    host.appendChild(field);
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

/** Wide art first, the small store picture where Steam has none. */
function artBackground(appid: number, header: string | undefined, inActivity: boolean): string {
  return [
    `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appid}/library_hero.jpg`,
    header,
  ]
    .map((url) => activityImageUrl(url, inActivity))
    .filter(Boolean)
    .map((url) => `url(${JSON.stringify(url)})`)
    .join(",");
}

function oddsText(members: BatchMember[], hasBudgets: boolean): string {
  const byContribution = members.some((m) => m.baseDelta !== members[0].baseDelta);
  if (hasBudgets) {
    return byContribution
      ? "More money left means a bigger slice. Whoever added the most to the family gets a smaller one."
      : "More money left means a bigger slice.";
  }
  return byContribution
    ? "Whoever added the least to the family gets the biggest slice."
    : "Everyone starts equal. Each game you get makes your slice smaller.";
}

/**
 * The whole spin, full screen: a wheel per game, then who buys what. One run per mount, so
 * give it a new key for a new spin.
 */
export function SpinScreen({
  assignments,
  members,
  people,
  currency: viewerCurrency,
  headerImages,
  liveSpin,
  now = Date.now,
  startOnReceipt = false,
  claimed = false,
  error,
  onRespin,
  onSaveClaims,
  onSaveReceipt,
  onOpenReceipt,
  onGoToStep,
  onClose,
}: {
  assignments: BatchAssignment[];
  members: BatchMember[];
  people: Map<string, BatchPerson>;
  currency: string;
  headerImages: Map<number, string>;
  liveSpin?: {
    startedByName: string;
    startedAt: string;
  };
  /** The clock live spins run on: the server's, so a wrong clock here doesn't matter. */
  now?: () => number;
  /** Reopened from the Receipt step. */
  startOnReceipt?: boolean;
  /** Already saved, here or by anyone else watching. */
  claimed?: boolean;
  /** Why a new spin didn't start. */
  error?: string | null;
  /** Left out when there is nothing to spin. */
  onRespin?: () => void;
  onSaveClaims: () => void;
  /** Saved families: keeps who has to buy what. Resolves to false when it didn't work. */
  onSaveReceipt?: () => Promise<boolean>;
  /** Set once this spin is on the family's receipt. */
  onOpenReceipt?: () => void;
  onGoToStep: (step: "cart" | "budgets") => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState<"yes" | "blocked" | null>(null);
  const [saved, setSaved] = useState(false);
  const [receipt, setReceipt] = useState<"idle" | "saving" | "failed">("idle");
  // The result as it was when Share was pressed, so a live update can't change it midway.
  const [sharing, setSharing] = useState<SpinShareModel | null>(null);
  const [inActivity] = useState(isDiscordActivityEnvironment);

  const played = useMemo(() => assignments.map((a) => Boolean(a.memberId)), [assignments]);
  const run = useSpinRun(played, liveSpin ? Date.parse(liveSpin.startedAt) : null, now, startOnReceipt);
  const done = run.position.phase === "done";
  const stage = done ? assignments.length : run.position.stage;
  const landed = !done && run.position.phase === "hold";
  const current: BatchAssignment | undefined = assignments[stage];
  const winner = current?.memberId ? people.get(current.memberId) : undefined;

  const hasBudgets = members.some((m) => (m.budgetCents ?? 0) > 0);
  const summary = useMemo(() => summarizeBatch(assignments, members), [assignments, members]);
  const slices = useMemo(
    () => (current ? wheelSlices(current.odds, members.map((m) => m.memberId)) : []),
    [current, members]
  );
  const memberOrder = useMemo(() => members.map((m) => m.memberId), [members]);
  const claimsSaved = saved || claimed;
  // Prices are in the currency of whoever pressed Spin, not of whoever is watching.
  const currency = assignments.find((a) => a.currency)?.currency ?? viewerCurrency;
  const keepsReceipt = Boolean(onSaveReceipt);
  const anyBought = played.some(Boolean);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);

  // The button that had focus is gone once the results are in.
  useEffect(() => {
    dialogRef.current
      ?.querySelector<HTMLElement>(done ? ".spin-receipt" : ".spin-main")
      ?.focus({ preventScroll: true });
  }, [done]);

  function resultText(): string {
    const lines = ["🎰 SteamFT spin: who buys what"];
    for (const p of summary) {
      if (p.games.length === 0) continue;
      const games = p.games
        .map((g) => `${g.name} (${formatMoney(g.priceCents, currency)})`)
        .join(", ");
      lines.push(`• ${p.name}: ${formatMoney(p.totalCents, currency)} → ${games}`);
    }
    const nobody = assignments.filter((a) => !a.memberId);
    if (nobody.length > 0) lines.push(`(nobody buys: ${nobody.map((a) => a.name).join(", ")})`);
    lines.push("https://steamft.com");
    return lines.join("\n");
  }

  return (
    <dialog
      ref={dialogRef}
      className="spin-screen"
      aria-labelledby={titleId}
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        onClose();
      }}
    >
      <div className="spin-layout" data-done={done || undefined}>
        {done ? (
          <SpinReceipt
            summary={summary}
            skipped={assignments.filter((a) => !a.memberId)}
            people={people}
            currency={currency}
            hasBudgets={hasBudgets}
            titleId={titleId}
          />
        ) : (
          current && (
            <section className="spin-stage">
              <div
                className="spin-art"
                style={{
                  backgroundImage: artBackground(
                    current.appid,
                    headerImages.get(current.appid),
                    inActivity
                  ),
                }}
              />
              <SpinWheel
                slices={slices}
                memberOrder={memberOrder}
                people={people}
                winnerId={current.memberId as string}
                gameKey={stage}
                fractionSeed={current.appid}
                phase={run.position.phase}
                elapsedMs={run.position.phaseElapsedMs}
                spinMs={gameTimingAt(stage, played).spinMs}
                inActivity={inActivity}
              />
              <div className="spin-plate">
                <h2
                  id={titleId}
                  data-long={current.name.length > 50 ? "very" : current.name.length > 24 ? "yes" : undefined}
                >
                  {current.name}
                </h2>
                <p>
                  {current.priceCents > 0 ? formatMoney(current.priceCents, currency) : "Free"}, game{" "}
                  {stage + 1} of {assignments.length}
                </p>
              </div>
              <div className={`spin-won ${landed ? "is-in" : ""}`} role="status">
                {landed && winner && (
                  <>
                    <span className="sr-only">{current.name}: </span>
                    <div>
                      <Avatar person={winner} size={96} />
                      <span className="spin-won-name">{winner.name}</span> <em>buys it</em>
                    </div>
                  </>
                )}
              </div>
            </section>
          )
        )}

        <aside className="spin-side">
          <div className="spin-side-top">
            <BuySteps
              step={done ? "receipt" : "spin"}
              blocked={done ? { spin: "Press Spin again for a new spin" } : undefined}
              onStep={(step) => {
                if (step === "receipt") run.skip();
                else if (step !== "spin") onGoToStep(step);
              }}
            />
            <button type="button" className="spin-close" onClick={onClose} aria-label="Close">
              <X aria-hidden="true" />
            </button>
          </div>
          {liveSpin && <p className="spin-live">Live, started by {liveSpin.startedByName}</p>}

          <SpinPeople
            members={members}
            people={people}
            assignments={assignments}
            stage={stage}
            landed={landed}
            currency={currency}
          />

          {done ? (
            <div key="done" className="spin-actions">
              {onSaveReceipt && (
                <button
                  type="button"
                  className="spin-main"
                  disabled={!anyBought || receipt === "saving"}
                  onClick={() => {
                    if (onOpenReceipt) {
                      onOpenReceipt();
                      return;
                    }
                    setReceipt("saving");
                    void onSaveReceipt().then((ok) => setReceipt(ok ? "idle" : "failed"));
                  }}
                >
                  {receipt === "saving" ? (
                    <Loader2 aria-hidden="true" className="animate-spin" />
                  ) : (
                    <ReceiptText aria-hidden="true" />
                  )}{" "}
                  {onOpenReceipt
                    ? "Open the receipt"
                    : receipt === "saving"
                      ? "Saving"
                      : "Save the receipt"}
                </button>
              )}
              <button
                type="button"
                className={keepsReceipt ? undefined : "spin-main"}
                disabled={!anyBought}
                onClick={() =>
                  setSharing(
                    buildSpinShareModel({
                      assignments,
                      summary,
                      people,
                      headerImages,
                      formatPrice: (cents) => formatMoney(cents, currency),
                    })
                  )
                }
              >
                <Share2 aria-hidden="true" /> {keepsReceipt ? "Share" : "Share picture"}
              </button>
              {!keepsReceipt && (
                <button
                  type="button"
                  disabled={claimsSaved || !anyBought}
                  onClick={() => {
                    onSaveClaims();
                    setSaved(true);
                  }}
                >
                  <Check aria-hidden="true" /> {claimsSaved ? "Claims saved" : "Mark as claimed"}
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  void copyText(resultText(), dialogRef.current ?? document.body).then((ok) =>
                    setCopied(ok ? "yes" : "blocked")
                  )
                }
              >
                <Copy aria-hidden="true" />{" "}
                {copied === "yes" ? "Copied" : copied === "blocked" ? "Copy blocked" : "Copy text"}
              </button>
              <button type="button" disabled={!onRespin} onClick={onRespin}>
                <RotateCcw aria-hidden="true" /> Spin again
              </button>
              {!keepsReceipt && <p>Save your family to keep a receipt of who still has to buy what.</p>}
              {(error || receipt === "failed") && (
                <p role="alert">{error ?? "Could not save the receipt. Try again."}</p>
              )}
            </div>
          ) : (
            <div key="spinning" className="spin-actions">
              <button type="button" className="spin-main" onClick={run.skip}>
                Skip to results
              </button>
              <p>{oddsText(members, hasBudgets)}</p>
            </div>
          )}
        </aside>
      </div>
      {sharing && <SpinShareDialog model={sharing} onClose={() => setSharing(null)} />}
    </dialog>
  );
}
