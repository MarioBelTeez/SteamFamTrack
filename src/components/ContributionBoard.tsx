"use client";

import { type MouseEvent, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Skull } from "lucide-react";
import { FairShareWall, MemberFace } from "@/components/FairShareWall";
import type { FamilyAnalysis, MemberContribution, MemberLibrary } from "@/lib/types";
import { STEAM_REGIONS } from "@/lib/types";
import { plainStat, TROPHY_REASON, useFamilyTrophies } from "@/lib/use-family-trophies";

interface ContributionBoardProps {
  analysis: FamilyAnalysis;
  activeLibraries: MemberLibrary[];
  waitlistLibraries: MemberLibrary[];
  includeExcluded: boolean;
  /** The Buy together page of this family. */
  buyHref: string;
  onBuyClick: (e: MouseEvent<HTMLAnchorElement>) => void;
}

type SortKey =
  | "totalGames"
  | "exclusiveGames"
  | "sharedGames"
  | "totalRawValue"
  | "exclusiveValue"
  | "sharePercent";

type SortDirection = "desc" | "asc";

const SORT_LABELS: Record<SortKey, string> = {
  totalRawValue: "Value",
  sharePercent: "Share",
  totalGames: "Games",
  exclusiveGames: "Only theirs",
  exclusiveValue: "Worth of only theirs",
  sharedGames: "Also owned by others",
};

const SORT_KEYS = Object.keys(SORT_LABELS) as SortKey[];

