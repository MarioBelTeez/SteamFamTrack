import Link from "next/link";
import type { ReactNode } from "react";
import { Emblem } from "@/components/Emblem";
import { MemberFace } from "@/components/FairShareWall";
import { SignedInMark } from "@/components/universal/SignedInMark";
import {
  boardNumber,
  climbText,
  gapText,
  type BoardEntry,
  type BoardMetric,
} from "@/lib/universal-board";

const UNITS: Record<BoardMetric, string> = { value: "", games: "games", hours: "hours" };
/** White on pictures in every theme, the light ones too. */
const ON_PICTURE = "text-[#fff] [text-shadow:0_2px_0_#000,0_0_14px_#000]";
const FOCUS =
  "focus-visible:outline-4 focus-visible:-outline-offset-8 focus-visible:outline-[#fff]";

const topGameText = (e: BoardEntry) =>
  e.topGame
    ? `${Math.round(e.topGame.hours).toLocaleString("en-US")} hours in ${e.topGame.name}`
    : "";

/**
 * A picture that opens the player's Steam profile, or the family's page. A closed family opens
 * nothing. The link lies over the content, so the family's name can be a link of its own.
 */
function Panel({
  entry,
  className,
  children,
}: {
  entry: BoardEntry;
  className: string;
  children: ReactNode;
}) {
  const over = `absolute inset-0 z-10 ${FOCUS}`;
  return (
    <div className={`group ${className}`}>
      {children}
      {entry.profileUrl?.startsWith("/") ? (
        <Link
          href={entry.profileUrl}
          prefetch={false}
          aria-label={`Open the page of ${entry.name}`}
          className={over}
        />
      ) : (
        entry.profileUrl && (
          <a
            href={entry.profileUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open the Steam profile of ${entry.name}`}
            className={over}
          />
        )
      )}
    </div>
  );
}

/** The family a player is in. Opens its page. */
function FamilyLink({ entry, className }: { entry: BoardEntry; className: string }) {
  return entry.family ? (
    <Link
      href={entry.family.url}
      prefetch={false}
      className={`relative z-20 inline-flex items-center gap-1.5 font-condensed font-bold underline decoration-2 underline-offset-4 hover:decoration-[#fff] focus-visible:outline-2 focus-visible:outline-[#fff] ${
        entry.mine ? "decoration-[#fff]" : "decoration-[var(--bt-red)]"
      } ${className}`}
    >
      <span className="sr-only">Family: </span>
      {entry.family.emblem && (
        <Emblem emblem={entry.family.emblem} small className="h-7 w-auto shrink-0" />
      )}
      <span className="min-w-0 truncate">{entry.family.name}</span>
    </Link>
  ) : null;
}

/** The title a player chose to wear. */
function WornTitle({ entry, className }: { entry: BoardEntry; className: string }) {
  return entry.title ? (
    <span
      className={`inline-block max-w-full shrink-0 -rotate-2 truncate px-2.5 pt-0.5 font-display leading-tight [text-shadow:none] ${
        entry.mine ? "bg-[#fff] text-[#000]" : "bg-[var(--bt-red)] text-[#fff]"
      } ${className}`}
    >
      {entry.title}
    </span>
  ) : null;
}

/** Everyone in a family, side by side. */
function Faces({ entry, className, size }: { entry: BoardEntry; className?: string; size: string }) {
  return entry.faces.length > 0 ? (
    <span className={`flex gap-1 ${className ?? ""}`}>
      <span className="sr-only">With {entry.faces.map((f) => f.name).join(", ")}</span>
      {entry.faces.map((f, i) => (
        <MemberFace key={i} name={f.name} avatarUrl={f.avatarUrl} className={size} />
      ))}
    </span>
  ) : null;
}

function GameArt({ entry, eager, className }: { entry: BoardEntry; eager?: boolean; className: string }) {
  return entry.topGame ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={entry.topGame.image}
      alt=""
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      className={`absolute object-cover transition-transform duration-300 group-hover:scale-[1.04] motion-reduce:transition-none ${className}`}
    />
  ) : null;
}

function Fighter({
  entry,
  metric,
  champion,
  mineLabel,
}: {
  entry: BoardEntry;
  metric: BoardMetric;
  champion: boolean;
  mineLabel: string;
}) {
  const unit = UNITS[metric];
  const game = topGameText(entry);
  return (
    <span
      className={`absolute inset-x-4 flex flex-col gap-2 sm:inset-x-6 lg:inset-x-8 lg:bottom-8 lg:gap-7 ${ON_PICTURE} ${
        champion ? "bottom-[46%] items-start lg:right-[44%]" : "bottom-5 items-end text-right lg:left-[60%]"
      }`}
    >
      <span className={`flex max-w-full items-center gap-3 lg:gap-4 ${champion ? "" : "flex-row-reverse"}`}>
        {entry.avatarUrl && (
          <MemberFace
            name={entry.name}
            avatarUrl={entry.avatarUrl}
            className={champion ? "h-12 w-12 lg:h-16 lg:w-16" : "h-11 w-11 lg:h-14 lg:w-14"}
          />
        )}
        {entry.emblem && (
          <Emblem
            emblem={entry.emblem}
            className={`w-auto shrink-0 ${champion ? "h-24 lg:h-44" : "h-20 lg:h-32"}`}
          />
        )}
        <span className="min-w-0">
          <span className={`flex items-center gap-2.5 ${champion ? "" : "justify-end"}`}>
            <span className="min-w-0 truncate font-condensed text-2xl font-bold leading-tight underline-offset-4 group-hover:underline lg:text-3xl">
              {entry.name}
              {entry.mine && ` (${mineLabel})`}
            </span>
            {entry.signedIn && <SignedInMark className="h-5 w-auto lg:h-6" />}
          </span>
          {entry.title && (
            <span className="my-1 block">
              <WornTitle entry={entry} className="text-2xl lg:text-4xl" />
            </span>
          )}
          <FamilyLink entry={entry} className="max-w-full text-lg leading-snug lg:text-xl" />
          {game && (
            <span className="block font-condensed text-lg font-bold leading-tight lg:text-xl">{game}</span>
          )}
          <Faces
            entry={entry}
            size="h-9 w-9 lg:h-14 lg:w-14"
            className={`mb-2 mt-2 lg:mb-0 lg:mt-3 ${champion ? "" : "justify-end"}`}
          />
        </span>
      </span>
      <span
        className={`flex -rotate-3 items-baseline gap-2 font-display leading-[0.85] tabular-nums ${
          champion
            ? "origin-bottom-left text-[clamp(5rem,15vw,15rem)]"
            : "origin-bottom-right text-[clamp(3.5rem,8vw,8rem)]"
        }`}
      >
        {boardNumber(entry[metric], metric)}
        {unit && <span className="text-[0.35em]">{unit}</span>}
      </span>
    </span>
  );
}

/** First against second, split by a red slash, with what it takes to swap places. */
export function TitleFight({
  top,
  metric,
  mineLabel,
}: {
  top: BoardEntry[];
  metric: BoardMetric;
  mineLabel: string;
}) {
  const [first, second] = top;
  return (
    <section className="-mx-4 sm:-mx-6 lg:-mx-8">
      <div className="relative h-[36rem] overflow-hidden bg-[var(--bt-red)] lg:h-[clamp(34rem,44vw,46rem)]">
        <Panel
          entry={first}
          className={`absolute inset-0 block bg-[#1a1418] ${
            second
              ? "[clip-path:polygon(0_0,100%_0,100%_54%,0_62%)] lg:[clip-path:polygon(0_0,66%_0,54%_100%,0_100%)]"
              : ""
          }`}
        >
          <GameArt
            entry={first}
            eager
            className={second ? "left-0 top-0 h-[62%] w-full lg:h-full lg:w-[66%]" : "inset-0 h-full w-full"}
          />
          <span className="absolute inset-0 bg-[linear-gradient(0deg,#08060af2_38%,#08060a00_78%)] lg:bg-[linear-gradient(0deg,#08060ae6,#08060a00_62%)]" />
          <Fighter entry={first} metric={metric} champion mineLabel={mineLabel} />
        </Panel>
        {second && (
          <Panel
            entry={second}
            className="absolute inset-0 block bg-[#1a1418] [clip-path:polygon(0_63.5%,100%_55.5%,100%_100%,0_100%)] lg:[clip-path:polygon(67%_0,100%_0,100%_100%,55%_100%)]"
          >
            <GameArt
              entry={second}
              eager
              className="bottom-0 right-0 h-[45%] w-full object-[64%_50%] grayscale-[0.7] lg:h-full lg:w-[46%]"
            />
            <span className="absolute inset-0 bg-[linear-gradient(0deg,#08060ae6,#08060a33_44%)] lg:bg-[linear-gradient(0deg,#08060ae6,#08060a40_62%)]" />
            <Fighter entry={second} metric={metric} champion={false} mineLabel={mineLabel} />
          </Panel>
        )}
      </div>
      <div className="bg-bt-red px-4 pb-10 pt-6 text-bt-on-accent [clip-path:polygon(0_0,100%_0,100%_calc(100%_-_20px),0_100%)] sm:px-6 lg:px-8">
        <h1 className="text-balance break-words font-display text-[clamp(2.5rem,5vw,5.5rem)] leading-[0.9]">
          {gapText(first, second, metric)}
        </h1>
      </div>
    </section>
  );
}

/** One place below the top two. `width` is how long the strip is, in percent: more is longer. */
export function Strip({
  entry,
  metric,
  width,
  mineLabel,
}: {
  entry: BoardEntry;
  metric: BoardMetric;
  width: number;
  mineLabel: string;
}) {
  const game = topGameText(entry);
  const note = [entry.mine && mineLabel, climbText(entry.climbed[metric])].filter(Boolean).join(", ");
  return (
    <li className="flex items-center gap-3 lg:gap-5">
      <span className="w-9 shrink-0 text-right font-display text-3xl leading-none tabular-nums text-white lg:w-16 lg:text-5xl">
        {entry.rank[metric]}
      </span>
      <div className="min-w-0 flex-1">
        <div style={{ width: `${width}%` }} className="min-w-[min(100%,40rem)] transition-[width] duration-300 motion-reduce:transition-none">
          <Panel
            entry={entry}
            className={`relative block h-20 overflow-hidden [clip-path:polygon(0_0,100%_0,calc(100%_-_22px)_100%,0_100%)] lg:h-[5.5rem] ${
              entry.mine ? "bg-[var(--bt-red)]" : "bg-[#1a1418]"
            }`}
          >
            {!entry.mine && (
              <>
                <GameArt entry={entry} className="inset-0 h-full w-full" />
                <span className="absolute inset-0 bg-[linear-gradient(90deg,#08060ae6_25%,#08060a4d)]" />
              </>
            )}
            <span className={`absolute inset-0 flex items-center gap-3 pl-3 pr-8 lg:gap-4 lg:pr-11 ${ON_PICTURE}`}>
              {entry.avatarUrl && (
                <MemberFace name={entry.name} avatarUrl={entry.avatarUrl} className="h-12 w-12" />
              )}
              {entry.emblem && (
                <Emblem emblem={entry.emblem} className="h-[4.5rem] w-auto shrink-0 lg:h-20" />
              )}
              <span className="min-w-0 flex-1">
                <span className="flex flex-col lg:flex-row lg:items-baseline lg:gap-4">
                  <span className="flex min-w-0 items-center gap-2 lg:self-center">
                    <span className="min-w-0 truncate font-condensed text-xl font-bold leading-tight underline-offset-4 group-hover:underline lg:text-2xl">
                      {entry.name}
                      {note && ` (${note})`}
                    </span>
                    {entry.signedIn && (
                      <SignedInMark onRed={entry.mine} className="h-4 w-auto lg:h-5" />
                    )}
                  </span>
                  <WornTitle entry={entry} className="text-xl max-lg:hidden" />
                  <FamilyLink
                    entry={entry}
                    className="min-w-0 max-w-full self-start text-base leading-snug lg:self-auto lg:text-lg"
                  />
                </span>
                {/* On a phone there is room for the title or the game. */}
                <WornTitle entry={entry} className="w-fit text-base lg:hidden" />
                {game && (
                  <span
                    className={`block truncate font-condensed text-base font-bold leading-tight lg:text-lg ${
                      entry.title || (entry.faces.length > 0 && !entry.emblem) ? "max-lg:hidden" : ""
                    }`}
                  >
                    <span className="lg:hidden">{entry.topGame?.name}</span>
                    <span className="max-lg:hidden">{game}</span>
                  </span>
                )}
                {/* On a phone there is room for the emblem or the faces. */}
                {!entry.emblem && <Faces entry={entry} size="h-7 w-7" className="mt-1 lg:hidden" />}
              </span>
              <Faces
                entry={entry}
                size={entry.emblem ? "h-9 w-9" : "h-12 w-12"}
                className="shrink-0 max-lg:hidden"
              />
              <span className="shrink-0 font-display text-3xl leading-none tabular-nums lg:text-5xl">
                {boardNumber(entry[metric], metric)}
              </span>
            </span>
          </Panel>
        </div>
      </div>
    </li>
  );
}
