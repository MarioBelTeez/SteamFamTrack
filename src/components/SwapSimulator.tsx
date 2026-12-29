"use client";

import { useMemo, useState } from "react";
import type { DragEvent, KeyboardEvent } from "react";
import {
  ArrowRightLeft,
  GripVertical,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { MemberFace } from "@/components/FairShareWall";
import {
  computeSlotCooldown,
  findBestSwapPair,
  simulateRosterChange,
  splitIntoTwoFamilies,
} from "@/lib/analyzer";
import {
  MemberLibrary,
  SteamRegion,
  STEAM_REGIONS,
  TwoFamilySplitMode,
} from "@/lib/types";

interface SwapSimulatorProps {
  activeLibraries: MemberLibrary[];
  waitlistLibraries: MemberLibrary[];
  region: SteamRegion;
  includeExcluded: boolean;
}

type RosterSide = "active" | "waitlist";

interface DragPayload {
  side: RosterSide;
  id: string;
}

const HATCH =
  "repeating-linear-gradient(-52deg, rgb(var(--bt-accent-rgb) / 0.78) 0 4px, transparent 4px 10px)";

const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red";

const count = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString()} ${n === 1 ? one : many}`;

const SPLIT_OPTIONS: ReadonlyArray<{
  id: TwoFamilySplitMode;
  label: string;
  summary: string;
}> = [
  {
    id: "equal-games",
    label: "Equal games",
    summary:
      "Balanced so both families end up with almost the same number of unique games.",
  },
  {
    id: "equal-value",
    label: "Equal value",
    summary:
      "Balanced so both families hold almost the same total store value.",
  },
  {
    id: "stacked-main",
    label: "Stacked main + B-team",
    summary:
      "Packs the biggest libraries into Family A and groups everyone else into Family B.",
  },
];

export function SwapSimulator({
  activeLibraries,
  waitlistLibraries,
  region,
  includeExcluded,
}: SwapSimulatorProps) {
  const [splitMode, setSplitMode] = useState<TwoFamilySplitMode>("equal-games");
  const [customActiveIds, setCustomActiveIds] = useState<string[] | null>(null);
  const [dragSource, setDragSource] = useState<DragPayload | null>(null);
  const [dragOverTarget, setDragOverTarget] = useState<DragPayload | null>(
    null
  );

  const sym = STEAM_REGIONS[region].symbol;

  const allPool = useMemo(
    () => [...activeLibraries, ...waitlistLibraries],
    [activeLibraries, waitlistLibraries]
  );

  const libraryById = useMemo(() => {
    const map = new Map<string, MemberLibrary>();
    for (const lib of allPool) {
      map.set(lib.member.id, lib);
    }
    return map;
  }, [allPool]);

  const activeSlotsBase = useMemo(
    () => activeLibraries.slice(0, 6),
    [activeLibraries]
  );

  const originalActiveIdSet = useMemo(
    () => new Set(activeLibraries.map((l) => l.member.id)),
    [activeLibraries]
  );

  const formatMoney = (val: number) => {
    const sign = val > 0 ? "+" : val < 0 ? "-" : "";
    const abs = Math.abs(val);
    if (region === "jp") {
      return `${sign}${sym}${Math.round(abs).toLocaleString()}`;
    }
    return `${sign}${sym}${abs.toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };

  const formatAbsMoney = (val: number) => {
    const abs = Math.abs(val);
    if (region === "jp") {
      return `${sym}${Math.round(abs).toLocaleString()}`;
    }
    return `${sym}${abs.toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };

  // Drop cents on large or whole amounts in headlines and tight spots.
  const shortMoney = (val: number) => {
    const abs = Math.abs(val);
    if (region === "jp" || abs >= 100 || Number.isInteger(abs)) {
      return `${sym}${Math.round(abs).toLocaleString()}`;
    }
    return formatAbsMoney(abs);
  };

  const libraryStats = useMemo(() => {
    const map = new Map<string, { gamesCount: number; rawValue: number }>();
    for (const lib of allPool) {
      const eligible = lib.games.filter(
        (g) => includeExcluded || !g.familySharingExcluded
      );
      const rawValue =
        Math.round(eligible.reduce((sum, g) => sum + g.rawPrice, 0) * 100) /
        100;
      map.set(lib.member.id, { gamesCount: eligible.length, rawValue });
    }
    return map;
  }, [allPool, includeExcluded]);

  const cooldownByMemberId = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeSlotCooldown>>();
    for (const lib of activeLibraries) {
      map.set(lib.member.id, computeSlotCooldown(lib.member.joinDate));
    }
    return map;
  }, [activeLibraries]);

  const bestDefaultPair = useMemo(
    () =>
      findBestSwapPair(activeLibraries, waitlistLibraries, includeExcluded),
    [activeLibraries, waitlistLibraries, includeExcluded]
  );

  // Resolve current simulated active IDs (defaults to best 1-for-1 swap when waitlist exists).
  const resolvedSimActiveIds = useMemo(() => {
    if (customActiveIds !== null) {
      const valid = customActiveIds.filter((id) => libraryById.has(id));
      if (valid.length > 0 || customActiveIds.length === 0) {
        return valid.slice(0, 6);
      }
    }

    const base = activeSlotsBase.map((l) => l.member.id);
    if (bestDefaultPair) {
      return base.map((id) =>
        id === bestDefaultPair.removeId ? bestDefaultPair.addId : id
      );
    }
    return base;
  }, [customActiveIds, libraryById, activeSlotsBase, bestDefaultPair]);

  const simActiveIdSet = useMemo(
    () => new Set(resolvedSimActiveIds),
    [resolvedSimActiveIds]
  );

  const displayedActive = useMemo(
    () =>
      resolvedSimActiveIds
        .map((id) => libraryById.get(id))
        .filter((l): l is MemberLibrary => Boolean(l)),
    [resolvedSimActiveIds, libraryById]
  );

  const displayedWaitlist = useMemo(
    () => allPool.filter((l) => !simActiveIdSet.has(l.member.id)).slice(0, 6),
    [allPool, simActiveIdSet]
  );

  const simulation = useMemo(
    () =>
      simulateRosterChange(
        activeLibraries,
        displayedActive,
        region,
        includeExcluded
      ),
    [activeLibraries, displayedActive, region, includeExcluded]
  );

  const twoFamilySplit = useMemo(
    () => splitIntoTwoFamilies(allPool, splitMode, includeExcluded),
    [allPool, splitMode, includeExcluded]
  );

  const removedIdSet = useMemo(
    () => new Set(simulation.removedMembers.map((m) => m.memberId)),
    [simulation.removedMembers]
  );

  const addedIdSet = useMemo(
    () => new Set(simulation.addedMembers.map((m) => m.memberId)),
    [simulation.addedMembers]
  );

  const lockedRemovedMembers = useMemo(
    () => simulation.removedMembers.filter((m) => !m.cooldown.isSlotUnlocked),
    [simulation.removedMembers]
  );

  const bestPairIdSet = useMemo(() => {
    if (!bestDefaultPair) return null;
    return new Set(
      activeSlotsBase.map((l) =>
        l.member.id === bestDefaultPair.removeId
          ? bestDefaultPair.addId
          : l.member.id
      )
    );
  }, [bestDefaultPair, activeSlotsBase]);

  const isBestPairActive =
    bestPairIdSet !== null &&
    resolvedSimActiveIds.length === bestPairIdSet.size &&
    resolvedSimActiveIds.every((id) => bestPairIdSet.has(id));

  if (allPool.length < 2) {
    return (
      <section
        aria-labelledby="swap-empty-title"
        className="border-l-4 border-bt-red bg-bt-surface px-8 py-10 max-lg:px-5 max-lg:py-8"
      >
        <ArrowRightLeft className="h-8 w-8 text-bt-red" aria-hidden="true" />
        <h3
          id="swap-empty-title"
          className="mt-4 origin-left -rotate-1 font-display text-5xl leading-none text-white max-lg:text-4xl"
        >
          Need at least 2 members to simulate
        </h3>
        <p className="mt-3 max-w-[54ch] font-sans text-lg leading-relaxed text-bt-muted">
          Add friends to your family or waitlist via &ldquo;Edit Members&rdquo;
          to test member swaps or split everyone into two balanced families.
        </p>
      </section>
    );
  }

  const moveMemberToSide = (
    memberId: string,
    targetSide: RosterSide,
    swapWithTargetId?: string
  ) => {
    const current = [...resolvedSimActiveIds];
    if (targetSide === "active") {
      if (current.includes(memberId)) return;
      if (swapWithTargetId && current.includes(swapWithTargetId)) {
        setCustomActiveIds(
          current.map((id) => (id === swapWithTargetId ? memberId : id))
        );
      } else if (current.length < 6) {
        setCustomActiveIds([...current, memberId]);
      } else {
        // Full 6/6 and dropped on generic active zone: replace last slot
        setCustomActiveIds([...current.slice(0, 5), memberId]);
      }
    } else {
      if (!current.includes(memberId)) return;
      const next = current.filter((id) => id !== memberId);
      if (
        swapWithTargetId &&
        !next.includes(swapWithTargetId) &&
        next.length < 6
      ) {
        next.push(swapWithTargetId);
      }
      setCustomActiveIds(next);
    }
  };

  const resetToCurrent = () => {
    setCustomActiveIds(activeSlotsBase.map((l) => l.member.id));
  };

  const handleHeroLeaveChange = (nextLeaveId: string) => {
    const currentJoinId = simulation.addedMembers[0]?.memberId ?? "";
    const base = activeSlotsBase.map((l) => l.member.id);
    if (!nextLeaveId) {
      if (currentJoinId && base.length < 6) {
        setCustomActiveIds([...base, currentJoinId]);
      } else {
        setCustomActiveIds(base);
      }
    } else if (currentJoinId) {
      setCustomActiveIds(
        base.map((id) => (id === nextLeaveId ? currentJoinId : id))
      );
    } else {
      setCustomActiveIds(base.filter((id) => id !== nextLeaveId));
    }
  };

  const handleHeroJoinChange = (nextJoinId: string) => {
    const currentLeaveId = simulation.removedMembers[0]?.memberId ?? "";
    const base = activeSlotsBase.map((l) => l.member.id);
    if (!nextJoinId) {
      if (currentLeaveId) {
        setCustomActiveIds(base.filter((id) => id !== currentLeaveId));
      } else {
        setCustomActiveIds(base);
      }
    } else if (currentLeaveId) {
      setCustomActiveIds(
        base.map((id) => (id === currentLeaveId ? nextJoinId : id))
      );
    } else if (base.length < 6) {
      setCustomActiveIds([...base, nextJoinId]);
    } else {
      const fallbackLeaveId =
        bestDefaultPair?.removeId ?? base[base.length - 1];
      setCustomActiveIds(
        base.map((id) => (id === fallbackLeaveId ? nextJoinId : id))
      );
    }
  };

  const handleDragStart = (
    side: RosterSide,
    id: string,
    e: DragEvent<HTMLDivElement>
  ) => {
    const payload: DragPayload = { side, id };
    setDragSource(payload);
    setDragOverTarget(null);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", id);
    e.dataTransfer.setData("application/json", JSON.stringify(payload));
  };

  const handleDragOver = (
    targetSide: RosterSide,
    targetId: string,
    e: DragEvent<HTMLDivElement>
  ) => {
    if (!dragSource || dragSource.side === targetSide) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (
      dragOverTarget?.side !== targetSide ||
      dragOverTarget?.id !== targetId
    ) {
      setDragOverTarget({ side: targetSide, id: targetId });
    }
  };

  const handleDragLeave = (
    targetSide: RosterSide,
    targetId: string,
    e: DragEvent<HTMLDivElement>
  ) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      if (
        dragOverTarget?.side === targetSide &&
        dragOverTarget?.id === targetId
      ) {
        setDragOverTarget(null);
      }
    }
  };

  const handleDrop = (
    targetSide: RosterSide,
    targetId: string,
    e: DragEvent<HTMLDivElement>
  ) => {
    e.preventDefault();
    let source = dragSource;
    if (!source) {
      try {
        const raw = e.dataTransfer.getData("application/json");
        if (raw) source = JSON.parse(raw) as DragPayload;
      } catch {
        source = null;
      }
    }

    if (source && source.side !== targetSide) {
      const isEmptyTarget = targetId.startsWith("__empty__");
      moveMemberToSide(
        source.id,
        targetSide,
        isEmptyTarget ? undefined : targetId
      );
    }

    setDragSource(null);
    setDragOverTarget(null);
  };

  const handleDragEnd = () => {
    setDragSource(null);
    setDragOverTarget(null);
  };

  const handleCardSelect = (side: RosterSide, id: string) => {
    moveMemberToSide(id, side === "active" ? "waitlist" : "active");
  };

  const handleCardKeyDown = (
    side: RosterSide,
    id: string,
    e: KeyboardEvent<HTMLDivElement>
  ) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      handleCardSelect(side, id);
    }
  };

  const hasStagedChanges =
    simulation.removedMembers.length > 0 || simulation.addedMembers.length > 0;
  const isSingleTrade =
    simulation.removedMembers.length <= 1 &&
    simulation.addedMembers.length <= 1;

  const leavingLibs = simulation.removedMembers
    .map((m) => libraryById.get(m.memberId))
    .filter((l): l is MemberLibrary => Boolean(l));

  const joiningLibs = simulation.addedMembers
    .map((m) => libraryById.get(m.memberId))
    .filter((l): l is MemberLibrary => Boolean(l));

  const verdictTitle = !hasStagedChanges
    ? waitlistLibraries.length > 0
      ? "Pick a trade below"
      : "Test who leaves"
    : simulation.uniqueGamesDelta > 0
      ? `You gain ${count(simulation.uniqueGamesDelta, "game")}`
      : simulation.uniqueGamesDelta < 0
        ? `You lose ${count(Math.abs(simulation.uniqueGamesDelta), "game")}`
        : simulation.uniqueValueDelta > 0.005
          ? `Worth ${shortMoney(simulation.uniqueValueDelta)} more`
          : simulation.uniqueValueDelta < -0.005
            ? `Worth ${shortMoney(Math.abs(simulation.uniqueValueDelta))} less`
            : "Same library size";

  const valueVerdictLine = !hasStagedChanges
    ? `Your family holds ${count(simulation.beforeUniqueGames, "unique game")} worth ${formatAbsMoney(simulation.beforeUniqueValue)} in ${region.toUpperCase()} ${sym}.`
    : Math.abs(simulation.uniqueValueDelta) < 0.005
      ? `From ${simulation.beforeUniqueGames.toLocaleString()} to ${simulation.afterUniqueGames.toLocaleString()} unique games. Store value stays ${formatAbsMoney(simulation.afterUniqueValue)} in ${region.toUpperCase()} ${sym}.`
      : `From ${simulation.beforeUniqueGames.toLocaleString()} to ${simulation.afterUniqueGames.toLocaleString()} unique games, ${formatMoney(simulation.uniqueValueDelta)} in store value (${formatAbsMoney(simulation.beforeUniqueValue)} to ${formatAbsMoney(simulation.afterUniqueValue)} in ${region.toUpperCase()} ${sym}).`;

  const maxLockDays =
    lockedRemovedMembers.length > 0
      ? Math.max(
          ...lockedRemovedMembers.map((m) => m.cooldown.daysUntilUnlock ?? 0)
        )
      : 0;

  const maxSharePct = Math.max(
    25,
    ...simulation.shareDeltas.map((d) => Math.max(d.beforePct, d.afterPct))
  );

  const activeSplitOption =
    SPLIT_OPTIONS.find((opt) => opt.id === splitMode) ?? SPLIT_OPTIONS[0];

  const renderHeroPlinth = (
    role: "leaving" | "joining",
    libs: MemberLibrary[]
  ) => {
    const isLeaving = role === "leaving";
    const selectId = isLeaving ? "hero-leave-select" : "hero-join-select";
    const selectValue = isLeaving
      ? (simulation.removedMembers[0]?.memberId ?? "")
      : (simulation.addedMembers[0]?.memberId ?? "");
    const selectChoices = isLeaving ? activeSlotsBase : waitlistLibraries;
    const single = libs.length === 1 ? libs[0] : null;
    const singleStats = single
      ? (libraryStats.get(single.member.id) ?? {
          gamesCount: single.games.length,
          rawValue: 0,
        })
      : null;
    const singleCooldown =
      isLeaving && single ? cooldownByMemberId.get(single.member.id) : undefined;

    return (
      <div
        className={`flex min-w-0 flex-col justify-between border-t-4 bg-bt-bg p-6 shadow-[12px_12px_0_rgb(0_0_0_/_0.35)] max-lg:p-5 lg:-rotate-1 ${
          isLeaving ? "border-bt-border" : "border-bt-ink"
        }`}
      >
        <div>
          <p
            className={`font-condensed text-lg font-bold ${
              isLeaving ? "text-bt-muted" : "text-white"
            }`}
          >
            {isLeaving ? "Leaves the family" : "Joins the family"}
          </p>

          {single && singleStats ? (
            <div className="mt-4 flex items-center gap-4 min-w-0">
              <MemberFace
                name={single.member.name}
                avatarUrl={single.avatarUrl}
                className="h-16 w-16 text-3xl xl:h-20 xl:w-20"
              />
              <div className="min-w-0">
                <p className="truncate font-display text-4xl leading-none text-white max-lg:text-3xl">
                  {single.member.name}
                </p>
                <p className="mt-1.5 font-sans text-base tabular-nums text-bt-muted">
                  {count(singleStats.gamesCount, "game")},{" "}
                  {shortMoney(singleStats.rawValue)}
                </p>
                {singleCooldown && !singleCooldown.isSlotUnlocked && (
                  <p className="mt-1 font-condensed text-base font-bold tabular-nums text-bt-red">
                    Seat locked for{" "}
                    {count(singleCooldown.daysUntilUnlock ?? 0, "day")}
                  </p>
                )}
              </div>
            </div>
          ) : libs.length > 1 ? (
            <div className="mt-4 min-w-0">
              <div className="flex flex-wrap gap-2">
                {libs.map((lib) => (
                  <MemberFace
                    key={lib.member.id}
                    name={lib.member.name}
                    avatarUrl={lib.avatarUrl}
                    className="h-12 w-12 text-xl"
                  />
                ))}
              </div>
              <p className="mt-3 font-display text-3xl leading-none text-white">
                {count(libs.length, "member")} {isLeaving ? "leaving" : "joining"}
              </p>
              <p className="mt-1.5 break-words font-sans text-base text-bt-muted">
                {libs.map((l) => l.member.name).join(", ")}
              </p>
            </div>
          ) : (
            <div className="mt-4 min-w-0">
              <p className="font-display text-4xl leading-none text-white max-lg:text-3xl">
                {isLeaving ? "Nobody leaving" : "Nobody joining"}
              </p>
              <p className="mt-1.5 font-sans text-base text-bt-muted">
                {isLeaving
                  ? activeSlotsBase.length < 6
                    ? "Your family has an open seat."
                    : "Pick someone below to test a trade."
                  : waitlistLibraries.length === 0
                    ? 'Add waitlist friends via "Edit Members" to swap someone in.'
                    : "Pick someone from the waitlist."}
              </p>
            </div>
          )}
        </div>

        <div className="mt-5 border-t border-bt-border pt-4">
          {isSingleTrade && selectChoices.length > 0 ? (
            <div className="min-w-0">
              <label
                htmlFor={selectId}
                className="block font-sans text-base text-bt-muted"
              >
                {isLeaving ? "Pick who leaves" : "Pick who joins"}
              </label>
              <select
                id={selectId}
                value={selectValue}
                onChange={(e) =>
                  isLeaving
                    ? handleHeroLeaveChange(e.target.value)
                    : handleHeroJoinChange(e.target.value)
                }
                className={`mt-2 min-h-11 w-full min-w-0 max-w-full cursor-pointer border-2 border-bt-border bg-bt-surface px-3 py-2 font-condensed text-lg font-bold text-white transition-colors hover:border-bt-red ${focusRing}`}
              >
                <option value="" className="bg-bt-surface text-white">
                  {isLeaving
                    ? activeSlotsBase.length < 6
                      ? "Nobody (use open seat)"
                      : "Nobody leaving"
                    : "Nobody joining"}
                </option>
                {selectChoices.map((lib) => {
                  const st = libraryStats.get(lib.member.id) ?? {
                    gamesCount: lib.games.length,
                    rawValue: 0,
                  };
                  return (
                    <option
                      key={lib.member.id}
                      value={lib.member.id}
                      className="bg-bt-surface text-white"
                    >
                      {lib.member.name} ({count(st.gamesCount, "game")},{" "}
                      {shortMoney(st.rawValue)})
                    </option>
                  );
                })}
              </select>
            </div>
          ) : !isSingleTrade ? (
            <p className="font-sans text-base text-bt-muted">
              Multi-member trade staged. Drag or click cards below to change it.
            </p>
          ) : (
            <p className="font-sans text-base text-bt-muted">
              {isLeaving
                ? "No active members loaded yet."
                : "No waitlist friends loaded yet."}
            </p>
          )}
        </div>
      </div>
    );
  };

  const renderRosterColumn = (
    side: RosterSide,
    libs: MemberLibrary[],
    heading: string,
    emptyLabel: string
  ) => {
    const isActiveSide = side === "active";

    return (
      <div className="min-w-0">
        <div
          className={`flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b-4 pb-3 ${
            isActiveSide ? "border-bt-red" : "border-bt-border"
          }`}
        >
          <h4 className="font-display text-4xl leading-none text-white">
            {heading}
          </h4>
          <span className="font-condensed text-xl font-bold tabular-nums text-bt-muted">
            {libs.length} of 6 seats
          </span>
        </div>

        <p className="mt-3 font-sans text-base text-bt-muted">
          <span className="max-lg:hidden">
            Drag between lists or click a member to move them.
          </span>
          <span className="lg:hidden">Tap a member to move them across.</span>
        </p>

        <div className="mt-4 space-y-2.5">
          {libs.map((lib) => {
            const memberId = lib.member.id;
            const isNewlyAdded =
              isActiveSide && !originalActiveIdSet.has(memberId);
            const isNewlyRemoved =
              !isActiveSide && originalActiveIdSet.has(memberId);
            const isDragging =
              dragSource?.side === side && dragSource?.id === memberId;
            const isValidDrop = dragSource !== null && dragSource.side !== side;
            const isDropHovered =
              dragOverTarget?.side === side && dragOverTarget?.id === memberId;

            const stats = libraryStats.get(memberId) ?? {
              gamesCount: lib.games.length,
              rawValue: 0,
            };
            const cooldown = cooldownByMemberId.get(memberId);

            const rowClass = isDropHovered
              ? "border-l-bt-red bg-bt-elevated outline-2 outline-bt-red"
              : isNewlyRemoved
                ? "border-l-bt-red bg-bt-surface hover:bg-bt-elevated"
                : isNewlyAdded
                  ? "border-l-bt-ink bg-bt-elevated hover:border-l-bt-red"
                  : isValidDrop
                    ? "border-l-bt-red bg-bt-surface"
                    : "border-l-bt-border bg-bt-surface hover:border-l-bt-red hover:bg-bt-elevated";

            return (
              <div
                key={memberId}
                role="button"
                tabIndex={0}
                draggable
                aria-label={`${lib.member.name}, ${count(stats.gamesCount, "game")}, ${formatAbsMoney(stats.rawValue)}. ${
                  isActiveSide
                    ? "Move to waitlist"
                    : "Move into the active family"
                }`}
                onClick={() => handleCardSelect(side, memberId)}
                onKeyDown={(e) => handleCardKeyDown(side, memberId, e)}
                onDragStart={(e) => handleDragStart(side, memberId, e)}
                onDragOver={(e) => handleDragOver(side, memberId, e)}
                onDragLeave={(e) => handleDragLeave(side, memberId, e)}
                onDrop={(e) => handleDrop(side, memberId, e)}
                onDragEnd={handleDragEnd}
                className={`flex min-h-[70px] cursor-grab items-center justify-between gap-3 border border-bt-border border-l-4 px-4 py-3 select-none transition-[background-color,border-color,opacity,transform] duration-200 active:cursor-grabbing ${rowClass} ${focusRing} ${
                  isDragging ? "scale-[0.99] opacity-45" : ""
                }`}
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <GripVertical
                    aria-hidden="true"
                    className="h-5 w-5 shrink-0 text-bt-muted max-lg:hidden"
                  />
                  <MemberFace
                    name={lib.member.name}
                    avatarUrl={lib.avatarUrl}
                    className="h-11 w-11 text-lg"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <span className="max-w-full truncate font-condensed text-xl font-bold leading-tight text-white">
                        {lib.member.name}
                      </span>
                      {isNewlyAdded && (
                        <span className="bg-bt-ink px-2 py-0.5 font-condensed text-base font-bold leading-none text-bt-bg">
                          Joining
                        </span>
                      )}
                      {isNewlyRemoved && (
                        <span className="bg-bt-red px-2 py-0.5 font-condensed text-base font-bold leading-none text-bt-on-accent">
                          Leaving
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 font-sans text-base tabular-nums text-bt-muted">
                      {count(stats.gamesCount, "game")}
                      {cooldown && !cooldown.isSlotUnlocked && (
                        <span className="ml-2.5 font-semibold text-bt-red">
                          Locked {count(cooldown.daysUntilUnlock ?? 0, "day")}
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                <span className="shrink-0 font-condensed text-xl font-bold tabular-nums text-white">
                  {formatAbsMoney(stats.rawValue)}
                </span>
              </div>
            );
          })}

          {libs.length < 6 &&
            (() => {
              const openCount = 6 - libs.length;
              const emptyTargetId = `__empty__${side}`;
              const isEmptyHovered =
                dragOverTarget?.side === side &&
                dragOverTarget?.id === emptyTargetId;
              return (
                <div
                  key={emptyTargetId}
                  onDragOver={(e) => handleDragOver(side, emptyTargetId, e)}
                  onDragLeave={(e) => handleDragLeave(side, emptyTargetId, e)}
                  onDrop={(e) => handleDrop(side, emptyTargetId, e)}
                  className={`flex min-h-16 items-center justify-between gap-3 border border-dashed px-4 py-4 transition-colors duration-200 ${
                    isEmptyHovered
                      ? "border-bt-red bg-bt-elevated text-white"
                      : "border-bt-border bg-bt-bg text-bt-muted"
                  }`}
                >
                  <span className="font-condensed text-lg font-bold">
                    {isEmptyHovered
                      ? "Drop to move here"
                      : `${count(openCount, emptyLabel)}`}
                  </span>
                </div>
              );
            })()}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-16 max-lg:space-y-12">
      {/* 1. HERO: The trade itself (who leaves, who joins, and the verdict in huge words). */}
      <section
        aria-labelledby="swap-verdict-title"
        className="relative isolate overflow-x-clip"
      >
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-bt-red [clip-path:polygon(0_0,100%_0,100%_calc(100%_-_44px),0_100%)] max-lg:[clip-path:polygon(0_0,100%_0,100%_calc(100%_-_20px),0_100%)]"
        />
        <div className="px-10 pb-20 pt-12 max-lg:px-5 max-lg:pb-14 max-lg:pt-8">
          <div aria-live="polite">
            <h3
              id="swap-verdict-title"
              className="origin-left -rotate-2 text-balance break-words font-display text-[clamp(3.25rem,6.6vw,8rem)] leading-[0.88] text-bt-on-accent"
            >
              {verdictTitle}
            </h3>
            <p className="mt-5 max-w-[60ch] font-sans text-xl leading-snug text-bt-on-accent tabular-nums max-lg:mt-4 max-lg:text-lg">
              {valueVerdictLine}
            </p>
          </div>

          <div className="mt-9 grid items-stretch gap-5 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] max-lg:mt-6">
            {renderHeroPlinth("leaving", leavingLibs)}

            <div
              aria-hidden="true"
              className="flex items-center justify-center px-1 max-lg:py-1"
            >
              <span className="inline-flex h-14 w-14 -rotate-3 items-center justify-center bg-bt-bg text-bt-red shadow-[6px_6px_0_rgb(0_0_0_/_0.35)]">
                <ArrowRightLeft className="h-7 w-7" />
              </span>
            </div>

            {renderHeroPlinth("joining", joiningLibs)}
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3 max-lg:mt-6">
            {bestDefaultPair && !isBestPairActive ? (
              <>
                <button
                  type="button"
                  onClick={() => setCustomActiveIds(null)}
                  className="inline-flex min-h-13 cursor-pointer items-center bg-bt-bg px-8 py-3 font-condensed text-xl font-bold text-white transition-transform duration-200 [clip-path:polygon(12px_0,100%_0,calc(100%_-_12px)_100%,0_100%)] hover:-translate-y-0.5 focus-visible:underline focus-visible:decoration-2 focus-visible:underline-offset-4"
                >
                  Use the best one-for-one swap
                </button>
                {hasStagedChanges && (
                  <button
                    type="button"
                    onClick={resetToCurrent}
                    className="inline-flex min-h-11 cursor-pointer items-center font-condensed text-xl font-bold text-bt-on-accent underline decoration-2 underline-offset-4 transition-opacity duration-200 hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-on-accent"
                  >
                    Reset to current family
                  </button>
                )}
              </>
            ) : hasStagedChanges ? (
              <>
                <button
                  type="button"
                  onClick={resetToCurrent}
                  className="inline-flex min-h-13 cursor-pointer items-center bg-bt-bg px-8 py-3 font-condensed text-xl font-bold text-white transition-transform duration-200 [clip-path:polygon(12px_0,100%_0,calc(100%_-_12px)_100%,0_100%)] hover:-translate-y-0.5 focus-visible:underline focus-visible:decoration-2 focus-visible:underline-offset-4"
                >
                  Reset to current family
                </button>
                {isBestPairActive && (
                  <span className="font-sans text-lg font-medium text-bt-on-accent">
                    Showing the strongest one-for-one swap for your library.
                  </span>
                )}
              </>
            ) : null}
          </div>
        </div>
      </section>

      {/* 2. SEAT COOLDOWN CHECK */}
      <section aria-labelledby="cooldown-title">
        {lockedRemovedMembers.length === 0 ? (
          <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-3 border-y-2 border-bt-border py-6">
            <div className="flex items-start gap-3.5 min-w-0">
              <ShieldCheck
                aria-hidden="true"
                className="mt-1 h-6 w-6 shrink-0 text-white"
              />
              <div className="min-w-0">
                <h3
                  id="cooldown-title"
                  className="font-display text-4xl leading-none text-white max-lg:text-3xl"
                >
                  {simulation.removedMembers.length === 0
                    ? "No active members removed yet"
                    : "Every seat is free to change"}
                </h3>
                <p className="mt-2 font-sans text-lg text-bt-muted">
                  {simulation.removedMembers.length === 0
                    ? "Pick a trade above or drag people between lists below."
                    : "Everyone leaving has cleared Steam's 1-year seat cooldown."}
                </p>
              </div>
            </div>
            <p className="shrink-0 font-condensed text-xl font-bold tabular-nums text-white">
              No seat gets locked
            </p>
          </div>
        ) : (
          <div className="grid gap-x-10 gap-y-5 border-l-8 border-bt-red bg-bt-surface px-8 py-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] max-lg:px-5 max-lg:py-6">
            <div className="min-w-0">
              <div className="flex items-center gap-2.5 text-bt-red">
                <ShieldAlert aria-hidden="true" className="h-6 w-6 shrink-0" />
                <span className="font-condensed text-xl font-bold">
                  1-year seat cooldown
                </span>
              </div>
              <h3
                id="cooldown-title"
                className="mt-2 origin-left -rotate-1 font-display text-5xl leading-none tabular-nums text-bt-red max-lg:text-4xl"
              >
                {count(maxLockDays, "day")} locked
              </h3>
              <p className="mt-2 font-sans text-lg text-white">
                {count(lockedRemovedMembers.length, "seat")} cannot be refilled
                yet.
              </p>
            </div>
            <ul className="space-y-3 self-center font-sans text-lg leading-relaxed text-bt-muted">
              {lockedRemovedMembers.map((m) => (
                <li key={m.memberId}>
                  <strong className="font-semibold text-white">{m.name}</strong>{" "}
                  joined{" "}
                  <span className="tabular-nums text-white">
                    {m.cooldown.joinDate}
                  </span>
                  , locking that seat until{" "}
                  <strong className="font-semibold tabular-nums text-white">
                    {m.cooldown.slotUnlockDate}
                  </strong>{" "}
                  (
                  <strong className="font-semibold tabular-nums text-bt-red">
                    {count(m.cooldown.daysUntilUnlock ?? 0, "day")} left
                  </strong>
                  ).
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* 3. MULTI-MEMBER ROSTER BUILDER */}
      <section aria-labelledby="roster-trade-title">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-x-8 gap-y-4 max-lg:mb-6">
          <div className="min-w-0">
            <h3
              id="roster-trade-title"
              className="origin-left -rotate-1 font-display text-5xl leading-none text-white max-lg:text-4xl"
            >
              Build a multi-member trade
            </h3>
            <p className="mt-2 font-sans text-lg text-bt-muted tabular-nums">
              Trying out:{" "}
              <strong className="font-semibold text-bt-red">
                {simulation.removedMembers.length} leaving
              </strong>
              ,{" "}
              <strong className="font-semibold text-white">
                {simulation.addedMembers.length} joining
              </strong>
              .
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {bestDefaultPair && (
              <button
                type="button"
                aria-pressed={isBestPairActive}
                onClick={() => setCustomActiveIds(null)}
                className={`inline-flex min-h-11 cursor-pointer items-center border px-4 py-2 font-condensed text-lg font-bold transition-colors duration-200 ${focusRing} ${
                  isBestPairActive
                    ? "border-bt-red bg-bt-elevated text-white"
                    : "border-bt-border bg-bt-surface text-bt-muted hover:border-bt-red hover:text-white"
                }`}
              >
                Best one-for-one
              </button>
            )}
            <button
              type="button"
              onClick={resetToCurrent}
              className={`inline-flex min-h-11 cursor-pointer items-center border border-bt-border bg-bt-surface px-4 py-2 font-condensed text-lg font-bold text-bt-muted transition-colors duration-200 hover:border-bt-red hover:text-white ${focusRing}`}
            >
              Reset
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-10 lg:grid-cols-2 max-lg:gap-8">
          {renderRosterColumn(
            "active",
            displayedActive,
            "In the family",
            "open family seat"
          )}
          {renderRosterColumn(
            "waitlist",
            displayedWaitlist,
            "Waitlist",
            "open waitlist spot"
          )}
        </div>
      </section>

      {/* 4. SHARE SHIFT IMPACT */}
      <section aria-labelledby="share-shift-title">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
          <h3
            id="share-shift-title"
            className="origin-left -rotate-1 font-display text-5xl leading-none text-white max-lg:text-4xl"
          >
            How everyone&apos;s share shifts
          </h3>
          <p className="font-sans text-base text-bt-muted">
            Full store prices, no discounts, in {region.toUpperCase()} {sym}
          </p>
        </div>

        {simulation.shareDeltas.length === 0 ? (
          <p className="border-t-2 border-bt-border py-6 font-sans text-lg text-bt-muted">
            Move at least one member into the family to see how shares divide.
          </p>
        ) : (
          <>
            {/* Mobile stacked list (no horizontal scroll at 390px) */}
            <ol className="divide-y divide-bt-border border-t-2 border-bt-border font-sans md:hidden">
          {simulation.shareDeltas.map((d) => {
            const isRemoved = removedIdSet.has(d.memberId);
            const isAdded = addedIdSet.has(d.memberId);
            const lib = libraryById.get(d.memberId);
            const beforeW = Math.min(100, (d.beforePct / maxSharePct) * 100);
            const afterW = Math.min(100, (d.afterPct / maxSharePct) * 100);

            return (
              <li key={d.memberId} className="py-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <MemberFace
                      name={d.name}
                      avatarUrl={lib?.avatarUrl ?? ""}
                      className="h-10 w-10 text-base"
                    />
                    <div className="min-w-0">
                      <span
                        className={`block truncate font-condensed text-xl font-bold leading-tight ${
                          isRemoved
                            ? "text-bt-muted line-through"
                            : "text-white"
                        }`}
                      >
                        {d.name}
                      </span>
                      {(isRemoved || isAdded) && (
                        <span
                          className={`mt-0.5 inline-block font-condensed text-base font-bold leading-none ${
                            isRemoved ? "text-bt-red" : "text-white"
                          }`}
                        >
                          {isRemoved ? "Leaving" : "Joining"}
                        </span>
                      )}
                    </div>
                  </div>

                  <span
                    className={`shrink-0 font-condensed text-xl font-bold tabular-nums ${
                      d.deltaPct > 0
                        ? "text-white"
                        : d.deltaPct < 0
                          ? "text-bt-red"
                          : "text-bt-muted"
                    }`}
                  >
                    {d.deltaPct > 0 ? "+" : ""}
                    {d.deltaPct.toFixed(1)}%
                  </span>
                </div>

                <p className="mt-2 font-sans text-base tabular-nums text-bt-muted">
                  {d.beforePct.toFixed(1)}% before,{" "}
                  <strong className="font-semibold text-white">
                    {d.afterPct.toFixed(1)}% after
                  </strong>
                </p>

                <div
                  aria-hidden="true"
                  className="relative mt-2 h-3 w-full bg-bt-surface"
                >
                  {d.deltaPct < -0.05 ? (
                    <>
                      <span
                        className="absolute inset-y-0 left-0 bg-bt-ink"
                        style={{ width: `${afterW}%` }}
                      />
                      <span
                        className="absolute inset-y-0"
                        style={{
                          left: `${afterW}%`,
                          width: `${Math.max(beforeW - afterW, 0)}%`,
                          backgroundImage: HATCH,
                        }}
                      />
                    </>
                  ) : d.deltaPct > 0.05 ? (
                    <>
                      <span
                        className="absolute inset-y-0 left-0 bg-bt-dim"
                        style={{ width: `${beforeW}%` }}
                      />
                      <span
                        className="absolute inset-y-0 bg-bt-ink"
                        style={{
                          left: `${beforeW}%`,
                          width: `${Math.max(afterW - beforeW, 0)}%`,
                        }}
                      />
                    </>
                  ) : (
                    <span
                      className="absolute inset-y-0 left-0 bg-bt-dim"
                      style={{ width: `${afterW}%` }}
                    />
                  )}
                </div>
              </li>
            );
          })}
        </ol>

        {/* Desktop table with inline shift bars */}
        <div className="overflow-x-auto max-md:hidden">
          <table className="w-full border-collapse text-left font-sans text-base">
            <thead className="border-b-2 border-bt-border align-bottom">
              <tr>
                <th
                  scope="col"
                  className="py-3 pr-4 font-condensed text-lg font-bold text-bt-muted"
                >
                  Member
                </th>
                <th
                  scope="col"
                  className="px-4 py-3 text-right font-condensed text-lg font-bold text-bt-muted"
                >
                  Before
                </th>
                <th
                  scope="col"
                  className="px-4 py-3 text-right font-condensed text-lg font-bold text-bt-muted"
                >
                  After
                </th>
                <th
                  scope="col"
                  className="w-56 px-4 py-3 font-condensed text-lg font-bold text-bt-muted xl:w-72"
                >
                  Shift
                </th>
                <th
                  scope="col"
                  className="py-3 pl-4 text-right font-condensed text-lg font-bold text-bt-muted"
                >
                  Change
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-bt-border">
              {simulation.shareDeltas.map((d) => {
                const isRemoved = removedIdSet.has(d.memberId);
                const isAdded = addedIdSet.has(d.memberId);
                const lib = libraryById.get(d.memberId);
                const beforeW = Math.min(100, (d.beforePct / maxSharePct) * 100);
                const afterW = Math.min(100, (d.afterPct / maxSharePct) * 100);

                return (
                  <tr
                    key={d.memberId}
                    className="transition-colors duration-200 hover:bg-bt-surface"
                  >
                    <th scope="row" className="py-4 pr-4 font-normal">
                      <span className="flex items-center gap-3">
                        <MemberFace
                          name={d.name}
                          avatarUrl={lib?.avatarUrl ?? ""}
                          className="h-10 w-10 text-base"
                        />
                        <span
                          className={`max-w-[18ch] truncate font-condensed text-xl font-bold 2xl:max-w-none ${
                            isRemoved
                              ? "text-bt-muted line-through"
                              : "text-white"
                          }`}
                        >
                          {d.name}
                        </span>
                        {isRemoved && (
                          <span className="bg-bt-red px-2 py-0.5 font-condensed text-base font-bold leading-none text-bt-on-accent">
                            Leaving
                          </span>
                        )}
                        {isAdded && (
                          <span className="bg-bt-ink px-2 py-0.5 font-condensed text-base font-bold leading-none text-bt-bg">
                            Joining
                          </span>
                        )}
                      </span>
                    </th>
                    <td className="whitespace-nowrap px-4 py-4 text-right tabular-nums text-bt-muted">
                      {d.beforePct.toFixed(1)}%
                    </td>
                    <td className="whitespace-nowrap px-4 py-4 text-right font-semibold tabular-nums text-white">
                      {d.afterPct.toFixed(1)}%
                    </td>
                    <td className="px-4 py-4">
                      <div
                        aria-hidden="true"
                        className="relative h-4 w-full bg-bt-surface"
                      >
                        {d.deltaPct < -0.05 ? (
                          <>
                            <span
                              className="absolute inset-y-0 left-0 bg-bt-ink"
                              style={{ width: `${afterW}%` }}
                            />
                            <span
                              className="absolute inset-y-0"
                              style={{
                                left: `${afterW}%`,
                                width: `${Math.max(beforeW - afterW, 0)}%`,
                                backgroundImage: HATCH,
                              }}
                            />
                          </>
                        ) : d.deltaPct > 0.05 ? (
                          <>
                            <span
                              className="absolute inset-y-0 left-0 bg-bt-dim"
                              style={{ width: `${beforeW}%` }}
                            />
                            <span
                              className="absolute inset-y-0 bg-bt-ink"
                              style={{
                                left: `${beforeW}%`,
                                width: `${Math.max(afterW - beforeW, 0)}%`,
                              }}
                            />
                          </>
                        ) : (
                          <span
                            className="absolute inset-y-0 left-0 bg-bt-dim"
                            style={{ width: `${afterW}%` }}
                          />
                        )}
                      </div>
                    </td>
                    <td
                      className={`whitespace-nowrap py-4 pl-4 text-right font-condensed text-xl font-bold tabular-nums ${
                        d.deltaPct > 0
                          ? "text-white"
                          : d.deltaPct < 0
                            ? "text-bt-red"
                            : "text-bt-muted"
                      }`}
                    >
                      {d.deltaPct > 0 ? "+" : ""}
                      {d.deltaPct.toFixed(1)}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
          </>
        )}
      </section>

      {/* 5. TWO-FAMILY FAIR SPLITTER */}
      {twoFamilySplit && (
        <section aria-labelledby="two-family-title" className="pt-2">
          <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
            <div className="min-w-0">
              <h3
                id="two-family-title"
                className="origin-left -rotate-2 font-display text-5xl leading-none text-white max-lg:text-4xl"
              >
                Split into two families
              </h3>
              <p className="mt-2 font-sans text-lg text-bt-muted">
                Best way to split {count(Math.min(12, allPool.length), "member")}{" "}
                into two Steam Families of up to 6.
              </p>
            </div>

            <div
              role="group"
              aria-label="Split goal"
              className="flex flex-wrap items-center gap-2"
            >
              {SPLIT_OPTIONS.map((opt) => {
                const active = splitMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSplitMode(opt.id)}
                    className={`min-h-11 cursor-pointer border-b-4 px-4 py-2 font-condensed text-lg font-bold transition-colors duration-200 ${focusRing} ${
                      active
                        ? "border-bt-red bg-bt-elevated text-white"
                        : "border-bt-border bg-bt-surface text-bt-muted hover:border-bt-red hover:text-white"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Gap verdict strip */}
          <div
            aria-live="polite"
            className="mt-7 border-y-2 border-bt-red py-7 max-lg:py-5"
          >
            <p className="text-balance font-display text-[clamp(2.25rem,4.5vw,4.75rem)] leading-[0.94] tabular-nums text-white">
              Gap between families: {count(twoFamilySplit.gamesGap, "game")} and{" "}
              {formatAbsMoney(twoFamilySplit.valueGap)}
            </p>
            <p className="mt-3 max-w-[62ch] font-sans text-lg leading-relaxed text-bt-muted">
              {activeSplitOption.summary} Combined pool holds{" "}
              <strong className="font-semibold tabular-nums text-white">
                {count(twoFamilySplit.combinedUniqueGames, "unique game")}
              </strong>
              .
            </p>
          </div>

          {/* Family A & Family B rosters */}
          <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-2">
            {(
              [
                {
                  title: "Family A",
                  topBorder: "border-bt-red",
                  group: twoFamilySplit.familyA,
                },
                {
                  title: "Family B",
                  topBorder: "border-bt-ink",
                  group: twoFamilySplit.familyB,
                },
              ] as const
            ).map(({ title, topBorder, group }) => (
              <div
                key={title}
                className={`border-t-4 bg-bt-surface p-7 max-lg:p-5 ${topBorder}`}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <h4 className="font-display text-4xl leading-none text-white">
                    {title}
                  </h4>
                  <span className="font-condensed text-xl font-bold tabular-nums text-bt-muted">
                    {group.members.length} of 6 seats
                  </span>
                </div>

                <p className="mt-3 font-sans text-xl tabular-nums text-bt-muted">
                  <strong className="font-semibold text-white">
                    {count(group.uniqueGamesCount, "unique game")}
                  </strong>{" "}
                  worth{" "}
                  <strong className="font-semibold text-white">
                    {formatAbsMoney(group.uniqueCatalogValue)}
                  </strong>
                </p>

                <ul className="mt-5 divide-y divide-bt-border border-t border-bt-border">
                  {group.members.map((lib) => {
                    const stats = libraryStats.get(lib.member.id) ?? {
                      gamesCount: lib.games.length,
                      rawValue: 0,
                    };
                    return (
                      <li
                        key={lib.member.id}
                        className="flex items-center justify-between gap-3 py-3.5"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <MemberFace
                            name={lib.member.name}
                            avatarUrl={lib.avatarUrl}
                            className="h-10 w-10 text-base"
                          />
                          <div className="min-w-0">
                            <span className="block truncate font-condensed text-xl font-bold leading-tight text-white">
                              {lib.member.name}
                            </span>
                            <span className="block font-sans text-base tabular-nums text-bt-muted">
                              {count(stats.gamesCount, "game")}
                            </span>
                          </div>
                        </div>
                        <span className="shrink-0 font-condensed text-xl font-bold tabular-nums text-white">
                          {formatAbsMoney(stats.rawValue)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
