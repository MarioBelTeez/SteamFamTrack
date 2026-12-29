"use client";

import { type FormEvent, useId, useMemo, useState } from "react";
import { Check } from "lucide-react";
import { formatMoney } from "@/components/BatchSpin";
import { confirmAction } from "@/components/ConfirmDialog";
import { MemberFace } from "@/components/FairShareWall";
import type { MemberLibrary } from "@/lib/types";
import {
  boughtByAnother,
  groupPurchases,
  parsePriceInput,
  type Purchase,
  type PurchaseGroup,
  type PurchasePatch,
} from "@/lib/purchases";

const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red";
const quietButton = `inline-flex min-h-11 cursor-pointer items-center font-condensed text-lg font-bold text-white underline decoration-bt-red decoration-2 underline-offset-4 transition-colors hover:text-bt-red disabled:cursor-not-allowed disabled:opacity-50 ${focus}`;
const field =
  "min-h-11 w-full border border-bt-border bg-bt-bg px-3 font-sans text-base text-white outline-none focus:border-bt-red";

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

const money = (totals: PurchaseGroup["totals"]) =>
  totals.map((t) => formatMoney(t.cents, t.currency)).join(" + ");

const games = (n: number) => `${n} ${n === 1 ? "game" : "games"}`;

interface Person {
  steamId64: string;
  name: string;
}