const count = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString()} ${n === 1 ? one : many}`;

function seatText({ cooldown }: MemberContribution): string {
  if (cooldown.isSlotUnlocked) return "Seat free to change";
  const days = cooldown.daysUntilUnlock;
  return `Seat locked until ${cooldown.slotUnlockDate ?? "an unknown date"}${
    days === null ? "" : `, ${count(days, "day")} left`
  }`;
}

export function ContributionBoard({
  analysis,
  activeLibraries,
  waitlistLibraries,
  includeExcluded,
  buyHref,
  onBuyClick,
}: ContributionBoardProps) {
  const [sortKey, setSortKey] = useState<SortKey>("totalRawValue");
  const [sortDir, setSortDir] = useState<SortDirection>("desc");
  const [pickedId, setPickedId] = useState<string | null>(null);

  const { members, fairness, currencySymbol: sym, region } = analysis;

  const formatMoney = (value: number) =>
    region === "jp"
      ? `${sym}${Math.round(value).toLocaleString()}`
      : `${sym}${value.toLocaleString(undefined, {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}`;

  // Cents only matter on small amounts.
  const shortMoney = (value: number) =>
    value >= 100 || Number.isInteger(value)
      ? `${sym}${Math.round(value).toLocaleString()}`
      : formatMoney(value);

  const gapText = (delta: number) =>
    Math.abs(delta) < 0.005
      ? "Even"
      : `${shortMoney(Math.abs(delta))} ${delta < 0 ? "short" : "over"}`;

  const statusById = useMemo(
    () => new Map(fairness.members.map((m) => [m.memberId, m])),
    [fairness.members]
  );

  const upNext = members.find((m) => m.memberId === fairness.upNextMemberId) ?? null;
  const upNextDelta = upNext
    ? Math.abs(statusById.get(upNext.memberId)?.deltaFromAverageValue ?? 0)
    : 0;

  // A picked member can leave the roster, so fall back to whoever is up next.
  const selected = members.find((m) => m.memberId === pickedId) ?? upNext ?? members[0] ?? null;
  const { achievements } = useFamilyTrophies(
    analysis,
    activeLibraries,
    waitlistLibraries,
    region,
    includeExcluded
  );
  const trophies = achievements.filter((a) => selected && a.winner?.memberId === selected.memberId);

  const sortedMembers = useMemo(
    () =>
      [...members].sort((a, b) => {
        const diff = a[sortKey] - b[sortKey];
        if (diff !== 0) return sortDir === "desc" ? -diff : diff;
        return a.name.localeCompare(b.name);
      }),
    [members, sortKey, sortDir]
  );

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === "desc" ? "asc" : "desc"));
    } else {
      setSortKey(key);
      setSortDir("desc");
    }
  };

  const doubles = Math.max(analysis.sumCopiesCount - analysis.uniqueGamesCount, 0);
  const doublesValue = Math.max(analysis.sumCopiesValue - analysis.uniqueCatalogValue, 0);
  const SortArrow = sortDir === "desc" ? ArrowDown : ArrowUp;

  const cell = (m: MemberContribution, key: SortKey) =>
    key === "totalRawValue" || key === "exclusiveValue"
      ? formatMoney(m[key])
      : key === "sharePercent"
        ? `${m.sharePercent.toFixed(1)}%`
        : m[key].toLocaleString();

  return (
    <div className="space-y-14 max-lg:space-y-10">
      {selected && (
        <section aria-labelledby="wall-title">
          <h3
            id="wall-title"
            className="mb-10 mt-4 lg:mt-12 origin-left -rotate-2 text-balance font-display text-[clamp(3.25rem,6.6vw,8rem)] leading-[0.88] text-white max-lg:mb-7"
          >
            Who carries the family
          </h3>
          <FairShareWall
            members={members}
            fairness={statusById}
            average={fairness.averageRawValue}
            selectedId={selected.memberId}
            onSelect={setPickedId}
            shortMoney={shortMoney}
            gapText={gapText}
          />

          {/* The trophies of whoever is picked on the wall */}
          <div
            aria-live="polite"
            className="mt-10 grid gap-x-12 gap-y-6 border-t-2 border-bt-border pt-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,2.4fr)] max-lg:mt-8 max-lg:pt-6"
          >
            <div className="min-w-0">
              <p className="break-words font-display text-5xl leading-none text-white max-lg:text-4xl">
                {selected.name}
              </p>
              <a
                href={selected.profileUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 inline-flex min-h-11 items-center font-condensed text-lg font-bold text-white underline decoration-bt-red decoration-2 underline-offset-4 hover:text-bt-red focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red"
              >
                Open Steam profile
              </a>
            </div>
            {trophies.length > 0 ? (
              <ul className="grid gap-x-10 gap-y-7 sm:grid-cols-2 xl:grid-cols-3">
                {trophies.map((trophy) => (
                  <li key={trophy.id} className="min-w-0">
                    <p className="font-display text-4xl leading-none text-bt-red max-lg:text-3xl">
                      {trophy.title}
                    </p>
                    <p className="mt-1.5 font-sans text-base text-bt-muted">
                      {TROPHY_REASON[trophy.id] ?? trophy.subtitle}
                    </p>
                    {/* The amount short is already in the scope. */}
                    {trophy.winner && trophy.id !== "target-locked" && (
                      <p className="break-words font-condensed text-xl font-bold tabular-nums text-white">
                        {plainStat(trophy.winner.statText)}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="self-center font-sans text-lg text-bt-muted">No trophies yet.</p>
            )}
          </div>
        </section>
      )}

      {/* The answer: who buys next. The red is its own layer so its text rules stay out of the button. */}
      <section aria-labelledby="up-next-title" className="relative isolate">
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-bt-red [clip-path:polygon(0_0,100%_0,100%_calc(100%_-_44px),0_100%)] max-lg:[clip-path:polygon(0_0,100%_0,100%_calc(100%_-_20px),0_100%)]"
        />
        <div className="flex items-center justify-between gap-10 px-10 pb-20 pt-12 max-lg:px-5 max-lg:pb-12 max-lg:pt-8">
          <div className="min-w-0">
            <h3
              id="up-next-title"
              className="origin-left -rotate-2 text-balance break-words font-display text-[clamp(3.25rem,6.6vw,8rem)] leading-[0.88] text-bt-on-accent"
            >
              {upNext
                ? `${upNext.name} buys next`
                : members.length > 1
                  ? "Everyone is even"
                  : members.length === 1
                    ? "One library so far"
                    : "Nobody here yet"}
            </h3>
            <p className="mt-6 max-w-[46ch] font-sans text-xl leading-snug text-bt-on-accent max-lg:mt-4 max-lg:text-lg">
              {upNext
                ? `${shortMoney(upNextDelta)} short of an equal share. ${upNext.name} brings ${upNext.sharePercent.toFixed(1)}% of what the family paid for; equal is ${fairness.expectedSharePercent.toFixed(1)}%.`
                : members.length > 1
                  ? "Nobody is behind, so anyone can take the next game."
                  : "Add the rest of the family to see who buys next."}
            </p>
            <a
              href={buyHref}
              onClick={onBuyClick}
              className="mt-7 inline-flex min-h-13 items-center bg-bt-bg px-8 py-3 font-condensed text-xl font-bold text-white transition-[translate,box-shadow] duration-200 [clip-path:polygon(12px_0,100%_0,calc(100%_-_12px)_100%,0_100%)] hover:-translate-y-0.5 focus-visible:underline focus-visible:decoration-2 focus-visible:underline-offset-4 max-lg:mt-5"
            >
              Buy a game together
            </a>
          </div>
          {upNext && (
            <div className="mr-4 shrink-0 -rotate-3 bg-bt-bg p-2 shadow-[14px_14px_0_rgb(0_0_0_/_0.35)] max-md:hidden">
              <MemberFace
                name={upNext.name}
                avatarUrl={upNext.avatarUrl}
                className="h-52 w-52 text-7xl xl:h-64 xl:w-64"
              />
            </div>
          )}
        </div>
      </section>

      <section aria-labelledby="together-title" className="border-y-2 border-bt-red py-10 max-lg:py-7">
        <h3
          id="together-title"
          className="text-balance font-display text-[clamp(2.5rem,5.2vw,6rem)] leading-[0.92] text-white"
        >
          {count(analysis.uniqueGamesCount, "game")} worth {shortMoney(analysis.uniqueCatalogValue)} between you
        </h3>
        <p className="mt-4 max-w-[62ch] font-sans text-lg leading-relaxed text-bt-muted">
          {doubles > 0
            ? `You bought ${count(analysis.sumCopiesCount, "copy", "copies")} for ${formatMoney(analysis.sumCopiesValue)}, so ${count(doubles, "copy is a double", "copies are doubles")} worth ${formatMoney(doublesValue)}.`
            : `You bought ${count(analysis.sumCopiesCount, "copy", "copies")} for ${formatMoney(analysis.sumCopiesValue)} and nobody bought a double.`}{" "}
          {analysis.excludedGamesCount > 0
            ? `${count(analysis.excludedGamesCount, "game")} can't be shared because the publisher opted out.`
            : "Every game can be shared."}
        </p>
      </section>

      <section aria-labelledby="numbers-title">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
          <h3 id="numbers-title" className="font-display text-4xl leading-none text-white">
            Compare everyone
          </h3>
          <p className="font-sans text-base text-bt-muted">
            Full store prices without discounts, {STEAM_REGIONS[region].label}
          </p>
        </div>

        <div className="flex items-center gap-3 pb-3 lg:hidden">
          <label htmlFor="contrib-sort" className="shrink-0 font-sans text-base text-bt-muted">
            Sort by
          </label>
          <select
            id="contrib-sort"
            value={sortKey}
            onChange={(e) => {
              setSortKey(e.target.value as SortKey);
              setSortDir("desc");
            }}
            className="min-h-11 min-w-0 flex-1 cursor-pointer border border-bt-border bg-bt-surface px-2.5 font-sans text-base text-white outline-none focus:border-bt-red"
          >
            {SORT_KEYS.map((key) => (
              <option key={key} value={key}>
                {SORT_LABELS[key]}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setSortDir((prev) => (prev === "desc" ? "asc" : "desc"))}
            aria-label={
              sortDir === "desc"
                ? "Sorted high to low. Switch to low to high"
                : "Sorted low to high. Switch to high to low"
            }
            className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center border border-bt-border bg-bt-surface text-bt-red"
          >
            <SortArrow className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <ol className="divide-y divide-bt-border border-t border-bt-border font-sans lg:hidden">
          {sortedMembers.map((m) => (
            <li key={m.memberId} className="py-4">
              <div className="flex items-center gap-3">
                <MemberFace name={m.name} avatarUrl={m.avatarUrl} className="h-11 w-11 text-lg" />
                <p className="min-w-0 flex-1 truncate font-condensed text-xl font-bold text-white">
                  {m.name}
                </p>
                <p className="shrink-0 font-condensed text-xl font-bold tabular-nums text-white">
                  {cell(m, sortKey)}
                </p>
              </div>
              <p className="mt-2 text-base leading-relaxed text-bt-muted">
                {count(m.totalGames, "game")}, {formatMoney(m.totalRawValue)},{" "}
                {m.sharePercent.toFixed(1)}% of the family. {m.exclusiveGames.toLocaleString()} only
                theirs ({formatMoney(m.exclusiveValue)}), {m.sharedGames.toLocaleString()} also owned
                by others. {seatText(m)}.
              </p>
            </li>
          ))}
        </ol>

        <div className="overflow-x-auto max-lg:hidden">
          <table className="w-full border-collapse text-left font-sans text-base">
            <thead className="border-b-2 border-bt-border align-bottom">
              <tr>
                <th scope="col" className="py-3 pr-4 font-condensed text-lg font-bold text-bt-muted">
                  Member
                </th>
                {SORT_KEYS.map((key) => {
                  const active = sortKey === key;
                  const Icon = active ? SortArrow : ArrowUpDown;
                  return (
                    <th
                      key={key}
                      scope="col"
                      aria-sort={active ? (sortDir === "asc" ? "ascending" : "descending") : "none"}
                      className="px-3 py-1.5 text-right"
                    >
                      <button
                        type="button"
                        onClick={() => handleSort(key)}
                        className={`inline-flex min-h-11 cursor-pointer items-center justify-end gap-1.5 text-right font-condensed text-lg font-bold leading-tight transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-bt-red ${
                          active ? "text-white" : "text-bt-muted"
                        }`}
                      >
                        {SORT_LABELS[key]}
                        <Icon
                          className={`h-4 w-4 shrink-0 ${active ? "text-bt-red" : ""}`}
                          aria-hidden="true"
                        />
                      </button>
                    </th>
                  );
                })}
                <th scope="col" className="py-3 pl-6 font-condensed text-lg font-bold text-bt-muted">
                  Seat
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-bt-border">
              {sortedMembers.map((m) => (
                <tr key={m.memberId} className="transition-colors hover:bg-bt-surface">
                  <th scope="row" className="py-3.5 pr-4 font-normal">
                    <span className="flex items-center gap-3">
                      <MemberFace name={m.name} avatarUrl={m.avatarUrl} className="h-10 w-10 text-base" />
                      <span className="max-w-[16ch] truncate font-condensed text-xl font-bold text-white 2xl:max-w-none">
                        {m.name}
                      </span>
                      {m.sharePercent < 15 &&
                        (statusById.get(m.memberId)?.deltaFromAverageValue ?? 0) < -0.005 && (
                          <Skull
                            role="img"
                            aria-label="Under 15% of the family"
                            className="h-5 w-5 shrink-0 text-bt-red"
                          />
                        )}
                    </span>
                  </th>
                  {SORT_KEYS.map((key) => (
                    <td
                      key={key}
                      className={`whitespace-nowrap px-3 py-3.5 text-right tabular-nums ${
                        sortKey === key ? "font-semibold text-white" : "text-bt-muted"
                      }`}
                    >
                      {cell(m, key)}
                    </td>
                  ))}
                  <td
                    title={m.cooldown.joinDate ? `Joined ${m.cooldown.joinDate}` : undefined}
                    className="py-3.5 pl-6 text-bt-muted"
                  >
                    {m.cooldown.isSlotUnlocked
                      ? "Free to change"
                      : `Locked until ${m.cooldown.slotUnlockDate ?? "unknown"}${
                          m.cooldown.daysUntilUnlock === null
                            ? ""
                            : ` (${count(m.cooldown.daysUntilUnlock, "day")})`
                        }`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
