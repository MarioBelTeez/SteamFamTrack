"use client";

import { useState } from "react";
import { Check, Gamepad2, Plus, Star } from "lucide-react";
import type { EnrichedStoreGame } from "@/lib/steam-check";

const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red";

export function StoreHeaderImage({
  src,
  alt,
  appid,
}: {
  src: string;
  alt: string;
  appid: number;
}) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <span className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-bt-elevated px-3 text-center">
        <Gamepad2 className="h-7 w-7 text-bt-dim" aria-hidden="true" />
        <span className="font-sans text-base text-bt-muted max-lg:hidden">
          No picture for app {appid}
        </span>
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
      className="h-full w-full object-cover"
    />
  );
}

/** Price now, with the old price struck through when it is on sale. */
export function StorePrice({
  isFree,
  finalFormatted,
  initialFormatted,
  discountPercent,
}: Pick<
  EnrichedStoreGame,
  "isFree" | "finalFormatted" | "initialFormatted" | "discountPercent"
>) {
  if (isFree) return <>Free</>;
  if (!finalFormatted) return <span className="text-bt-muted">No price here</span>;
  return (
    <>
      {finalFormatted}
      {discountPercent > 0 && initialFormatted && (
        <s className="ml-2 font-normal text-bt-muted">{initialFormatted}</s>
      )}
    </>
  );
}

export interface BudgetBlock {
  /** "Over budget" */
  label: string;
  /** "€4.00 left" / "Set it in Budgets" */
  detail: string;
}

export function CartToggle({
  name,
  inCart,
  othersCount,
  block,
  onToggle,
  main = false,
  className = "",
}: {
  name: string;
  inCart: boolean;
  othersCount: number;
  /** Red from the start, for the one main button of a section. */
  main?: boolean;
  block?: BudgetBlock | null;
  onToggle: () => void;
  className?: string;
}) {
  const blocked = Boolean(block) && !inCart;
  const Icon = inCart ? Check : Plus;
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={blocked}
      aria-pressed={inCart}
      aria-label={
        inCart
          ? `Remove ${name} from cart`
          : blocked && block
            ? `Can't add ${name}: ${block.label} (${block.detail})`
            : othersCount > 0
              ? `Add another copy of ${name} to cart`
              : `Add ${name} to cart`
      }
      className={`inline-flex min-h-11 min-w-0 cursor-pointer items-center justify-center gap-2 px-5 font-condensed text-lg font-bold leading-tight transition-colors [clip-path:polygon(10px_0,100%_0,calc(100%_-_10px)_100%,0_100%)] focus-visible:underline focus-visible:decoration-2 focus-visible:underline-offset-4 disabled:cursor-not-allowed ${
        inCart || (main && !blocked)
          ? "bg-bt-red text-bt-on-accent hover:bg-bt-red-hover"
          : blocked
            ? "bg-bt-surface text-bt-muted"
            : "bg-bt-elevated text-white hover:bg-bt-red hover:text-bt-on-accent"
      } ${className}`}
    >
      {!blocked && <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />}
      <span className="truncate">
        {inCart
          ? "In your cart"
          : blocked && block
            ? block.label
            : othersCount > 0
              ? "Add my copy"
              : "Add to cart"}
      </span>
    </button>
  );
}

interface DealCardProps {
  game: EnrichedStoreGame;
  isStarred: boolean;
  isClaimed: boolean;
  owners: string[];
  isSelected: boolean;
  wishedBy?: Array<{ memberId: string; name: string; steamId64: string }>;
  /** The person picking already has their own copy in the cart. */
  inCart: boolean;
  /** Other members with a copy in the cart. */
  cartOthers?: string[];
  /** Set when this game no longer fits the picker's budget: greyed out, add disabled. */
  budgetBlock?: BudgetBlock | null;
  onInspect: (appid: number) => void;
  onToggleStar: (game: EnrichedStoreGame) => void;
  onToggleCart: (game: EnrichedStoreGame) => void;
}