function Correction({
  purchase,
  people,
  busy,
  onSave,
  onRemove,
  onClose,
}: {
  purchase: Purchase;
  people: Person[];
  busy: boolean;
  onSave: (patch: PurchasePatch) => Promise<boolean>;
  onRemove: () => Promise<boolean>;
  onClose: () => void;
}) {
  const id = useId();
  const [status, setStatus] = useState(purchase.status);
  const [buyer, setBuyer] = useState(purchase.buyerSteamId64 ?? "");
  const [price, setPrice] = useState((purchase.priceCents / 100).toFixed(2));
  const cents = parsePriceInput(price);
  const buyerLeft = !people.some((p) => p.steamId64 === purchase.buyerSteamId64);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (cents === null) return;
    const patch: PurchasePatch = {};
    if (status !== purchase.status) patch.status = status;
    if (cents !== purchase.priceCents) patch.priceCents = cents;
    if (buyer && buyer !== purchase.buyerSteamId64) patch.buyerSteamId64 = buyer;
    if (Object.keys(patch).length === 0 || (await onSave(patch))) onClose();
  }

  async function remove() {
    const ok = await confirmAction({
      title: `Remove ${purchase.name}?`,
      body: `It leaves the receipt, and ${purchase.buyerName} no longer has to buy it.`,
      confirmLabel: "Remove",
    });
    if (ok && (await onRemove())) onClose();
  }

  return (
    <form
      onSubmit={(e) => void save(e)}
      className="mt-3 grid gap-4 border-l-4 border-bt-red bg-bt-surface p-5 sm:grid-cols-3 max-lg:p-4"
    >
      <label htmlFor={`${id}-status`} className="font-sans text-base text-bt-muted">
        Bought?
        <select
          id={`${id}-status`}
          value={status}
          onChange={(e) => setStatus(e.target.value as Purchase["status"])}
          className={`mt-1 cursor-pointer ${field}`}
        >
          <option value="owed">Not bought yet</option>
          <option value="bought">Bought</option>
        </select>
      </label>
      <label htmlFor={`${id}-buyer`} className="font-sans text-base text-bt-muted">
        Who buys it
        <select
          id={`${id}-buyer`}
          value={buyer}
          onChange={(e) => setBuyer(e.target.value)}
          className={`mt-1 cursor-pointer ${field}`}
        >
          {buyerLeft && (
            <option value={purchase.buyerSteamId64 ?? ""}>{purchase.buyerName}</option>
          )}
          {people.map((p) => (
            <option key={p.steamId64} value={p.steamId64}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label htmlFor={`${id}-price`} className="font-sans text-base text-bt-muted">
        Price in {purchase.currency}
        <input
          id={`${id}-price`}
          inputMode="decimal"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          aria-invalid={cents === null}
          className={`mt-1 tabular-nums ${field}`}
        />
      </label>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 sm:col-span-3">
        <button
          type="submit"
          disabled={busy || cents === null}
          className="inline-flex min-h-11 cursor-pointer items-center bg-bt-red px-7 font-condensed text-lg font-bold text-bt-on-accent transition-colors [clip-path:polygon(10px_0,100%_0,calc(100%_-_10px)_100%,0_100%)] hover:bg-bt-red-hover disabled:cursor-not-allowed disabled:opacity-50 focus-visible:underline"
        >
          Save
        </button>
        <button type="button" onClick={onClose} className={quietButton}>
          Cancel
        </button>
        <button type="button" disabled={busy} onClick={() => void remove()} className={quietButton}>
          Remove from the receipt
        </button>
        {cents === null && (
          <p role="alert" className="font-sans text-base text-white">
            Type a price like 12.49.
          </p>
        )}
      </div>
    </form>
  );
}

function statusText(p: Purchase, another: string | null): string {
  if (p.status === "bought") return p.boughtAt ? `Bought ${day(p.boughtAt)}` : "Bought";
  if (another) return `${another} bought it instead`;
  // The owner has the last word, so a private library no longer matters.
  if ((p.check === "private" || !p.buyerSteamId64) && !p.statusLocked) {
    return "Can't check, their library is private";
  }
  return "Not bought yet";
}

/** Everyone's picture leans up to the right, each by its own amount. */
const LEANS = ["-rotate-3", "-rotate-1", "-rotate-2"];

/** Who still has to buy what, over every saved spin. */
export function ReceiptBoard({
  purchases,
  libraries,
  isOwner,
  busy,
  error,
  onCorrect,
  onRemove,
}: {
  purchases: Purchase[];
  libraries: MemberLibrary[];
  isOwner: boolean;
  busy: boolean;
  error: string | null;
  onCorrect: (id: string, patch: PurchasePatch) => Promise<boolean>;
  onRemove: (id: string) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const groups = useMemo(() => groupPurchases(purchases), [purchases]);
  const family = useMemo(
    () =>
      libraries.map((l) => ({
        steamId64: l.steamId64,
        name: l.personaName || l.member.name,
        avatarUrl: l.avatarUrl,
        appids: new Set(l.games.map((g) => g.appid)),
      })),
    [libraries]
  );

  const owing = groups.filter((g) => g.owed.length > 0);
  const settled = groups.filter((g) => g.owed.length === 0);
  const owedGames = owing.reduce((n, g) => n + g.owed.length, 0);
  const nameOf = (g: PurchaseGroup) =>
    family.find((m) => m.steamId64 === g.steamId64)?.name ?? g.name;

  const row = (p: Purchase) => {
    const another = boughtByAnother(p, family);
    const bought = p.status === "bought";
    return (
      <li key={p.id} className="py-4">
        <div className="flex items-center gap-5 max-lg:gap-3">
          {p.headerImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={p.headerImage}
              alt=""
              loading="lazy"
              className={`h-16 w-34 shrink-0 object-cover max-sm:hidden ${bought ? "opacity-50" : ""}`}
            />
          ) : null}
          <div className="min-w-0 flex-1">
            <p
              className={`break-words font-condensed text-2xl font-bold leading-tight max-lg:text-xl ${
                bought ? "text-bt-muted" : "text-white"
              }`}
            >
              {p.name}
            </p>
            <p className="flex flex-wrap items-center gap-x-2 font-sans text-base text-bt-muted">
              {bought && <Check aria-hidden="true" className="h-5 w-5 text-bt-red" />}
              <span className={!bought && !another ? "text-white" : undefined}>
                {statusText(p, another)}
              </span>
              {p.editedByOwner && <span>(changed by the owner)</span>}
            </p>
          </div>
          <p
            className={`shrink-0 font-condensed text-2xl font-bold tabular-nums max-lg:text-xl ${
              bought ? "text-bt-muted" : "text-white"
            }`}
          >
            {formatMoney(p.priceCents, p.currency)}
          </p>
          {isOwner && (
            <button
              type="button"
              aria-expanded={editing === p.id}
              aria-label={`Correct ${p.name} for ${p.buyerName}`}
              onClick={() => setEditing(editing === p.id ? null : p.id)}
              className={`shrink-0 ${quietButton}`}
            >
              Correct
            </button>
          )}
        </div>
        {isOwner && editing === p.id && (
          <Correction
            purchase={p}
            people={family}
            busy={busy}
            onSave={(patch) => onCorrect(p.id, patch)}
            onRemove={() => onRemove(p.id)}
            onClose={() => setEditing(null)}
          />
        )}
      </li>
    );
  };

  const boughtList = (g: PurchaseGroup) =>
    g.bought.length > 0 && (
      <details className="group">
        <summary className={`list-none [&::-webkit-details-marker]:hidden ${quietButton}`}>
          <span className="group-open:hidden">Show {games(g.bought.length)} already bought</span>
          <span className="hidden group-open:inline">Hide what&apos;s already bought</span>
        </summary>
        <ul className="divide-y divide-bt-border">{g.bought.map(row)}</ul>
      </details>
    );

  return (
    <section aria-labelledby="receipt-title">
      <h3
        id="receipt-title"
        className="origin-left -rotate-2 text-balance font-display text-[clamp(3rem,6.2vw,7.5rem)] leading-[0.88] text-white"
      >
        {owedGames > 0 ? `${games(owedGames)} left to buy` : "Everything is bought"}
      </h3>
      <p className="mt-8 max-w-[62ch] font-sans text-lg leading-relaxed text-bt-muted max-lg:mt-6">
        {owedGames > 0
          ? "A game ticks itself off once it's in the buyer's Steam library. Until then it counts as paid in the next spin, so nobody gets picked twice for the same money."
          : "Nobody owes the family a game. The next spin adds to this list."}
        {isOwner ? " As the owner you can correct anything here." : ""}
      </p>
      {error && (
        <p role="alert" className="mt-4 border-l-4 border-bt-red bg-bt-surface px-5 py-3 font-sans text-base text-white">
          {error}
        </p>
      )}

      <div className="mt-10 space-y-14 max-lg:mt-8 max-lg:space-y-10">
        {owing.map((g, i) => (
          <article
            key={g.key}
            aria-label={`${nameOf(g)} still has to buy ${games(g.owed.length)}`}
            className="grid gap-x-12 gap-y-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]"
          >
            <div className="flex items-start gap-6 max-lg:gap-5">
              <MemberFace
                name={nameOf(g)}
                avatarUrl={family.find((m) => m.steamId64 === g.steamId64)?.avatarUrl ?? ""}
                className={`h-32 w-32 border-4 border-bt-red text-5xl max-lg:h-20 max-lg:w-20 max-lg:text-3xl ${LEANS[i % LEANS.length]}`}
              />
              <div className="min-w-0 lg:pt-3">
                <h4 className="break-words font-condensed text-2xl font-bold leading-tight text-white">
                  {nameOf(g)}
                </h4>
                <p className="font-display text-6xl leading-none tabular-nums text-bt-red max-lg:text-5xl">
                  {money(g.totals)}
                </p>
              </div>
            </div>
            <div className="min-w-0">
              <ul className="divide-y divide-bt-border border-t-2 border-bt-red">{g.owed.map(row)}</ul>
              {boughtList(g)}
            </div>
          </article>
        ))}
      </div>

      {settled.length > 0 && (
        <div className="mt-14 max-lg:mt-10">
          <h4 className="mb-4 font-display text-4xl leading-none text-white">Nothing left to buy</h4>
          {settled.map((g) => (
            <div key={g.key} className="border-t border-bt-border py-3">
              <p className="font-condensed text-2xl font-bold text-white">{nameOf(g)}</p>
              {boughtList(g)}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
