"use client";

import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Gamepad2, LayoutGrid, Library, List, Loader2, Search, X } from "lucide-react";
import { MemberFace } from "@/components/FairShareWall";
import { GameShelves, useStoreFacts, type ShelfGame } from "@/components/games/GameShelves";
import { buildCollections, filterCollections, sortByWorth, type Studio } from "@/lib/collections";
import { CatalogEntry, FamilyAnalysis, SteamRegion } from "@/lib/types";

interface OverlapAndCatalogProps {
  analysis: FamilyAnalysis;
}

type OwnershipFilter = "all" | "exclusive" | "shared" | "excluded";
type SortOption = "price-desc" | "title-asc" | "shared-desc";
type ViewMode = "shelves" | "grid" | "list";

const PAGE_SIZE = 24;

const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red";

function formatCatalogPrice(
  val: number,
  sym: string,
  region: SteamRegion,
  isFree?: boolean
): string {
  if (isFree || val === 0) return "Free";
  if (region === "jp") {
    return `${sym}${Math.round(val).toLocaleString()}`;
  }
  return `${sym}${val.toFixed(2)}`;
}

interface SteamHeaderArtProps {
  src: string;
  alt: string;
  appid: number;
  variant: "card" | "thumb";
}

const SteamHeaderArt = memo(function SteamHeaderArt({
  src,
  alt,
  appid,
  variant,
}: SteamHeaderArtProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    if (variant === "thumb") {
      return (
        <div className="flex h-full w-full items-center justify-center bg-bt-elevated text-bt-dim">
          <Gamepad2 className="h-4 w-4" />
        </div>
      );
    }

    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-bt-elevated px-4 text-center">
        <Gamepad2 className="h-7 w-7 text-bt-dim" />
        <span className="font-sans text-base text-bt-muted">No picture for app {appid}</span>
      </div>
    );
  }

  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={
        variant === "card"
          ? "h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          : "h-full w-full object-cover"
      }
    />
  );
});

interface OverlapMatrixProps {
  analysis: FamilyAnalysis;
  effectiveMemberFilter: string;
  onToggleMemberFilter: (memberId: string) => void;
}