const list = (names: string[]) =>
  names.length < 3
    ? names.join(" and ")
    : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

/** One game to buy: picture on top on a computer, picture on the left on a phone. */
export function DealCard({
  game,
  isStarred,
  isClaimed,
  owners,
  isSelected,
  wishedBy = [],
  inCart,
  cartOthers = [],
  budgetBlock,
  onInspect,
  onToggleStar,
  onToggleCart,
}: DealCardProps) {
  const blocked = Boolean(budgetBlock) && !inCart;
  const notes = [
    blocked && budgetBlock ? `${budgetBlock.detail}.` : null,
    owners.length > 0 ? `${list(owners)} ${owners.length === 1 ? "owns" : "own"} it.` : null,
    wishedBy.length > 0
      ? `${list(wishedBy.map((w) => w.name))} ${wishedBy.length === 1 ? "wants" : "want"} it.`
      : null,
    cartOthers.length > 0 ? `${list(cartOthers)} added it.` : null,
    isClaimed ? "Someone said they'll buy it." : null,
    game.isFree ? null : game.familySharingSupported ? "Can be shared." : "Can't be shared.",
  ].filter(Boolean);

  return (
    <article className="flex min-w-0 flex-col gap-3 max-lg:gap-2.5">
      <button
        type="button"
        onClick={() => onInspect(game.appid)}
        title={`See details for ${game.name}`}
        className={`group grid flex-1 cursor-pointer grid-cols-[132px_minmax(0,1fr)] gap-x-4 text-left lg:block ${focus}`}
      >
        <span
          className={`relative block aspect-[460/215] w-full self-start bg-bt-surface transition-[translate,box-shadow] duration-200 group-hover:-translate-x-1 group-hover:-translate-y-1 group-hover:shadow-[8px_8px_0_var(--bt-red)] ${
            isSelected ? "outline-4 outline-bt-red" : ""
          } ${blocked ? "opacity-45 grayscale" : ""}`}
        >
          <StoreHeaderImage
            key={game.headerImage}
            src={game.headerImage}
            alt=""
            appid={game.appid}
          />
          {game.discountPercent > 0 && (
            <span className="absolute -bottom-2 left-3 -rotate-3 bg-bt-red px-2.5 pb-0.5 pt-1 font-display text-4xl leading-none text-bt-on-accent max-lg:-bottom-1 max-lg:left-1 max-lg:px-1.5 max-lg:text-2xl">
              -{game.discountPercent}%
            </span>
          )}
        </span>
        <span className="block min-w-0 lg:mt-5">
          <span className="flex justify-between gap-x-4 font-condensed text-xl font-bold leading-tight text-white max-lg:flex-col">
            <span className="line-clamp-2 min-w-0">{game.name}</span>
            <span className="shrink-0 tabular-nums">
              <StorePrice {...game} />
            </span>
          </span>
          <span className="mt-1 block font-sans text-base leading-snug text-bt-muted">
            {notes.join(" ")}
          </span>
        </span>
      </button>
      <div className="flex items-center gap-2">
        <CartToggle
          name={game.name}
          inCart={inCart}
          othersCount={cartOthers.length}
          block={budgetBlock}
          onToggle={() => onToggleCart(game)}
          className="flex-1"
        />
        <button
          type="button"
          onClick={() => onToggleStar(game)}
          aria-pressed={isStarred}
          aria-label={isStarred ? `Unstar ${game.name}` : `Star ${game.name}`}
          title={isStarred ? "Remove from starred" : "Star this game for later"}
          className={`inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center transition-colors hover:text-white ${focus} ${
            isStarred ? "text-white" : "text-bt-muted"
          }`}
        >
          <Star className={`h-6 w-6 ${isStarred ? "fill-bt-red text-bt-red" : ""}`} />
        </button>
      </div>
    </article>
  );
}
