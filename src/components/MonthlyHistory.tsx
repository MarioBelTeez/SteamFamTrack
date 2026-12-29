"use client";

import { useMemo, useState } from "react";
import {
  Camera,
  Flame,
  Loader2,
  Save,
  Snowflake,
  Trophy,
} from "lucide-react";
import { MemberFace } from "@/components/FairShareWall";
import {
  MONTH_KEY_REGEX,
  WEEK_KEY_REGEX,
  computeMemberStreaks,
  filterSnapshotsByMode,
  getIsoWeekKey,
  getMonthKey,
  SnapshotPeriodMode,
} from "@/lib/snapshot-periods";
import {
  FamilyAnalysis,
  MonthlySnapshotRecord,
  STEAM_REGIONS,
  SteamRegion,
} from "@/lib/types";

interface MonthlyHistoryProps {
  slug?: string;
  analysis: FamilyAnalysis;
  snapshots: MonthlySnapshotRecord[];
  hasDatabase: boolean;
  onSaveSnapshot?: (periodKey: string) => Promise<void>;
  onOpenSaveModal?: () => void;
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const FOCUS_RING =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red";

const count = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString()} ${n === 1 ? one : many}`;

function formatGamesDelta(delta: number): string {
  const abs = Math.abs(delta);
  const unit = abs === 1 ? "game" : "games";
  const sign = delta > 0 ? "+" : delta < 0 ? "-" : "";
  return `${sign}${abs.toLocaleString()} ${unit}`;
}

function formatShareDelta(delta: number): string {
  const clean = Math.abs(delta) < 0.05 ? 0 : delta;
  const sign = clean > 0 ? "+" : "";
  return `${sign}${clean.toFixed(1)}%`;
}

function formatPeriodLabel(
  periodKey: string,
  options: { includeYear?: boolean; lowercaseWeek?: boolean } = {}
): string {
  const { includeYear = false, lowercaseWeek = false } = options;
  if (MONTH_KEY_REGEX.test(periodKey)) {
    const [year, monthStr] = periodKey.split("-");
    const monthName = MONTH_NAMES[Number(monthStr) - 1];
    if (monthName) {
      return includeYear ? `${monthName} ${year}` : monthName;
    }
  }
  if (WEEK_KEY_REGEX.test(periodKey)) {
    const [year, weekPart] = periodKey.split("-W");
    const weekNum = Number(weekPart);
    const word = lowercaseWeek ? "week" : "Week";
    return includeYear ? `${word} ${weekNum}, ${year}` : `${word} ${weekNum}`;
  }
  return periodKey;
}

export function MonthlyHistory({
  slug,
  analysis,
  snapshots,
  hasDatabase,
  onSaveSnapshot,
  onOpenSaveModal,
}: MonthlyHistoryProps) {
  const [mode, setMode] = useState<SnapshotPeriodMode>("monthly");
  const [saving, setSaving] = useState(false);
  const [customPeriodKey, setCustomPeriodKey] = useState<string | null>(null);
  const [selectedToId, setSelectedToId] = useState<string | null>(null);

  const sym = STEAM_REGIONS[analysis.region].symbol;
  const defaultPeriodKey = useMemo(
    () => (mode === "weekly" ? getIsoWeekKey() : getMonthKey()),
    [mode]
  );
  const periodKey = customPeriodKey ?? defaultPeriodKey;
  const isValidPeriod =
    mode === "weekly"
      ? WEEK_KEY_REGEX.test(periodKey.trim())
      : MONTH_KEY_REGEX.test(periodKey.trim());
  const periodUnitWord = mode === "weekly" ? "week" : "month";

  const modeSnapshots = useMemo(
    () => filterSnapshotsByMode(snapshots, mode),
    [snapshots, mode]
  );

  const otherModeCount = useMemo(
    () =>
      filterSnapshotsByMode(
        snapshots,
        mode === "monthly" ? "weekly" : "monthly"
      ).length,
    [snapshots, mode]
  );

  const avatarLookup = useMemo(() => {
    const bySteamId = new Map<string, string>();
    const byName = new Map<string, string>();
    for (const m of analysis.members) {
      if (m.steamId64 && m.avatarUrl) bySteamId.set(m.steamId64, m.avatarUrl);
      if (m.name && m.avatarUrl) byName.set(m.name, m.avatarUrl);
    }
    return {
      get: (name: string, steamId64?: string) =>
        (steamId64 ? bySteamId.get(steamId64) : undefined) ??
        byName.get(name) ??
        "",
    };
  }, [analysis.members]);

  // modeSnapshots is sorted newest -> oldest.
  // Clicking any checkpoint inspects it against the previous older checkpoint.
  // If the user clicks the oldest checkpoint, compare it against the one right after it
  // (still ordered older -> newer so deltas never run backwards).
  const { targetSnap, baselineSnap } = useMemo(() => {
    if (modeSnapshots.length === 0) {
      return { targetSnap: null, baselineSnap: null };
    }
    if (modeSnapshots.length === 1) {
      return { targetSnap: modeSnapshots[0], baselineSnap: null };
    }

    const clickedIdx = selectedToId
      ? modeSnapshots.findIndex((s) => s.id === selectedToId)
      : 0;
    const safeIdx = clickedIdx >= 0 ? clickedIdx : 0;

    if (safeIdx === modeSnapshots.length - 1) {
      // Oldest checkpoint clicked: pair with the next newer one (older -> newer).
      return {
        baselineSnap: modeSnapshots[safeIdx],
        targetSnap: modeSnapshots[safeIdx - 1],
      };
    }

    return {
      targetSnap: modeSnapshots[safeIdx],
      baselineSnap: modeSnapshots[safeIdx + 1],
    };
  }, [modeSnapshots, selectedToId]);

  const streaks = useMemo(
    () => computeMemberStreaks(modeSnapshots),
    [modeSnapshots]
  );

  const formatDeltaMoney = (
    val: number,
    regionCode: SteamRegion = analysis.region
  ) => {
    const regionSym = STEAM_REGIONS[regionCode]?.symbol ?? sym;
    const sign = val > 0 ? "+" : val < 0 ? "-" : "";
    const abs = Math.abs(val);
    if (regionCode === "jp") {
      return `${sign}${regionSym}${Math.round(abs).toLocaleString()}`;
    }
    return `${sign}${regionSym}${abs.toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };

  const formatAbsMoney = (val: number, regionCode: SteamRegion) => {
    const regionSym = STEAM_REGIONS[regionCode]?.symbol ?? "$";
    const abs = Math.abs(val);
    if (regionCode === "jp") {
      return `${regionSym}${Math.round(abs).toLocaleString()}`;
    }
    return `${regionSym}${abs.toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };

  const diff = useMemo(() => {
    if (!targetSnap || !baselineSnap) return null;

    const prevMap = new Map(
      baselineSnap.memberBreakdown.map((m) => [m.name, m])
    );
    const memberDeltas = targetSnap.memberBreakdown.map((m) => {
      const p = prevMap.get(m.name);
      return {
        name: m.name,
        steamId64: m.steamId64,
        prevGames: p?.totalGames ?? 0,
        latestGames: m.totalGames,
        gamesDelta: m.totalGames - (p?.totalGames ?? 0),
        prevValue: p?.totalRawValue ?? 0,
        latestValue: m.totalRawValue,
        valueDelta:
          Math.round((m.totalRawValue - (p?.totalRawValue ?? 0)) * 100) / 100,
        shareDelta:
          Math.round((m.sharePercent - (p?.sharePercent ?? 0)) * 100) / 100,
        latestShare: m.sharePercent,
      };
    });

    memberDeltas.sort(
      (a, b) =>
        b.gamesDelta - a.gamesDelta ||
        b.valueDelta - a.valueDelta ||
        b.latestValue - a.latestValue
    );

    const maxPositiveGamesDelta = Math.max(
      1,
      ...memberDeltas.map((m) => Math.max(0, m.gamesDelta))
    );
    const maxShare = Math.max(1, ...memberDeltas.map((m) => m.latestShare));

    const topBuyer =
      memberDeltas.find(
        (m) => m.gamesDelta > 0 || (m.gamesDelta === 0 && m.valueDelta > 0)
      ) ?? null;

    let bestHotStreak: { name: string; count: number } | null = null;
    let worstDryStreak: { name: string; count: number } | null = null;

    for (const [name, s] of streaks.entries()) {
      if (s.kind === "buying") {
        if (!bestHotStreak || s.count > bestHotStreak.count) {
          bestHotStreak = { name, count: s.count };
        }
      } else if (!worstDryStreak || s.count > worstDryStreak.count) {
        worstDryStreak = { name, count: s.count };
      }
    }

    return {
      latestPeriod: targetSnap.snapshotMonth,
      prevPeriod: baselineSnap.snapshotMonth,
      uniqueGamesDelta:
        targetSnap.uniqueGamesCount - baselineSnap.uniqueGamesCount,
      uniqueValueDelta:
        Math.round(
          (targetSnap.uniqueCatalogValue - baselineSnap.uniqueCatalogValue) *
            100
        ) / 100,
      maxPositiveGamesDelta,
      maxShare,
      topBuyer,
      bestHotStreak,
      worstDryStreak,
      memberDeltas,
    };
  }, [targetSnap, baselineSnap, streaks]);

  const handleModeSwitch = (nextMode: SnapshotPeriodMode) => {
    setMode(nextMode);
    setCustomPeriodKey(null);
    setSelectedToId(null);
  };

  const handleRecord = async () => {
    if (!onSaveSnapshot || !isValidPeriod) return;
    setSaving(true);
    try {
      await onSaveSnapshot(periodKey.trim());
    } finally {
      setSaving(false);
    }
  };

  const isLatestView =
    !targetSnap || targetSnap.id === modeSnapshots[0]?.id;
  const sameYear =
    diff !== null &&
    diff.prevPeriod.slice(0, 4) === diff.latestPeriod.slice(0, 4);
  const hasPriceDropNote = Boolean(
    diff?.memberDeltas.some((m) => m.gamesDelta > 0 && m.valueDelta < 0)
  );

  // Plain-English answer for the hero headline and summary.
  let heroTitle: string;
  let heroSummary: string;

  if (!slug) {
    heroTitle = "Save your family to track changes";
    heroSummary =
      "Checkpoints record your family library every week and month, so you can see who keeps buying, who went quiet, and how the collection grows.";
  } else if (diff && targetSnap && baselineSnap) {
    const prevWord = formatPeriodLabel(diff.prevPeriod, {
      includeYear: !sameYear,
      lowercaseWeek: true,
    });
    const currWord = formatPeriodLabel(diff.latestPeriod, {
      includeYear: !sameYear,
      lowercaseWeek: true,
    });
    const absGames = Math.abs(diff.uniqueGamesDelta);
    const gameWord = absGames === 1 ? "game" : "games";

    if (isLatestView) {
      if (diff.uniqueGamesDelta > 0) {
        heroTitle = `${absGames.toLocaleString()} new ${gameWord} since ${prevWord}`;
      } else if (diff.uniqueGamesDelta < 0) {
        heroTitle = `${absGames.toLocaleString()} fewer ${gameWord} since ${prevWord}`;
      } else {
        heroTitle = `No new games since ${prevWord}`;
      }
    } else if (diff.uniqueGamesDelta > 0) {
      heroTitle = `${absGames.toLocaleString()} new ${gameWord} in ${currWord}`;
    } else if (diff.uniqueGamesDelta < 0) {
      heroTitle = `${absGames.toLocaleString()} fewer ${gameWord} in ${currWord}`;
    } else {
      heroTitle = `No new games in ${currWord}`;
    }

    let valueSentence: string;
    if (diff.uniqueValueDelta < 0 && diff.uniqueGamesDelta > 0) {
      valueSentence = `Library value moved ${formatDeltaMoney(diff.uniqueValueDelta)} because store or sale prices dropped between ${diff.prevPeriod} and ${diff.latestPeriod}.`;
    } else if (diff.uniqueValueDelta > 0) {
      valueSentence = `That added ${formatAbsMoney(diff.uniqueValueDelta, analysis.region)} to the shared library from ${diff.prevPeriod} to ${diff.latestPeriod}.`;
    } else if (diff.uniqueValueDelta < 0) {
      valueSentence = `Shared library value fell by ${formatAbsMoney(diff.uniqueValueDelta, analysis.region)} from ${diff.prevPeriod} to ${diff.latestPeriod}.`;
    } else {
      valueSentence = `Shared library value stayed flat from ${diff.prevPeriod} to ${diff.latestPeriod}.`;
    }

    const buyerSentence = diff.topBuyer
      ? `${diff.topBuyer.name} led with ${formatGamesDelta(diff.topBuyer.gamesDelta)} (${formatDeltaMoney(diff.topBuyer.valueDelta)}).`
      : "Nobody added a new game in this period.";

    heroSummary = `${valueSentence} ${buyerSentence}`;
  } else if (modeSnapshots.length === 1 && targetSnap) {
    heroTitle =
      mode === "weekly" ? "One week saved so far" : "One month saved so far";
    heroSummary = `First checkpoint saved for ${formatPeriodLabel(targetSnap.snapshotMonth, { includeYear: true })} (${targetSnap.snapshotMonth}). Save one more ${periodUnitWord} to see member changes, value shifts, and buying streaks.`;
  } else {
    heroTitle =
      mode === "weekly" ? "No weekly history yet" : "No monthly history yet";
    const otherHint =
      otherModeCount > 0
        ? ` You already have ${count(
            otherModeCount,
            mode === "monthly" ? "weekly checkpoint" : "monthly checkpoint"
          )} saved.`
        : "";
    heroSummary = `Save your first ${periodUnitWord} to set a starting point. Once you have two checkpoints, this page shows new games, value changes, and buying streaks.${otherHint}`;
  }

  return (
    <div className="space-y-14 max-lg:space-y-10">
      {/* Cadence switch and live comparison status */}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-bt-border pb-4">
        <div
          role="group"
          aria-label="Weekly or monthly"
          className="inline-flex border border-bt-border bg-bt-surface"
        >
          <button
            type="button"
            onClick={() => handleModeSwitch("monthly")}
            aria-pressed={mode === "monthly"}
            className={`min-h-11 cursor-pointer px-5 font-condensed text-lg font-bold transition-colors duration-200 ${FOCUS_RING} ${
              mode === "monthly"
                ? "bg-bt-red text-bt-on-accent"
                : "text-bt-muted hover:text-white"
            }`}
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => handleModeSwitch("weekly")}
            aria-pressed={mode === "weekly"}
            className={`min-h-11 cursor-pointer border-l border-bt-border px-5 font-condensed text-lg font-bold transition-colors duration-200 ${FOCUS_RING} ${
              mode === "weekly"
                ? "bg-bt-red text-bt-on-accent"
                : "text-bt-muted hover:text-white"
            }`}
          >
            Weekly
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 font-sans text-base text-bt-muted">
          {diff ? (
            <>
              <span className="tabular-nums">
                Comparing {diff.prevPeriod} to {diff.latestPeriod}
              </span>
              {!isLatestView && (
                <button
                  type="button"
                  onClick={() => setSelectedToId(null)}
                  className={`inline-flex min-h-11 cursor-pointer items-center font-condensed text-lg font-bold text-white underline decoration-bt-red decoration-2 underline-offset-4 transition-colors duration-200 hover:text-bt-red ${FOCUS_RING}`}
                >
                  Back to latest
                </button>
              )}
            </>
          ) : (
            <span className="tabular-nums">
              Saved for you every day at 04:15 UTC+1
            </span>
          )}
        </div>
      </div>

      {/* Hero: answers what changed since last time, with the single main save action */}
      <section aria-labelledby="changes-hero-title" className="relative isolate">
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-bt-red [clip-path:polygon(0_24px,100%_0,100%_100%,0_100%)] max-lg:[clip-path:polygon(0_14px,100%_0,100%_100%,0_100%)]"
        />
        <div className="grid gap-x-12 gap-y-8 px-10 pb-12 pt-16 lg:grid-cols-[minmax(0,1.45fr)_minmax(260px,0.75fr)] lg:items-end max-lg:px-5 max-lg:pb-8 max-lg:pt-12">
          <div className="min-w-0" aria-live="polite">
            <h2
              id="changes-hero-title"
              className="origin-left -rotate-2 text-balance break-words font-display text-[clamp(3.25rem,6.6vw,8rem)] leading-[0.88] tabular-nums text-bt-on-accent"
            >
              {heroTitle}
            </h2>
            <p className="mt-6 max-w-[52ch] font-sans text-xl leading-snug tabular-nums text-bt-on-accent max-lg:mt-4 max-lg:text-lg">
              {heroSummary}
            </p>

            {/* Primary action: record a checkpoint or save the family first */}
            <div className="mt-8 max-lg:mt-6">
              {slug ? (
                <div>
                  <div className="flex flex-wrap items-end gap-4">
                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor="snapshot-period-input"
                        className="font-condensed text-lg font-bold leading-none text-bt-on-accent"
                      >
                        {mode === "weekly" ? "Week" : "Month"}
                      </label>
                      <input
                        id="snapshot-period-input"
                        type="text"
                        value={periodKey}
                        onChange={(e) => setCustomPeriodKey(e.target.value)}
                        disabled={saving}
                        placeholder={mode === "weekly" ? "YYYY-Www" : "YYYY-MM"}
                        maxLength={8}
                        aria-invalid={!isValidPeriod}
                        aria-describedby={
                          !isValidPeriod ? "snapshot-period-error" : undefined
                        }
                        className="min-h-13 w-40 border-2 border-bt-bg bg-bt-surface px-4 font-sans text-lg font-semibold tabular-nums text-white shadow-[6px_6px_0_rgb(0_0_0_/_0.35)] placeholder:text-bt-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-on-accent disabled:cursor-not-allowed disabled:opacity-60"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={handleRecord}
                      disabled={saving || !isValidPeriod || !onSaveSnapshot}
                      className="inline-flex min-h-13 cursor-pointer items-center gap-2.5 bg-bt-bg px-8 py-3 font-condensed text-xl font-bold text-white transition-[translate,opacity] duration-200 [clip-path:polygon(12px_0,100%_0,calc(100%_-_12px)_100%,0_100%)] hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-on-accent focus-visible:underline focus-visible:decoration-2 focus-visible:underline-offset-4 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {saving ? (
                        <Loader2
                          className="h-5 w-5 animate-spin"
                          aria-hidden="true"
                        />
                      ) : (
                        <Camera className="h-5 w-5" aria-hidden="true" />
                      )}
                      {saving
                        ? "Saving..."
                        : mode === "weekly"
                          ? "Save week"
                          : "Save month"}
                    </button>
                  </div>
                  {!isValidPeriod && (
                    <p
                      id="snapshot-period-error"
                      role="alert"
                      className="mt-3 font-sans text-base font-semibold tabular-nums text-bt-on-accent underline decoration-2 underline-offset-4"
                    >
                      Enter a valid{" "}
                      {mode === "weekly"
                        ? "week like 2026-W48"
                        : "month like 2026-12"}
                      .
                    </p>
                  )}
                </div>
              ) : hasDatabase && onOpenSaveModal ? (
                <button
                  type="button"
                  onClick={onOpenSaveModal}
                  className="inline-flex min-h-13 cursor-pointer items-center gap-2.5 bg-bt-bg px-8 py-3 font-condensed text-xl font-bold text-white transition-[translate] duration-200 [clip-path:polygon(12px_0,100%_0,calc(100%_-_12px)_100%,0_100%)] hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-on-accent focus-visible:underline focus-visible:decoration-2 focus-visible:underline-offset-4"
                >
                  <Save className="h-5 w-5" aria-hidden="true" />
                  Save family group
                </button>
              ) : (
                <p className="inline-block border-2 border-bt-on-accent px-5 py-3 font-condensed text-xl font-bold text-bt-on-accent">
                  Database required to save snapshots
                </p>
              )}
            </div>
          </div>

          {/* Right tally column anchored to the hero */}
          <div className="min-w-0 border-t-2 border-bt-on-accent/35 pt-6 lg:border-l-2 lg:border-t-0 lg:pl-10 lg:pt-0">
            {slug && diff && targetSnap ? (
              <>
                <p className="font-condensed text-lg font-bold text-bt-on-accent">
                  Value change ({analysis.region.toUpperCase()})
                </p>
                <p className="mt-1 font-display text-6xl leading-none tabular-nums text-bt-on-accent xl:text-7xl">
                  {formatDeltaMoney(diff.uniqueValueDelta)}
                </p>
                <div className="mt-6 border-t-2 border-bt-on-accent/35 pt-5">
                  <p className="font-condensed text-lg font-bold text-bt-on-accent">
                    Total in{" "}
                    {formatPeriodLabel(targetSnap.snapshotMonth, {
                      includeYear: true,
                    })}
                  </p>
                  <p className="mt-1 font-sans text-xl font-semibold tabular-nums text-bt-on-accent">
                    {count(targetSnap.uniqueGamesCount, "game")} worth{" "}
                    {formatAbsMoney(
                      targetSnap.uniqueCatalogValue,
                      targetSnap.region
                    )}
                  </p>
                </div>
              </>
            ) : slug && modeSnapshots.length === 1 && targetSnap ? (
              <>
                <p className="font-condensed text-lg font-bold text-bt-on-accent">
                  Starting library ({targetSnap.region.toUpperCase()})
                </p>
                <p className="mt-1 font-display text-6xl leading-none tabular-nums text-bt-on-accent xl:text-7xl">
                  {count(targetSnap.uniqueGamesCount, "game")}
                </p>
                <div className="mt-6 border-t-2 border-bt-on-accent/35 pt-5">
                  <p className="font-sans text-xl font-semibold tabular-nums text-bt-on-accent">
                    Worth{" "}
                    {formatAbsMoney(
                      targetSnap.uniqueCatalogValue,
                      targetSnap.region
                    )}
                  </p>
                  <p className="mt-1 font-sans text-base tabular-nums text-bt-on-accent">
                    {count(targetSnap.memberBreakdown.length, "member")} tracked
                    in {targetSnap.snapshotMonth}
                  </p>
                </div>
              </>
            ) : (
              <>
                <p className="font-condensed text-lg font-bold text-bt-on-accent">
                  Current library ({analysis.region.toUpperCase()})
                </p>
                <p className="mt-1 font-display text-6xl leading-none tabular-nums text-bt-on-accent xl:text-7xl">
                  {count(analysis.uniqueGamesCount, "game")}
                </p>
                <div className="mt-6 border-t-2 border-bt-on-accent/35 pt-5">
                  <p className="font-sans text-xl font-semibold tabular-nums text-bt-on-accent">
                    Worth{" "}
                    {formatAbsMoney(
                      analysis.uniqueCatalogValue,
                      analysis.region
                    )}
                  </p>
                  <p className="mt-1 font-sans text-base tabular-nums text-bt-on-accent">
                    {count(analysis.members.length, "member")} in this family
                  </p>
                </div>
              </>
            )}
          </div>
        </div>
      </section>

      {slug && (
        <>
          {/* Period spotlight and streak ledger (asymmetric 2-part editorial strip) */}
          {diff && (
            <section
              aria-labelledby="streaks-strip-title"
              className="grid gap-x-10 gap-y-8 border-y-2 border-bt-border py-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]"
            >
              <h3 id="streaks-strip-title" className="sr-only">
                Top buyer and streaks
              </h3>

              {/* Top buyer callout */}
              <div className="min-w-0 border-l-4 border-bt-red pl-6">
                <p className="flex items-center gap-2 font-condensed text-lg font-bold text-bt-muted">
                  <Trophy
                    className="h-5 w-5 shrink-0 text-bt-red"
                    aria-hidden="true"
                  />
                  Top buyer this {periodUnitWord}
                </p>
                {diff.topBuyer ? (
                  <div className="mt-3 flex items-center gap-4 min-w-0">
                    <div className="shrink-0 -rotate-2 bg-bt-elevated p-1 shadow-[6px_6px_0_rgb(0_0_0_/_0.35)]">
                      <MemberFace
                        name={diff.topBuyer.name}
                        avatarUrl={avatarLookup.get(
                          diff.topBuyer.name,
                          diff.topBuyer.steamId64
                        )}
                        className="h-14 w-14 text-xl"
                      />
                    </div>
                    <div className="min-w-0">
                      <p
                        className="truncate font-display text-5xl leading-none text-white max-lg:text-4xl"
                        title={diff.topBuyer.name}
                      >
                        {diff.topBuyer.name}
                      </p>
                      <p className="mt-1 font-sans text-lg tabular-nums text-bt-muted">
                        <strong className="font-semibold text-white">
                          {formatGamesDelta(diff.topBuyer.gamesDelta)}
                        </strong>{" "}
                        and{" "}
                        <strong className="font-semibold text-white">
                          {formatDeltaMoney(diff.topBuyer.valueDelta)}
                        </strong>{" "}
                        added
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3">
                    <p className="font-display text-5xl leading-none text-white max-lg:text-4xl">
                      No new buys
                    </p>
                    <p className="mt-1 font-sans text-lg text-bt-muted">
                      Waiting on the next purchase
                    </p>
                  </div>
                )}
              </div>

              {/* Streak ledger: hot vs dry */}
              <dl className="divide-y divide-bt-border border-t border-bt-border pt-6 lg:border-l lg:border-t-0 lg:pl-10 lg:pt-0">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 pb-4">
                  <dt className="flex items-center gap-2 font-condensed text-lg font-bold text-bt-muted">
                    <Flame
                      className="h-5 w-5 shrink-0 text-bt-red"
                      aria-hidden="true"
                    />
                    Longest buying streak
                  </dt>
                  <dd className="flex max-w-full items-center gap-3 min-w-0">
                    {diff.bestHotStreak ? (
                      <>
                        <span
                          className="truncate font-condensed text-xl font-bold text-white"
                          title={diff.bestHotStreak.name}
                        >
                          {diff.bestHotStreak.name}
                        </span>
                        <span className="shrink-0 font-condensed text-xl font-bold tabular-nums text-bt-red">
                          {count(diff.bestHotStreak.count, periodUnitWord)}
                        </span>
                      </>
                    ) : (
                      <span className="font-sans text-base text-bt-muted">
                        No active buying streak
                      </span>
                    )}
                  </dd>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 pt-4">
                  <dt className="flex items-center gap-2 font-condensed text-lg font-bold text-bt-muted">
                    <Snowflake
                      className="h-5 w-5 shrink-0 text-bt-muted"
                      aria-hidden="true"
                    />
                    Longest dry spell
                  </dt>
                  <dd className="flex max-w-full items-center gap-3 min-w-0">
                    {diff.worstDryStreak ? (
                      <>
                        <span
                          className="truncate font-condensed text-xl font-bold text-white"
                          title={diff.worstDryStreak.name}
                        >
                          {diff.worstDryStreak.name}
                        </span>
                        <span className="shrink-0 font-condensed text-xl font-bold tabular-nums text-bt-muted">
                          {count(diff.worstDryStreak.count, periodUnitWord)}
                        </span>
                      </>
                    ) : (
                      <span className="font-sans text-base text-bt-muted">
                        No dry spell
                      </span>
                    )}
                  </dd>
                </div>
              </dl>
            </section>
          )}

          {/* Member change ledger */}
          {diff && (
            <section aria-labelledby="member-ledger-title">
              <div className="mb-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
                <h3
                  id="member-ledger-title"
                  className="origin-left -rotate-1 font-display text-5xl leading-none text-white max-lg:text-4xl"
                >
                  Who bought what
                </h3>
                <p className="font-sans text-base tabular-nums text-bt-muted">
                  {diff.prevPeriod} to {diff.latestPeriod}, red bar shows new
                  games over family share
                </p>
              </div>

              {diff.memberDeltas.length === 0 ? (
                <p className="border-y-2 border-bt-border py-6 font-sans text-lg text-bt-muted">
                  No member totals recorded for this checkpoint.
                </p>
              ) : (
                <>
                  {/* Desktop ledger */}
                  <div className="max-lg:hidden">
                    <div
                      aria-hidden="true"
                      className="grid grid-cols-[2.5rem_minmax(0,1.6fr)_minmax(115px,0.7fr)_minmax(120px,0.75fr)_minmax(120px,0.75fr)_minmax(150px,0.9fr)] items-end gap-x-5 border-b-2 border-bt-border pb-3 font-condensed text-lg font-bold text-bt-muted"
                    >
                      <span>Rank</span>
                      <span>Member</span>
                      <span className="text-right">Games</span>
                      <span className="text-right">Change</span>
                      <span className="text-right">Value</span>
                      <span className="text-right">Family share</span>
                    </div>

                    <ol className="divide-y divide-bt-border border-b-2 border-bt-border">
                      {diff.memberDeltas.map((m, rankIdx) => {
                        const streak = streaks.get(m.name);
                        const shareBarWidth = Math.max(
                          4,
                          Math.round((m.latestShare / diff.maxShare) * 100)
                        );
                        const deltaBarWidth =
                          m.gamesDelta > 0
                            ? Math.max(
                                8,
                                Math.round(
                                  (m.gamesDelta / diff.maxPositiveGamesDelta) *
                                    100
                                )
                              )
                            : 0;

                        return (
                          <li
                            key={m.name}
                            className="py-4 transition-colors duration-200 hover:bg-bt-surface"
                          >
                            <div className="grid grid-cols-[2.5rem_minmax(0,1.6fr)_minmax(115px,0.7fr)_minmax(120px,0.75fr)_minmax(120px,0.75fr)_minmax(150px,0.9fr)] items-center gap-x-5">
                              <span className="font-display text-3xl leading-none tabular-nums text-bt-muted">
                                {rankIdx + 1}
                              </span>

                              <div className="flex items-center gap-3 min-w-0">
                                <MemberFace
                                  name={m.name}
                                  avatarUrl={avatarLookup.get(
                                    m.name,
                                    m.steamId64
                                  )}
                                  className="h-10 w-10 text-base"
                                />
                                <div className="min-w-0">
                                  <p
                                    className="truncate font-condensed text-xl font-bold leading-tight text-white"
                                    title={m.name}
                                  >
                                    {m.name}
                                  </p>
                                  {streak?.kind === "buying" && (
                                    <p className="mt-0.5 flex items-center gap-1.5 font-sans text-base font-medium tabular-nums text-bt-red">
                                      <Flame
                                        className="h-4 w-4 shrink-0"
                                        aria-hidden="true"
                                      />
                                      {count(streak.count, periodUnitWord)}{" "}
                                      buying streak
                                    </p>
                                  )}
                                  {streak?.kind === "dry" &&
                                    streak.count >= 2 && (
                                      <p className="mt-0.5 flex items-center gap-1.5 font-sans text-base tabular-nums text-bt-muted">
                                        <Snowflake
                                          className="h-4 w-4 shrink-0"
                                          aria-hidden="true"
                                        />
                                        {count(streak.count, periodUnitWord)}{" "}
                                        with no buys
                                      </p>
                                    )}
                                  {streak?.kind === "dry" &&
                                    streak.count === 1 && (
                                      <p className="mt-0.5 font-sans text-base text-bt-muted">
                                        0 new this {periodUnitWord}
                                      </p>
                                    )}
                                </div>
                              </div>

                              <span className="text-right font-sans text-base tabular-nums text-bt-muted">
                                {m.prevGames.toLocaleString()} to{" "}
                                <strong className="font-semibold text-white">
                                  {m.latestGames.toLocaleString()}
                                </strong>
                              </span>

                              <span
                                className={`text-right font-condensed text-xl font-bold tabular-nums ${
                                  m.gamesDelta > 0
                                    ? "text-bt-red"
                                    : m.gamesDelta < 0
                                      ? "text-white"
                                      : "text-bt-muted"
                                }`}
                              >
                                {formatGamesDelta(m.gamesDelta)}
                              </span>

                              <span
                                className={`text-right font-condensed text-xl font-bold tabular-nums ${
                                  m.valueDelta !== 0
                                    ? "text-white"
                                    : "text-bt-muted"
                                }`}
                                title={
                                  m.gamesDelta > 0 && m.valueDelta < 0
                                    ? "Library grew, but Steam sale/store prices dropped between snapshots"
                                    : undefined
                                }
                              >
                                {formatDeltaMoney(m.valueDelta)}
                              </span>

                              <span className="text-right font-sans text-base tabular-nums text-bt-muted">
                                <strong className="font-semibold text-white">
                                  {m.latestShare.toFixed(1)}%
                                </strong>{" "}
                                <span
                                  className={
                                    m.shareDelta > 0
                                      ? "font-semibold text-bt-red"
                                      : "text-bt-muted"
                                  }
                                >
                                  ({formatShareDelta(m.shareDelta)})
                                </span>
                              </span>
                            </div>

                            {/* Dual meter: baseline share + period buy momentum */}
                            <div
                              aria-hidden="true"
                              className="relative ml-[calc(2.5rem+1.25rem)] mt-3 h-2 overflow-hidden bg-bt-elevated"
                            >
                              <div
                                className="h-full bg-bt-dim transition-[width] duration-300"
                                style={{ width: `${shareBarWidth}%` }}
                              />
                              {deltaBarWidth > 0 && (
                                <div
                                  className="absolute inset-y-0 left-0 bg-bt-red transition-[width] duration-300 [clip-path:polygon(0_0,100%_0,calc(100%_-_4px)_100%,0_100%)]"
                                  style={{ width: `${deltaBarWidth}%` }}
                                />
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  </div>

                  {/* Mobile ruled ledger */}
                  <ol className="divide-y divide-bt-border border-y-2 border-bt-border lg:hidden">
                    {diff.memberDeltas.map((m, rankIdx) => {
                      const streak = streaks.get(m.name);
                      const shareBarWidth = Math.max(
                        4,
                        Math.round((m.latestShare / diff.maxShare) * 100)
                      );
                      const deltaBarWidth =
                        m.gamesDelta > 0
                          ? Math.max(
                              8,
                              Math.round(
                                (m.gamesDelta / diff.maxPositiveGamesDelta) *
                                  100
                              )
                            )
                          : 0;

                      return (
                        <li key={m.name} className="py-4">
                          <div className="flex items-center gap-3">
                            <span className="w-6 shrink-0 font-display text-2xl leading-none tabular-nums text-bt-muted">
                              {rankIdx + 1}
                            </span>
                            <MemberFace
                              name={m.name}
                              avatarUrl={avatarLookup.get(m.name, m.steamId64)}
                              className="h-10 w-10 text-base"
                            />
                            <p className="min-w-0 flex-1 truncate font-condensed text-xl font-bold text-white">
                              {m.name}
                            </p>
                            <p
                              className={`shrink-0 font-condensed text-xl font-bold tabular-nums ${
                                m.gamesDelta > 0
                                  ? "text-bt-red"
                                  : m.gamesDelta < 0
                                    ? "text-white"
                                    : "text-bt-muted"
                              }`}
                            >
                              {formatGamesDelta(m.gamesDelta)}
                            </p>
                          </div>

                          <p className="mt-2 font-sans text-base leading-relaxed tabular-nums text-bt-muted">
                            {m.prevGames.toLocaleString()} to{" "}
                            <strong className="font-semibold text-white">
                              {m.latestGames.toLocaleString()}
                            </strong>{" "}
                            games,{" "}
                            <strong
                              className="font-semibold text-white"
                              title={
                                m.gamesDelta > 0 && m.valueDelta < 0
                                  ? "Library grew, but Steam sale/store prices dropped between snapshots"
                                  : undefined
                              }
                            >
                              {formatDeltaMoney(m.valueDelta)}
                            </strong>
                            , {m.latestShare.toFixed(1)}% share (
                            {formatShareDelta(m.shareDelta)}).
                          </p>

                          {streak?.kind === "buying" && (
                            <p className="mt-1 flex items-center gap-1.5 font-sans text-base font-medium tabular-nums text-bt-red">
                              <Flame
                                className="h-4 w-4 shrink-0"
                                aria-hidden="true"
                              />
                              {count(streak.count, periodUnitWord)} buying
                              streak
                            </p>
                          )}
                          {streak?.kind === "dry" && streak.count >= 2 && (
                            <p className="mt-1 flex items-center gap-1.5 font-sans text-base tabular-nums text-bt-muted">
                              <Snowflake
                                className="h-4 w-4 shrink-0"
                                aria-hidden="true"
                              />
                              {count(streak.count, periodUnitWord)} with no buys
                            </p>
                          )}
                          {streak?.kind === "dry" && streak.count === 1 && (
                            <p className="mt-1 font-sans text-base text-bt-muted">
                              0 new this {periodUnitWord}
                            </p>
                          )}

                          <div
                            aria-hidden="true"
                            className="relative mt-3 h-2 overflow-hidden bg-bt-elevated"
                          >
                            <div
                              className="h-full bg-bt-dim transition-[width] duration-300"
                              style={{ width: `${shareBarWidth}%` }}
                            />
                            {deltaBarWidth > 0 && (
                              <div
                                className="absolute inset-y-0 left-0 bg-bt-red transition-[width] duration-300 [clip-path:polygon(0_0,100%_0,calc(100%_-_4px)_100%,0_100%)]"
                                style={{ width: `${deltaBarWidth}%` }}
                              />
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ol>

                  {hasPriceDropNote && (
                    <p className="mt-4 font-sans text-base text-bt-muted">
                      A negative value next to new games means Steam store or
                      sale prices dropped between checkpoints.
                    </p>
                  )}
                </>
              )}
            </section>
          )}

          {/* Chronological checkpoint timeline */}
          <section aria-labelledby="timeline-title">
            <div className="mb-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
              <h3
                id="timeline-title"
                className="origin-left -rotate-1 font-display text-5xl leading-none text-white max-lg:text-4xl"
              >
                {mode === "weekly" ? "Weekly timeline" : "Monthly timeline"}
              </h3>
              <p className="font-sans text-base tabular-nums text-bt-muted">
                {count(modeSnapshots.length, "checkpoint")} saved.
              </p>
            </div>

            {modeSnapshots.length === 0 ? (
              <p className="border-l-2 border-dashed border-bt-border py-4 pl-6 font-sans text-lg text-bt-muted">
                No {mode} checkpoints yet. Click{" "}
                <strong className="font-semibold text-white">
                  {mode === "weekly" ? "Save week" : "Save month"}
                </strong>{" "}
                above to save your first starting point.
              </p>
            ) : (
              <>
                <p className="mb-5 font-sans text-base text-bt-muted">
                  {modeSnapshots.length > 1
                    ? "Select any checkpoint to compare it with the one right before it."
                    : "Save one more checkpoint to start comparing periods."}
                </p>

                <ol className="border-t-2 border-bt-border">
                  {modeSnapshots.map((snap, idx) => {
                    const isTo = snap.id === targetSnap?.id;
                    const isFrom = snap.id === baselineSnap?.id;
                    const prevOlder = modeSnapshots[idx + 1] ?? null;
                    const stepGames = prevOlder
                      ? snap.uniqueGamesCount - prevOlder.uniqueGamesCount
                      : null;
                    const sameRegionAsPrev =
                      prevOlder !== null && prevOlder.region === snap.region;
                    const stepValue =
                      prevOlder && sameRegionAsPrev
                        ? Math.round(
                            (snap.uniqueCatalogValue -
                              prevOlder.uniqueCatalogValue) *
                              100
                          ) / 100
                        : null;

                    const hasTopLine = idx > 0;
                    const hasBottomLine = idx < modeSnapshots.length - 1;
                    const topLineActive = isFrom;
                    const bottomLineActive = isTo && Boolean(baselineSnap);

                    return (
                      <li
                        key={snap.id}
                        className="relative pl-12 max-sm:pl-9"
                      >
                        {/* Vertical spine and marker node */}
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-y-0 left-2 flex w-5 flex-col items-center max-sm:left-1"
                        >
                          <span
                            className={`w-[3px] flex-1 ${
                              !hasTopLine
                                ? "bg-transparent"
                                : topLineActive
                                  ? "bg-bt-red"
                                  : "bg-bt-border"
                            }`}
                          />
                          <span
                            className={
                              isTo
                                ? "h-4 w-4 shrink-0 bg-bt-red"
                                : isFrom
                                  ? "h-4 w-4 shrink-0 border-2 border-bt-red bg-bt-bg"
                                  : "h-3 w-3 shrink-0 bg-bt-dim"
                            }
                          />
                          <span
                            className={`w-[3px] flex-1 ${
                              !hasBottomLine
                                ? "bg-transparent"
                                : bottomLineActive
                                  ? "bg-bt-red"
                                  : "bg-bt-border"
                            }`}
                          />
                        </span>

                        <button
                          type="button"
                          onClick={() => setSelectedToId(snap.id)}
                          aria-pressed={isTo}
                          className={`group w-full min-h-14 cursor-pointer border-b border-l-4 border-b-bt-border px-5 py-5 text-left transition-colors duration-200 max-sm:px-3.5 max-sm:py-4 ${FOCUS_RING} ${
                            isTo
                              ? "border-l-bt-red bg-bt-surface"
                              : isFrom
                                ? "border-l-bt-muted bg-bt-surface"
                                : "border-l-transparent hover:border-l-bt-border hover:bg-bt-surface"
                          }`}
                        >
                          <span className="grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.5fr)_minmax(130px,0.9fr)_minmax(140px,0.9fr)_minmax(120px,0.75fr)] lg:items-center">
                            <span className="block min-w-0">
                              <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                <span className="font-display text-3xl leading-none text-white">
                                  {formatPeriodLabel(snap.snapshotMonth, {
                                    includeYear: true,
                                  })}
                                </span>
                                {isTo && (
                                  <span className="bg-bt-red px-2.5 py-0.5 font-condensed text-base font-bold leading-snug text-bt-on-accent">
                                    {modeSnapshots.length > 1
                                      ? "Comparing"
                                      : "Starting point"}
                                  </span>
                                )}
                                {isFrom && (
                                  <span className="border border-bt-red px-2.5 py-0.5 font-condensed text-base font-bold leading-snug text-bt-red">
                                    Previous
                                  </span>
                                )}
                              </span>
                              <span className="mt-1 block font-sans text-base tabular-nums text-bt-muted">
                                {snap.snapshotMonth}
                              </span>
                            </span>

                            <span className="block">
                              {stepGames !== null ? (
                                <>
                                  <span
                                    className={`block font-condensed text-xl font-bold tabular-nums ${
                                      stepGames > 0
                                        ? "text-bt-red"
                                        : stepGames < 0
                                          ? "text-white"
                                          : "text-bt-muted"
                                    }`}
                                  >
                                    {formatGamesDelta(stepGames)}
                                  </span>
                                  <span className="block font-sans text-base tabular-nums text-bt-muted">
                                    {stepValue !== null
                                      ? formatDeltaMoney(stepValue, snap.region)
                                      : "Region changed"}
                                  </span>
                                </>
                              ) : (
                                <span className="block font-sans text-base text-bt-muted">
                                  Starting checkpoint
                                </span>
                              )}
                            </span>

                            <span className="block">
                              <span className="block font-condensed text-xl font-bold tabular-nums text-white">
                                {count(snap.uniqueGamesCount, "game")}
                              </span>
                              <span className="block font-sans text-base tabular-nums text-bt-muted">
                                {formatAbsMoney(
                                  snap.uniqueCatalogValue,
                                  snap.region
                                )}
                              </span>
                            </span>

                            <span className="block lg:text-right">
                              <span className="block font-sans text-base tabular-nums text-bt-muted">
                                {count(snap.memberBreakdown.length, "member")}
                              </span>
                              <span className="block font-sans text-base text-bt-muted">
                                {snap.region.toUpperCase()} prices
                              </span>
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}