/** Who owns the same games. On its own, so pointing at a square never redraws the catalog. */
const OverlapMatrix = memo(function OverlapMatrix({
  analysis,
  effectiveMemberFilter,
  onToggleMemberFilter,
}: OverlapMatrixProps) {
  const [hovered, setHovered] = useState<{ rowId: string; colId: string } | null>(null);
  const { members, overlapMatrix } = analysis;

  const best = useMemo(() => {
    let top = { count: 0, a: "", b: "" };
    members.forEach((a, i) => {
      for (const b of members.slice(i + 1)) {
        const count = overlapMatrix[a.memberId]?.[b.memberId] ?? 0;
        if (count > top.count) top = { count, a: a.name, b: b.name };
      }
    });
    return top;
  }, [members, overlapMatrix]);

  const summary = useMemo(() => {
    const row = members.find((m) => m.memberId === hovered?.rowId);
    const col = members.find((m) => m.memberId === hovered?.colId);
    if (!row || !col) {
      return best.count > 0
        ? `${best.a} and ${best.b} have the most in common: ${best.count} ${best.count === 1 ? "game" : "games"}.`
        : "No two people own the same game, so nothing was bought twice.";
    }
    const count = overlapMatrix[row.memberId]?.[col.memberId] ?? 0;
    return row.memberId === col.memberId
      ? `${row.name} has ${count} games to share.`
      : `${row.name} and ${col.name} both own ${count} ${count === 1 ? "game" : "games"}.`;
  }, [members, overlapMatrix, hovered, best]);

  return (
    <section aria-labelledby="overlap-title">
      <h3
        id="overlap-title"
        className="origin-left -rotate-1 font-display text-5xl leading-none text-white max-lg:text-4xl"
      >
        Who owns the same games
      </h3>
      <p className="mb-6 mt-4 min-h-[1.6em] font-sans text-xl text-bt-muted max-lg:min-h-[3.2em] max-lg:text-lg">
        {summary}
      </p>
      <div className="tier-rail overflow-x-auto" onMouseLeave={() => setHovered(null)}>
        <table className="w-full table-fixed border-separate border-spacing-1">
          <thead>
            <tr>
              <th scope="col" className="w-[20%] max-lg:w-[30%]">
                <span className="sr-only">Member</span>
              </th>
              {members.map((col) => (
                <th key={col.memberId} scope="col" className="p-0 align-bottom">
                  <button
                    type="button"
                    onClick={() => onToggleMemberFilter(col.memberId)}
                    aria-label={`Show the games of ${col.name}`}
                    aria-pressed={effectiveMemberFilter === col.memberId}
                    title={col.name}
                    className={`flex min-h-11 w-full cursor-pointer flex-col items-center justify-end gap-1.5 px-1 pb-1.5 font-condensed text-lg font-bold transition-colors ${focus} ${
                      effectiveMemberFilter === col.memberId || hovered?.colId === col.memberId
                        ? "text-white"
                        : "text-bt-muted hover:text-white"
                    }`}
                  >
                    <MemberFace
                      name={col.name}
                      avatarUrl={col.avatarUrl}
                      className="h-9 w-9 text-base lg:hidden"
                    />
                    <span className="block w-full truncate text-center max-lg:hidden">
                      {col.name}
                    </span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {members.map((row) => (
              <tr key={row.memberId}>
                <th scope="row" className="p-0 font-normal">
                  <button
                    type="button"
                    onClick={() => onToggleMemberFilter(row.memberId)}
                    aria-label={`Show the games of ${row.name}`}
                    aria-pressed={effectiveMemberFilter === row.memberId}
                    className={`flex min-h-14 w-full cursor-pointer items-center gap-3 border-l-4 pl-3 pr-2 text-left font-condensed text-xl font-bold text-white transition-colors max-lg:pl-2 max-lg:text-lg ${focus} ${
                      effectiveMemberFilter === row.memberId
                        ? "border-bt-red"
                        : "border-transparent hover:border-bt-dim"
                    }`}
                  >
                    <MemberFace
                      name={row.name}
                      avatarUrl={row.avatarUrl}
                      className="h-10 w-10 text-base max-lg:hidden"
                    />
                    <span className="min-w-0 truncate">{row.name}</span>
                  </button>
                </th>
                {members.map((col) => {
                  const count = overlapMatrix[row.memberId]?.[col.memberId] ?? 0;
                  const own = row.memberId === col.memberId;
                  const isHovered =
                    hovered?.rowId === row.memberId && hovered?.colId === col.memberId;
                  // Stays under 0.62 so white and ink text both keep enough contrast.
                  const strength = own || count === 0 ? 0 : 0.1 + (count / best.count) * 0.52;
                  return (
                    <td
                      key={col.memberId}
                      onMouseEnter={() => setHovered({ rowId: row.memberId, colId: col.memberId })}
                      className={`p-0 text-center font-condensed text-xl font-bold tabular-nums max-lg:text-lg ${
                        own
                          ? "bg-bt-elevated text-bt-muted"
                          : count === 0
                            ? "bg-bt-surface text-bt-muted"
                            : "text-white"
                      } ${isHovered ? "outline-2 -outline-offset-2 outline-bt-ink" : ""}`}
                      style={
                        strength > 0
                          ? { backgroundColor: `rgb(var(--bt-accent-rgb) / ${strength.toFixed(3)})` }
                          : undefined
                      }
                    >
                      <button
                        type="button"
                        onClick={() => setHovered({ rowId: row.memberId, colId: col.memberId })}
                        onFocus={() => setHovered({ rowId: row.memberId, colId: col.memberId })}
                        aria-label={
                          own
                            ? `${row.name} has ${count} games to share`
                            : `${row.name} and ${col.name} both own ${count}`
                        }
                        className={`h-14 w-full cursor-pointer ${focus}`}
                      >
                        {count}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 font-sans text-base text-bt-muted">
        Grey squares are everything that person can share. The redder the square, the more two people
        have in common.
      </p>
    </section>
  );
});

type Faces = Map<string, string>;

interface CatalogCardProps {
  entry: CatalogEntry;
  sym: string;
  region: SteamRegion;
  faces: Faces;
  effectiveMemberFilter: string;
  onToggleMemberFilter: (memberId: string) => void;
}

function ownershipText(entry: CatalogEntry): string {
  const names = entry.ownerNames;
  const who = entry.isExclusive
    ? `Only ${names[0] ?? "one person"}`
    : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return entry.game.familySharingExcluded ? `${who}, can't be shared` : who;
}

/** The owners as faces; each one filters the catalog to that person. */
function Owners({
  entry,
  faces,
  effectiveMemberFilter,
  onToggleMemberFilter,
}: Pick<CatalogCardProps, "entry" | "faces" | "effectiveMemberFilter" | "onToggleMemberFilter">) {
  return (
    <div className="-ml-1 flex flex-wrap">
      {entry.ownerIds.map((ownerId, idx) => {
        const name = entry.ownerNames[idx] ?? ownerId;
        const selected = effectiveMemberFilter === ownerId;
        return (
          <button
            key={ownerId}
            type="button"
            onClick={() => onToggleMemberFilter(ownerId)}
            aria-pressed={selected}
            aria-label={`Show the games of ${name}`}
            title={name}
            className={`inline-flex h-11 w-11 cursor-pointer items-center justify-center ${focus}`}
          >
            <MemberFace
              name={name}
              avatarUrl={faces.get(ownerId) ?? ""}
              className={`h-9 w-9 text-base outline-2 -outline-offset-2 transition-[outline-color] ${
                selected ? "outline-bt-red" : "outline-transparent hover:outline-bt-ink"
              }`}
            />
          </button>
        );
      })}
    </div>
  );
}

const storeUrl = (appid: number) => `https://store.steampowered.com/app/${appid}`;

const CatalogGridCard = memo(function CatalogGridCard({
  entry,
  sym,
  region,
  ...owners
}: CatalogCardProps) {
  return (
    <article className="catalog-card-opt group min-w-0">
      <a
        href={storeUrl(entry.game.appid)}
        target="_blank"
        rel="noopener noreferrer"
        title={`Open ${entry.game.name} on Steam`}
        className={`block ${focus}`}
      >
        <span className="block aspect-[460/215] w-full overflow-hidden bg-bt-surface transition-[translate,box-shadow] duration-200 group-hover:-translate-x-1 group-hover:-translate-y-1 group-hover:shadow-[8px_8px_0_var(--bt-red)]">
          <SteamHeaderArt
            key={entry.game.headerImage}
            src={entry.game.headerImage}
            alt=""
            appid={entry.game.appid}
            variant="card"
          />
        </span>
        <span className="mt-3 flex items-baseline justify-between gap-3 font-condensed text-xl font-bold leading-tight text-white">
          <span className="min-w-0 truncate">{entry.game.name}</span>
          <span className="shrink-0 tabular-nums">
            {formatCatalogPrice(entry.game.rawPrice, sym, region, entry.game.isFree)}
          </span>
        </span>
      </a>
      <div className="mt-1 flex items-center justify-between gap-3">
        <Owners entry={entry} {...owners} />
        <p className="min-w-0 text-right font-sans text-base leading-snug text-bt-muted">
          {ownershipText(entry)}
        </p>
      </div>
    </article>
  );
});

/** List view: one line per game, on every screen size. */
const CatalogRow = memo(function CatalogRow({ entry, sym, region, ...owners }: CatalogCardProps) {
  return (
    <li className="catalog-phone-row-opt grid grid-cols-[108px_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-3 lg:grid-cols-[140px_minmax(0,1fr)_minmax(0,0.7fr)_minmax(0,1fr)_8rem] lg:gap-x-6">
      <span className="block aspect-[460/215] overflow-hidden bg-bt-surface">
        <SteamHeaderArt
          key={entry.game.headerImage}
          src={entry.game.headerImage}
          alt=""
          appid={entry.game.appid}
          variant="thumb"
        />
      </span>
      <a
        href={storeUrl(entry.game.appid)}
        target="_blank"
        rel="noopener noreferrer"
        title={`Open on Steam, app ${entry.game.appid}`}
        className={`line-clamp-2 font-condensed text-xl font-bold leading-tight text-white underline-offset-4 hover:underline ${focus}`}
      >
        {entry.game.name}
      </a>
      <p className="font-sans text-base text-bt-muted max-lg:order-2 max-lg:col-span-2 max-lg:text-right">
        {ownershipText(entry)}
      </p>
      <div className="max-lg:order-1">
        <Owners entry={entry} {...owners} />
      </div>
      <p className="text-right font-condensed text-xl font-bold tabular-nums text-white">
        {formatCatalogPrice(entry.game.rawPrice, sym, region, entry.game.isFree)}
      </p>
    </li>
  );
});

export function OverlapAndCatalog({ analysis }: OverlapAndCatalogProps) {
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [filter, setFilter] = useState<OwnershipFilter>("all");
  const [memberFilter, setMemberFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<SortOption>("price-desc");
  const [viewMode, setViewMode] = useState<ViewMode>("shelves");
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_SIZE);

  const sym = analysis.currencySymbol;

  const faces = useMemo<Faces>(
    () => new Map(analysis.members.map((m) => [m.memberId, m.avatarUrl])),
    [analysis.members]
  );

  const effectiveMemberFilter = useMemo(() => {
    if (memberFilter === "all") return "all";
    return analysis.members.some((m) => m.memberId === memberFilter)
      ? memberFilter
      : "all";
  }, [analysis.members, memberFilter]);

  const hasExcludedInCatalog = useMemo(
    () => analysis.catalog.some((entry) => entry.game.familySharingExcluded),
    [analysis.catalog]
  );

  const effectiveFilter: OwnershipFilter =
    filter === "excluded" && !hasExcludedInCatalog ? "all" : filter;

  const formatTotal = (val: number) => {
    if (analysis.region === "jp") {
      return `${sym}${Math.round(val).toLocaleString()}`;
    }
    return `${sym}${val.toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };

  const filteredCatalog = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();

    const matches = analysis.catalog.filter((entry) => {
      if (q) {
        const matchesName = entry.game.name.toLowerCase().includes(q);
        const matchesAppId = String(entry.game.appid).includes(q);
        if (!matchesName && !matchesAppId) return false;
      }
      if (effectiveFilter === "exclusive" && !entry.isExclusive) return false;
      if (effectiveFilter === "shared" && entry.isExclusive) return false;
      if (
        effectiveFilter === "excluded" &&
        !entry.game.familySharingExcluded
      ) {
        return false;
      }
      if (
        effectiveMemberFilter !== "all" &&
        !entry.ownerIds.includes(effectiveMemberFilter)
      ) {
        return false;
      }
      return true;
    });

    return matches.sort((a, b) => {
      if (sortBy === "title-asc") {
        return a.game.name.localeCompare(b.game.name);
      }
      if (sortBy === "shared-desc") {
        return (
          b.ownerIds.length - a.ownerIds.length ||
          b.game.rawPrice - a.game.rawPrice ||
          a.game.name.localeCompare(b.game.name)
        );
      }
      return (
        b.game.rawPrice - a.game.rawPrice ||
        a.game.name.localeCompare(b.game.name)
      );
    });
  }, [
    analysis.catalog,
    deferredQuery,
    effectiveFilter,
    effectiveMemberFilter,
    sortBy,
  ]);

  const filteredTotalValue = useMemo(
    () =>
      filteredCatalog.reduce((acc, entry) => acc + entry.game.rawPrice, 0),
    [filteredCatalog]
  );

  const visibleCatalog = useMemo(
    () => filteredCatalog.slice(0, visibleCount),
    [filteredCatalog, visibleCount]
  );

  const appids = useMemo(() => analysis.catalog.map((e) => e.game.appid), [analysis.catalog]);
  const facts = useStoreFacts(appids, viewMode === "shelves");
  // Grouped before filtering, so a studio stays one whatever is searched for.
  const collections = useMemo(
    () =>
      facts && facts !== "failed"
        ? buildCollections(
            analysis.catalog.map((entry): ShelfGame => ({ ...entry.game, entry })),
            facts
          )
        : [],
    [analysis.catalog, facts]
  );
  const shelves = useMemo(() => {
    const shown = new Set(filteredCatalog.map((e) => e.game.appid));
    let room = visibleCount;
    const out: Studio<ShelfGame>[] = [];
    // Sorted after filtering: the order has to match the totals on screen.
    const matching = filterCollections(collections, (g) => shown.has(g.appid));
    for (const studio of sortByWorth(matching, (g) => g.rawPrice)) {
      if (room <= 0) break;
      // Only the last, longest shelf is ever cut short.
      const cut = studio.name
        ? studio
        : { ...studio, series: studio.series.slice(0, Math.max(room, 1)) };
      out.push(cut);
      room -= cut.series.reduce((n, x) => n + x.games.length, 0);
    }
    return out;
  }, [collections, filteredCatalog, visibleCount]);
  const onShelves = viewMode === "shelves" && facts !== "failed";

  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el || filteredCatalog.length <= visibleCount) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleCount((prev) =>
            Math.min(prev + PAGE_SIZE, filteredCatalog.length)
          );
        }
      },
      { rootMargin: "320px 0px" }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [filteredCatalog.length, visibleCount]);

  const hasActiveFilters =
    query.trim().length > 0 ||
    effectiveFilter !== "all" ||
    effectiveMemberFilter !== "all";

  const handleQueryChange = (value: string) => {
    setQuery(value);
    setVisibleCount(PAGE_SIZE);
  };

  const handleFilterChange = (next: OwnershipFilter) => {
    setFilter(next);
    setVisibleCount(PAGE_SIZE);
  };

  const handleToggleMemberFilter = useCallback((memberId: string) => {
    setMemberFilter((prev) => (prev === memberId ? "all" : memberId));
    setVisibleCount(PAGE_SIZE);
  }, []);

  const handleSortChange = (next: SortOption) => {
    setSortBy(next);
    setVisibleCount(PAGE_SIZE);
  };

  const handleResetFilters = () => {
    setQuery("");
    setFilter("all");
    setMemberFilter("all");
    setVisibleCount(PAGE_SIZE);
  };

  const ownershipTabs: { id: OwnershipFilter; label: string }[] = [
    { id: "all", label: "All" },
    { id: "exclusive", label: "Only one owner" },
    { id: "shared", label: "Owned twice or more" },
    ...(hasExcludedInCatalog
      ? [{ id: "excluded" as const, label: "Can't be shared" }]
      : []),
  ];

  const shownCount = onShelves
    ? shelves.reduce((n, st) => n + st.series.reduce((m, x) => m + x.games.length, 0), 0)
    : visibleCatalog.length;
  const left = onShelves && !facts ? 0 : filteredCatalog.length - shownCount;
  const cardProps = {
    sym,
    region: analysis.region,
    faces,
    effectiveMemberFilter,
    onToggleMemberFilter: handleToggleMemberFilter,
  };

  return (
    <div className="space-y-16 max-lg:space-y-12">
      <section aria-labelledby="catalog-title">
        <h3
          id="catalog-title"
          className="origin-left -rotate-2 text-balance font-display text-[clamp(3.25rem,6.6vw,8rem)] leading-[0.88] text-white"
        >
          {analysis.catalog.length.toLocaleString()}{" "}
          {analysis.catalog.length === 1 ? "game" : "games"} to play
        </h3>

        <div className="relative mt-8 max-lg:mt-6">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-0 top-1/2 h-9 w-9 -translate-y-1/2 text-bt-red max-lg:h-7 max-lg:w-7"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
            placeholder="Do we have it?"
            aria-label="Search games by name or app number"
            className="h-20 w-full border-b-4 border-bt-border bg-transparent pl-14 pr-14 font-condensed text-4xl font-bold text-white transition-colors placeholder:text-bt-muted focus:border-bt-red focus:outline-none max-lg:h-16 max-lg:pl-10 max-lg:text-2xl"
          />
          {query && (
            <button
              type="button"
              onClick={() => handleQueryChange("")}
              aria-label="Clear search"
              className={`absolute right-0 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center text-bt-muted hover:text-white ${focus}`}
            >
              <X className="h-7 w-7" />
            </button>
          )}
        </div>

        <div
          role="group"
          aria-label="Whose games"
          className="mt-6 flex flex-wrap gap-x-6 gap-y-3 max-lg:grid max-lg:grid-cols-3 max-lg:gap-x-3 sm:max-lg:grid-cols-6"
        >
          {analysis.members.map((m) => {
            const selected = effectiveMemberFilter === m.memberId;
            return (
              <button
                key={m.memberId}
                type="button"
                onClick={() => handleToggleMemberFilter(m.memberId)}
                aria-pressed={selected}
                className={`group flex min-h-14 min-w-0 max-w-full cursor-pointer items-center gap-3 text-left transition-opacity max-lg:flex-col max-lg:items-start max-lg:gap-1.5 ${focus} ${
                  effectiveMemberFilter !== "all" && !selected ? "opacity-60 hover:opacity-100" : ""
                }`}
              >
                <MemberFace
                  name={m.name}
                  avatarUrl={m.avatarUrl}
                  className={`h-14 w-14 text-xl transition-[rotate,box-shadow] duration-200 group-hover:-rotate-3 max-lg:h-12 max-lg:w-12 ${
                    selected ? "-rotate-3 shadow-[5px_5px_0_var(--bt-red)]" : ""
                  }`}
                />
                <span className="min-w-0 max-lg:w-full">
                  <span className="block max-w-[14ch] truncate font-condensed text-lg font-bold leading-tight text-white">
                    {m.name}
                  </span>
                  <span className="block font-sans text-base tabular-nums text-bt-muted">
                    {m.totalGames.toLocaleString()}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-x-8 gap-y-3 border-b border-bt-border max-lg:pb-3">
          <div role="group" aria-label="How many own it" className="-ml-3 flex flex-wrap">
            {ownershipTabs.map((tab) => {
              const isActive = effectiveFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleFilterChange(tab.id)}
                  aria-pressed={isActive}
                  className={`min-h-12 cursor-pointer border-b-[3px] px-3 font-condensed text-lg font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-bt-red ${
                    isActive
                      ? "border-bt-red text-white"
                      : "border-transparent text-bt-muted hover:text-white"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2 max-lg:w-full">
            <select
              value={sortBy}
              onChange={(e) => handleSortChange(e.target.value as SortOption)}
              aria-label="Sort games"
              // Shelves have their own order: most valuable studio first, series by number.
              hidden={onShelves}
              className="min-h-11 min-w-0 cursor-pointer border border-bt-border bg-bt-surface px-3 font-condensed text-lg font-bold text-white focus:border-bt-red focus:outline-none max-lg:flex-1"
            >
              <option value="price-desc">Priciest first</option>
              <option value="title-asc">A to Z</option>
              <option value="shared-desc">Most owners first</option>
            </select>
            <div role="group" aria-label="View" className="flex border border-bt-border">
              {(
                [
                  ["shelves", "Collections", Library],
                  ["grid", "Pictures", LayoutGrid],
                  ["list", "List", List],
                ] as const
              ).map(([mode, label, Icon]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setViewMode(mode);
                    setVisibleCount(PAGE_SIZE);
                  }}
                  aria-pressed={viewMode === mode}
                  className={`inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 px-4 font-condensed text-lg font-bold transition-colors max-lg:px-3 ${focus} ${
                    viewMode === mode
                      ? "bg-bt-red text-bt-on-accent"
                      : "text-bt-muted hover:text-white"
                  }`}
                >
                  <Icon className="h-5 w-5 max-sm:hidden" aria-hidden="true" />
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex min-h-16 flex-wrap items-center justify-between gap-x-6">
          <p aria-live="polite" className="font-sans text-lg text-bt-muted">
            <strong className="font-semibold tabular-nums text-white">
              {filteredCatalog.length.toLocaleString()}
            </strong>{" "}
            {filteredCatalog.length === 1 ? "game" : "games"}, worth{" "}
            <strong className="font-semibold tabular-nums text-white">
              {formatTotal(filteredTotalValue)}
            </strong>{" "}
            at full {analysis.region.toUpperCase()} price
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className={`min-h-11 cursor-pointer font-condensed text-lg font-bold text-white underline decoration-bt-red decoration-2 underline-offset-4 hover:text-bt-red ${focus}`}
            >
              Show everything
            </button>
          )}
        </div>

        {filteredCatalog.length === 0 ? (
          <div className="border-l-4 border-bt-red bg-bt-surface px-6 py-8">
            <p className="break-words font-display text-4xl leading-none text-white">
              {query.trim() ? `Nobody has "${query.trim()}"` : "No games here"}
            </p>
            <p className="mt-3 font-sans text-lg text-bt-muted">
              {hasActiveFilters
                ? "Try another name, or show everything again."
                : "Once a member's Steam library is public, their games show up here."}
            </p>
          </div>
        ) : onShelves ? (
          facts ? (
            <GameShelves
              studios={shelves}
              facts={facts}
              faces={faces}
              formatTotal={formatTotal}
            />
          ) : (
            <p role="status" className="flex items-center gap-3 py-10 font-sans text-lg text-bt-muted">
              <Loader2 className="h-6 w-6 animate-spin text-bt-red" aria-hidden="true" />
              Putting the games on their shelves.
            </p>
          )
        ) : viewMode !== "list" ? (
          <div className="grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {visibleCatalog.map((entry) => (
              <CatalogGridCard key={entry.game.appid} entry={entry} {...cardProps} />
            ))}
          </div>
        ) : (
          <ul className="divide-y divide-bt-border border-y border-bt-border">
            {visibleCatalog.map((entry) => (
              <CatalogRow key={entry.game.appid} entry={entry} {...cardProps} />
            ))}
          </ul>
        )}

        {left > 0 && (
          <div
            ref={loadMoreRef}
            className="mt-8 flex flex-wrap items-center justify-between gap-x-6 gap-y-3"
          >
            <span className="font-sans text-lg tabular-nums text-bt-muted">
              {shownCount} of {filteredCatalog.length} shown
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                className={`min-h-12 cursor-pointer bg-bt-red px-7 font-condensed text-lg font-bold text-bt-on-accent transition-colors [clip-path:polygon(10px_0,100%_0,calc(100%_-_10px)_100%,0_100%)] hover:bg-bt-red-hover focus-visible:underline focus-visible:decoration-2`}
              >
                Show {Math.min(PAGE_SIZE, left)} more
              </button>
              <button
                type="button"
                onClick={() => setVisibleCount(filteredCatalog.length)}
                className={`min-h-12 cursor-pointer px-3 font-condensed text-lg font-bold text-white underline decoration-bt-red decoration-2 underline-offset-4 hover:text-bt-red ${focus}`}
              >
                Show all {filteredCatalog.length}
              </button>
            </div>
          </div>
        )}
      </section>

      {analysis.members.length > 1 && (
        <OverlapMatrix
          analysis={analysis}
          effectiveMemberFilter={effectiveMemberFilter}
          onToggleMemberFilter={handleToggleMemberFilter}
        />
      )}
    </div>
  );
}
