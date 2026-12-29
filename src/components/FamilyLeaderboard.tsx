"use client";

import { type ReactNode, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { MemberFace } from "@/components/FairShareWall";
import {
  buildFamilyAchievements,
  buildPowerRankings,
  sortPowerRankings,
  summarizeWaitlistLibrary,
  type AchievementCategory,
  type FamilyAchievement,
  type LeaderboardSortKey,
  type PowerRankingEntry,
  type SortDirection,
} from "@/lib/leaderboard";
import {
  FamilyAnalysis,
  MemberLibrary,
  STEAM_REGIONS,
  SteamRegion,
} from "@/lib/types";

interface FamilyLeaderboardProps {
  analysis: FamilyAnalysis;
  activeLibraries: MemberLibrary[];
  waitlistLibraries: MemberLibrary[];
  region: SteamRegion;
  includeExcluded?: boolean;
}

type RoleFilter = "ALL" | "ACTIVE" | "WAITLIST";
type AchievementFilter = "ALL" | AchievementCategory;

/** What each trophy is for, in plain words. */
const TROPHY_REASON: Record<string, string> = {
  "high-roller": "Pays the most per game",
  purist: "Highest part of games nobody else has",
  "crown-jewel": "Owns the priciest single game",
  "team-player": "Shares the most games with the others",
  "no-lifer": "Most hours played",
  "one-trick": "Most hours in one game",
  "biggest-whale": "Library worth the most",
  "library-king": "Most games to share",
  "exclusive-dealer": "Most games nobody else has",
  "target-locked": "Next in line to buy",
  "waitlist-challenger": "Would add the most from the waitlist",
};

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

/** The trophies are shared with the picture cards, which need the short forms. */
const plainStat = (text: string) => text.replace("/gm", " a game").replace(/ excl\.$/, " games");

const entryKey = (entry: PowerRankingEntry) => `${entry.role}-${entry.memberId}`;

const points = (n: number) => `${n.toLocaleString()} ${n === 1 ? "point" : "points"}`;

function formatMoney(val: number, region: SteamRegion): string {
  const sym = STEAM_REGIONS[region].symbol;
  if (region === "jp") {
    return `${sym}${Math.round(val).toLocaleString()}`;
  }
  return `${sym}${val.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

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
  const [compareLeftKey, setCompareLeftKey] = useState<string>("");
  const [compareRightKey, setCompareRightKey] = useState<string>("");

  const memberIdentityById = useMemo(() => {
    const map = new Map<
      string,
      { avatarUrl: string; personaName: string; steamId64: string; name: string }
    >();

    for (const lib of activeLibraries) {
      map.set(lib.member.id, {
        avatarUrl: lib.avatarUrl,
        personaName: lib.personaName,
        steamId64: lib.steamId64,
        name: lib.member.name,
      });
    }

    for (const m of analysis.members) {
      const existing = map.get(m.memberId);
      map.set(m.memberId, {
        avatarUrl: m.avatarUrl || existing?.avatarUrl || "",
        personaName: m.personaName || existing?.personaName || m.name,
        steamId64: m.steamId64 || existing?.steamId64 || "",
        name: m.name,
      });
    }

    return map;
  }, [activeLibraries, analysis.members]);

  const activeAppIds = useMemo(() => {
    const ids = new Set<number>();
    for (const entry of analysis.catalog) {
      ids.add(entry.game.appid);
    }
    if (ids.size === 0) {
      for (const lib of activeLibraries) {
        for (const g of lib.games) {
          if (includeExcluded || !g.familySharingExcluded) {
            ids.add(g.appid);
          }
        }
      }
    }
    return ids;
  }, [analysis.catalog, activeLibraries, includeExcluded]);

  const waitlistSummaries = useMemo(() => {
    return waitlistLibraries.map((lib) => {
      const stats = summarizeWaitlistLibrary(lib, activeAppIds, includeExcluded);
      return {
        lib,
        ...stats,
      };
    });
  }, [waitlistLibraries, activeAppIds, includeExcluded]);

  const rankings = useMemo(
    () =>
      buildPowerRankings(
        analysis,
        waitlistSummaries,
        memberIdentityById,
        region
      ),
    [analysis, waitlistSummaries, memberIdentityById, region]
  );

  const { achievements, trophyCounts } = useMemo(
    () =>
      buildFamilyAchievements(
        analysis,
        activeLibraries,
        waitlistSummaries,
        rankings,
        (val) => formatMoney(val, region),
        includeExcluded
      ),
    [
      analysis,
      activeLibraries,
      waitlistSummaries,
      rankings,
      region,
      includeExcluded,
    ]
  );

  // Trophies by winner, whoever has the most first.
  const trophyShelf = useMemo(() => {
    const shown = achievements.filter(
      (a) => achievementFilter === "ALL" || a.category === achievementFilter
    );
    return {
      winners: trophyCounts
        .map((member) => ({
          member,
          won: shown.filter((a) => a.winner?.memberId === member.memberId),
        }))
        .filter(({ won }) => won.length > 0)
        .sort((a, b) => b.won.length - a.won.length),
      open: shown.filter((a) => !a.winner),
    };
  }, [achievements, trophyCounts, achievementFilter]);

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

  const compareLeftEntry: PowerRankingEntry | undefined =
    rankings.find((r) => entryKey(r) === compareLeftKey) ??
    rankings[0];
  const compareRightEntry: PowerRankingEntry | undefined =
    rankings.find((r) => entryKey(r) === compareRightKey) ??
    rankings[1];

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

  const duel: Array<{ label: string; key: LeaderboardSortKey }> = [
    { label: "Power", key: "powerScore" },
    { label: "Value", key: "totalRawValue" },
    { label: "Games", key: "totalGames" },
    { label: "Only theirs", key: "exclusiveGames" },
    { label: "Average game", key: "avgGameValue" },
    { label: "Part only theirs", key: "exclusivityPct" },
  ];
  const SortArrow = sortDir === "desc" ? ArrowDown : ArrowUp;

  const contenderSelect = (
    label: string,
    entry: PowerRankingEntry,
    onChange: (key: string) => void,
    alignRight = false
  ) => (
    <select
      aria-label={label}
      value={entryKey(entry)}
      onChange={(e) => onChange(e.target.value)}
      className={`min-h-14 w-full min-w-0 cursor-pointer truncate border-b-4 border-bt-red bg-bt-bg pb-1 font-display text-[clamp(1.75rem,4.4vw,4.5rem)] leading-none text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-bt-red ${
        alignRight ? "text-right [text-align-last:right]" : ""
      }`}
    >
      {rankings.map((r) => (
        <option key={entryKey(r)} value={entryKey(r)} className="font-sans text-base">
          {r.name}
          {r.role === "WAITLIST" ? " (waitlist)" : ""}
        </option>
      ))}
    </select>
  );

  const trophyLine = (ach: FamilyAchievement) => (
    <li
      key={ach.id}
      className="grid gap-x-6 gap-y-1 py-4 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]"
    >
      <div className="min-w-0">
        <p className="font-display text-3xl leading-none text-white">{ach.title}</p>
        <p className="mt-1 font-sans text-base text-bt-muted">
          {TROPHY_REASON[ach.id] ?? ach.subtitle}
        </p>
      </div>
      <div className="min-w-0 sm:text-right">
        <p className="break-words font-condensed text-2xl font-bold leading-tight tabular-nums text-white">
          {ach.winner ? plainStat(ach.winner.statText) : "Nobody yet"}
        </p>
        {ach.winner?.subText && (
          <p className="break-words font-sans text-base text-bt-muted">{ach.winner.subText}</p>
        )}
        {ach.runnerUp && (
          <p className="break-words font-sans text-base text-bt-muted">
            Second: {ach.runnerUp.name}, {plainStat(ach.runnerUp.statText)}
          </p>
        )}
      </div>
    </li>
  );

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
              ? "Nobody is on the waitlist. Add someone in Edit roster to rank them here."
              : "Add members in Edit roster to rank them here."}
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
      </section>

      {rankings.length >= 2 && compareLeftEntry && compareRightEntry && (
        <section aria-labelledby="duel-title">
          <h3 id="duel-title" className="mb-5 font-display text-5xl leading-none text-white max-lg:text-4xl">
            One on one
          </h3>
          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-6 max-md:gap-3">
            {contenderSelect("First player", compareLeftEntry, setCompareLeftKey)}
            <span className="-rotate-3 pb-2 font-display text-4xl leading-none text-bt-red max-md:text-2xl">
              vs
            </span>
            {contenderSelect("Second player", compareRightEntry, setCompareRightKey, true)}
          </div>
          <dl className="mt-6 space-y-5">
            {duel.map(({ label, key }) => {
              const a = compareLeftEntry[key] ?? 0;
              const b = compareRightEntry[key] ?? 0;
              const split = a + b > 0 ? (a / (a + b)) * 100 : 50;
              return (
                <div key={key}>
                  <dt className="text-center font-condensed text-lg font-bold text-bt-muted">
                    {label}
                  </dt>
                  <dd className="-mt-7 flex justify-between font-condensed text-2xl font-bold tabular-nums max-md:text-xl">
                    <span className={a >= b ? "text-white" : "text-bt-muted"}>
                      {cell(compareLeftEntry, key)}
                    </span>
                    <span className={b >= a ? "text-white" : "text-bt-muted"}>
                      {cell(compareRightEntry, key)}
                    </span>
                  </dd>
                  <dd aria-hidden="true" className="mt-1.5 flex h-5 gap-1">
                    <span
                      className={`-skew-x-[24deg] transition-[width] duration-300 ${a > b ? "bg-bt-red" : "bg-bt-dim"}`}
                      style={{ width: `${split}%` }}
                    />
                    <span
                      className={`flex-1 -skew-x-[24deg] ${b > a ? "bg-bt-red" : "bg-bt-dim"}`}
                    />
                  </dd>
                </div>
              );
            })}
          </dl>
        </section>
      )}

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
        <div className="border-b-2 border-bt-border">
          {trophyShelf.winners.map(({ member, won }) => (
            <div
              key={`${member.role}-${member.memberId}`}
              className="grid gap-x-12 border-t-2 border-bt-border lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"
            >
              <div className="flex items-start gap-4 py-5 max-lg:pb-1 lg:sticky lg:top-16 lg:self-start">
                <MemberFace
                  name={member.name}
                  avatarUrl={member.avatarUrl}
                  className="h-16 w-16 text-2xl"
                />
                <div className="min-w-0">
                  <p className="truncate font-condensed text-2xl font-bold leading-tight text-white">
                    {member.name}
                  </p>
                  <p className="font-sans text-base text-bt-muted">
                    {won.length} {won.length === 1 ? "trophy" : "trophies"}
                  </p>
                </div>
              </div>
              <ul className="divide-y divide-bt-border">{won.map(trophyLine)}</ul>
            </div>
          ))}
          {trophyShelf.open.length > 0 && (
            <ul className="divide-y divide-bt-border border-t-2 border-bt-border">
              {trophyShelf.open.map(trophyLine)}
            </ul>
          )}
          {trophyShelf.winners.length === 0 && trophyShelf.open.length === 0 && (
            <p className="border-t-2 border-bt-border py-5 font-sans text-lg text-bt-muted">
              No trophies of this kind yet.
            </p>
          )}
        </div>
      </section>

      {displayedRankings.length > 0 && (
        <section aria-labelledby="rank-numbers-title">
          <h3 id="rank-numbers-title" className="mb-4 font-display text-4xl leading-none text-white">
            All the numbers
          </h3>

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
        </section>
      )}
    </div>
  );
}
