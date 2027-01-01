"use client";

import { type ReactNode, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { MemberFace } from "@/components/FairShareWall";
import { DuelBoard } from "@/components/ranking/DuelBoard";
import { TrophyWall } from "@/components/ranking/TrophyWall";
import {
  sortPowerRankings,
  trophyBoxes,
  type AchievementCategory,
  type LeaderboardSortKey,
  type PowerRankingEntry,
  type SortDirection,
} from "@/lib/leaderboard";
import {
  FamilyAnalysis,
  MemberLibrary,
  SteamRegion,
} from "@/lib/types";
import {
  formatTrophyMoney as formatMoney,
  useFamilyTrophies,
} from "@/lib/use-family-trophies";

interface FamilyLeaderboardProps {
  analysis: FamilyAnalysis;
  activeLibraries: MemberLibrary[];
  waitlistLibraries: MemberLibrary[];
  region: SteamRegion;
  includeExcluded?: boolean;
}

type RoleFilter = "ALL" | "ACTIVE" | "WAITLIST";
type AchievementFilter = "ALL" | AchievementCategory;

const TROPHY_FILTERS: Array<[AchievementFilter, string]> = [
  ["ALL", "All"],
  ["efficiency", "Taste"],
  ["playtime", "Playtime"],
  ["squad", "Sharing"],
  ["volume", "Size"],
];

const COLUMNS: Array<[LeaderboardSortKey, string]> = [
  ["powerScore", "Power"],
  ["totalRawValue", "Value"],
  ["sharePercent", "Share"],
  ["totalGames", "Games"],
  ["exclusiveGames", "Only theirs"],
  ["exclusivityPct", "Part only theirs"],
  ["avgGameValue", "Average game"],
];

const entryKey = (entry: PowerRankingEntry) => `${entry.role}-${entry.memberId}`;

const points = (n: number) => `${n.toLocaleString()} ${n === 1 ? "point" : "points"}`;

function FilterButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`min-h-11 cursor-pointer border-b-[3px] px-3 font-condensed text-lg font-bold tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-bt-red ${
        active ? "border-bt-red text-white" : "border-transparent text-bt-muted hover:text-white"
      }`}
    >
      {children}
    </button>
  );
}

/** One step of the ladder. The bar is as long as the score, and the top three are taller. */
function LadderRow({
  entry,
  rank,
  above,
  topScore,
}: {
  entry: PowerRankingEntry;
  rank: number;
  above: PowerRankingEntry | undefined;
  topScore: number;
}) {
  const first = rank === 1;
  const size = first
    ? "min-h-44 text-[clamp(3rem,7vw,8rem)] max-md:min-h-32"
    : rank === 2
      ? "min-h-32 text-[clamp(2.25rem,4.6vw,5rem)] max-md:min-h-24"
      : rank === 3
        ? "min-h-28 text-[clamp(2rem,3.6vw,4rem)] max-md:min-h-22"
        : "min-h-22 text-[clamp(1.75rem,2.6vw,2.75rem)]";
  const score = topScore > 0 ? Math.max(entry.powerScore / topScore, 0) : 0;
  const notes = [
    entry.role === "WAITLIST" ? "On the waitlist" : null,
    first
      ? "Holds the top spot"
      : above
        ? above.powerScore === entry.powerScore
          ? `Level with ${above.name}`
          : `${points(above.powerScore - entry.powerScore)} behind ${above.name}`
        : `Number ${rank} of everyone`,
  ].filter(Boolean);

  return (
    <li className="flex items-stretch gap-4 max-md:gap-2.5">
      <span
        className={`w-14 shrink-0 self-center text-right font-display leading-none tabular-nums max-md:w-8 ${
          first ? "text-7xl text-bt-red max-md:text-5xl" : "text-4xl text-bt-muted max-md:text-3xl"
        }`}
      >
        {rank}
      </span>
      <div className="min-w-0 flex-1">
        <div
          className={`relative isolate flex h-full min-w-0 items-center gap-5 pl-5 pr-12 max-md:gap-3 max-md:pl-3 max-md:pr-7 ${size}`}
          style={{ width: `${58 + 42 * score}%` }}
        >
          <span
            aria-hidden="true"
            className={`absolute inset-0 -z-10 [clip-path:polygon(0_0,100%_0,calc(100%_-_28px)_100%,0_100%)] max-md:[clip-path:polygon(0_0,100%_0,calc(100%_-_16px)_100%,0_100%)] ${
              first ? "bg-bt-red" : "bg-bt-elevated"
            }`}
          />
          <MemberFace
            name={entry.name}
            avatarUrl={entry.avatarUrl}
            className={
              first
                ? "h-28 w-28 text-5xl max-md:hidden"
                : "h-14 w-14 text-2xl max-md:hidden"
            }
          />
          <div className="min-w-0 flex-1 py-3">
            <p
              className={`truncate pt-[0.06em] font-display leading-[0.95] ${
                first ? "text-bt-on-accent" : "text-white"
              }`}
            >
              {entry.name}
            </p>
            <p
              className={`mt-1 font-sans text-base leading-snug ${
                first ? "text-bt-on-accent" : "text-bt-muted"
              }`}
            >
              {notes.join(". ")}.
              {entry.badges.length > 0 && (
                <span className="max-md:hidden">
                  {" "}
                  {entry.badges.map((b) => b.label).join(", ")}.
                </span>
              )}
            </p>
          </div>
          <p
            className={`shrink-0 text-right font-condensed text-lg font-bold leading-tight ${
              first ? "text-bt-on-accent" : "text-bt-muted"
            }`}
          >
            <span
              className={`block font-display leading-none tabular-nums ${
                first ? "text-6xl max-md:text-4xl" : "text-4xl text-white max-md:text-3xl"
              }`}
            >
              {entry.powerScore.toLocaleString()}
            </span>
            Tier {entry.tier}
          </p>
        </div>
      </div>
    </li>
  );
}

/** Who leads the family, who is close behind, one-on-one duels and the trophies. */
export function FamilyLeaderboard({
  analysis,
  activeLibraries,
  waitlistLibraries,
  region,
  includeExcluded = false,
}: FamilyLeaderboardProps) {
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("ALL");
  const [achievementFilter, setAchievementFilter] =
    useState<AchievementFilter>("ALL");
  const [sortKey, setSortKey] = useState<LeaderboardSortKey>("powerScore");
  const [sortDir, setSortDir] = useState<SortDirection>("desc");
  const [showNumbers, setShowNumbers] = useState(false);

  const { rankings, achievements, trophyCounts } = useFamilyTrophies(
    analysis,
    activeLibraries,
    waitlistLibraries,
    region,
    includeExcluded
  );

  const boxes = useMemo(
    () => trophyBoxes(achievements, activeLibraries, waitlistLibraries, includeExcluded),
    [achievements, activeLibraries, waitlistLibraries, includeExcluded]
  );
  const shownTrophies = useMemo(
    () =>
      achievements.filter((a) => achievementFilter === "ALL" || a.category === achievementFilter),
    [achievements, achievementFilter]
  );

  const maxPowerScore = rankings[0]?.powerScore ?? 0;

  const overallRankByKey = useMemo(() => {
    const map = new Map<string, number>();
    rankings.forEach((entry, idx) => {
      map.set(entryKey(entry), idx + 1);
    });
    return map;
  }, [rankings]);

  const ladder = useMemo(
    () => (roleFilter === "ALL" ? rankings : rankings.filter((r) => r.role === roleFilter)),
    [rankings, roleFilter]
  );
  const displayedRankings = useMemo(
    () => sortPowerRankings(ladder, sortKey, sortDir),
    [ladder, sortKey, sortDir]
  );

  const handleSort = (nextKey: LeaderboardSortKey) => {
    if (sortKey === nextKey) {
      setSortDir((prev) => (prev === "desc" ? "asc" : "desc"));
    } else {
      setSortKey(nextKey);
      setSortDir("desc");
    }
  };

  const cell = (entry: PowerRankingEntry, key: LeaderboardSortKey): string => {
    switch (key) {
      case "totalRawValue":
      case "avgGameValue":
        return formatMoney(entry[key], region);
      case "sharePercent":
        return entry.sharePercent === null ? "Not in yet" : `${entry.sharePercent.toFixed(1)}%`;
      case "exclusivityPct":
        return `${entry.exclusivityPct.toFixed(1)}%`;
      default:
        return entry[key].toLocaleString();
    }
  };

  const SortArrow = sortDir === "desc" ? ArrowDown : ArrowUp;

  const roleFilters: Array<[RoleFilter, string, number]> = [
    ["ALL", "Everyone", rankings.length],
    ["ACTIVE", "In the family", analysis.members.length],
    ["WAITLIST", "Waitlist", waitlistLibraries.length],
  ];

  return (
    <div className="space-y-16 max-lg:space-y-12">
      <section aria-labelledby="ladder-title">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-x-10 gap-y-3">
          <div className="min-w-0">
            <h3
              id="ladder-title"
              className="origin-left -rotate-2 lg:mt-10 text-balance break-words font-display text-[clamp(3rem,6vw,7rem)] leading-[0.88] text-white"
            >
              {!ladder[0]
                ? "Nobody here yet"
                : roleFilter === "ACTIVE"
                  ? `${ladder[0].name} leads the family`
                  : roleFilter === "WAITLIST"
                    ? `${ladder[0].name} leads the waitlist`
                    : `${ladder[0].name} is on top`}
            </h3>
            <p className="mt-5 max-w-[60ch] font-sans text-lg leading-relaxed text-bt-muted max-lg:mt-3">
              Power is what your library is worth in dollars, plus 5 points for every game only you
              own, plus half a point for every game.
            </p>
          </div>
          <div role="group" aria-label="Who to rank" className="-ml-3 flex flex-wrap">
            {roleFilters.map(([filter, label, total]) => (
              <FilterButton
                key={filter}
                active={roleFilter === filter}
                onClick={() => setRoleFilter(filter)}
              >
                {label} {total}
              </FilterButton>
            ))}
          </div>
        </div>
        {ladder.length === 0 ? (
          <p className="border-l-4 border-bt-red bg-bt-surface px-6 py-5 font-sans text-lg text-bt-muted">
            {roleFilter === "WAITLIST"
              ? "Nobody is on the waitlist. Add someone in Edit members to rank them here."
              : "Add members in Edit members to rank them here."}
          </p>
        ) : (
          <ol className="space-y-2">
            {ladder.map((entry, index) => (
              <LadderRow
                key={entryKey(entry)}
                entry={entry}
                rank={overallRankByKey.get(entryKey(entry)) ?? index + 1}
                above={ladder[index - 1]}
                topScore={maxPowerScore}
              />
            ))}
          </ol>
        )}
        <Link
          href="/leaderboards"
          className="mt-6 inline-flex min-h-12 items-center bg-bt-red px-6 font-condensed text-xl font-bold text-bt-on-accent transition-colors hover:bg-bt-red-hover focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-bt-red max-sm:w-full max-sm:justify-center"
        >
          See everyone on SteamFT
        </Link>
      </section>

      {rankings.length >= 2 && <DuelBoard rankings={rankings} cell={cell} />}

      <section aria-labelledby="trophy-title">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-x-10 gap-y-3">
          <h3
            id="trophy-title"
            className="origin-left -rotate-1 font-display text-5xl leading-none text-white max-lg:text-4xl"
          >
            Trophies
          </h3>
          <div role="group" aria-label="Kind of trophy" className="-ml-3 flex flex-wrap">
            {TROPHY_FILTERS.map(([key, label]) => (
              <FilterButton
                key={key}
                active={achievementFilter === key}
                onClick={() => setAchievementFilter(key)}
              >
                {label}
              </FilterButton>
            ))}
          </div>
        </div>
        <TrophyWall achievements={shownTrophies} trophyCounts={trophyCounts} boxes={boxes} />
      </section>

      {displayedRankings.length > 0 && (
        <section aria-label="All the numbers">
          <button
            type="button"
            aria-expanded={showNumbers}
            aria-controls="rank-numbers"
            onClick={() => setShowNumbers((open) => !open)}
            className="inline-flex min-h-12 cursor-pointer items-center border-2 border-bt-ink px-6 font-condensed text-xl font-bold text-white transition-colors hover:border-bt-red hover:text-bt-red focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-bt-red max-sm:w-full max-sm:justify-center"
          >
            {showNumbers ? "Hide the numbers" : "Show all the numbers"}
          </button>
          <div id="rank-numbers" hidden={!showNumbers} className="mt-6">

          <div className="flex items-center gap-3 pb-3 lg:hidden">
            <label htmlFor="leaderboard-sort" className="shrink-0 font-sans text-base text-bt-muted">
              Sort by
            </label>
            <select
              id="leaderboard-sort"
              value={sortKey}
              onChange={(e) => {
                setSortKey(e.target.value as LeaderboardSortKey);
                setSortDir("desc");
              }}
              className="min-h-11 min-w-0 flex-1 cursor-pointer border border-bt-border bg-bt-surface px-2.5 font-sans text-base text-white outline-none focus:border-bt-red"
            >
              {COLUMNS.map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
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
            {displayedRankings.map((entry) => (
              <li key={entryKey(entry)} className="py-4">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="min-w-0 truncate font-condensed text-xl font-bold text-white">
                    {entry.name}
                  </p>
                  <p className="shrink-0 font-condensed text-xl font-bold tabular-nums text-white">
                    {cell(entry, sortKey)}
                  </p>
                </div>
                <p className="mt-1 text-base leading-relaxed text-bt-muted">
                  Tier {entry.tier}
                  {entry.role === "WAITLIST" ? ", on the waitlist" : ""}.{" "}
                  {entry.totalGames.toLocaleString()} games worth{" "}
                  {formatMoney(entry.totalRawValue, region)}, {formatMoney(entry.avgGameValue, region)}{" "}
                  on average. {entry.exclusiveGames.toLocaleString()} only theirs (
                  {entry.exclusivityPct.toFixed(1)}%).
                  {entry.sharePercent !== null &&
                    ` ${entry.sharePercent.toFixed(1)}% of the family.`}{" "}
                  Points: {entry.powerBreakdown.valuePoints} for value,{" "}
                  {entry.powerBreakdown.exclusivePoints} for only theirs,{" "}
                  {entry.powerBreakdown.volumePoints} for size.
                  {entry.badges.length > 0 &&
                    ` Badges: ${entry.badges.map((b) => b.label).join(", ")}.`}
                </p>
              </li>
            ))}
          </ol>

          <div className="overflow-x-auto max-lg:hidden">
            <table className="w-full border-collapse text-left font-sans text-base">
              <thead className="border-b-2 border-bt-border align-bottom font-condensed text-lg text-bt-muted">
                <tr>
                  <th scope="col" className="py-3 pr-4 font-bold">
                    Member
                  </th>
                  {COLUMNS.map(([key, label]) => {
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
                          className={`inline-flex min-h-11 cursor-pointer items-center justify-end gap-1.5 text-right font-bold leading-tight transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-bt-red ${
                            active ? "text-white" : ""
                          }`}
                        >
                          {label}
                          <Icon
                            className={`h-4 w-4 shrink-0 ${active ? "text-bt-red" : ""}`}
                            aria-hidden="true"
                          />
                        </button>
                      </th>
                    );
                  })}
                  <th scope="col" className="py-3 pl-6 font-bold">
                    Points from
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-bt-border">
                {displayedRankings.map((entry) => (
                  <tr key={entryKey(entry)} className="transition-colors hover:bg-bt-surface">
                    <th scope="row" className="py-3.5 pr-4 font-normal">
                      <span className="flex items-center gap-3">
                        <MemberFace
                          name={entry.name}
                          avatarUrl={entry.avatarUrl}
                          className="h-10 w-10 text-base"
                        />
                        <span className="min-w-0">
                          <span className="block max-w-[16ch] truncate font-condensed text-xl font-bold leading-tight text-white 2xl:max-w-none">
                            {entry.name}
                          </span>
                          <span className="block text-base text-bt-muted">
                            Tier {entry.tier}
                            {entry.role === "WAITLIST" ? ", waitlist" : ""}
                          </span>
                        </span>
                      </span>
                    </th>
                    {COLUMNS.map(([key]) => (
                      <td
                        key={key}
                        className={`whitespace-nowrap px-3 py-3.5 text-right tabular-nums ${
                          sortKey === key ? "font-semibold text-white" : "text-bt-muted"
                        }`}
                      >
                        {cell(entry, key)}
                      </td>
                    ))}
                    <td className="py-3.5 pl-6 tabular-nums text-bt-muted">
                      {entry.powerBreakdown.valuePoints} value, {entry.powerBreakdown.exclusivePoints}{" "}
                      only theirs, {entry.powerBreakdown.volumePoints} size
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </div>
        </section>
      )}
    </div>
  );
}
