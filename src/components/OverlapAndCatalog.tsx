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
import { CatalogEntry, FamilyAnalysis, SteamRegion } from "@/lib/types";
import {
  ArrowUpDown,
  ExternalLink,
  Gamepad2,
  Grid3X3,
  LayoutGrid,
  List,
  Search,
  ShieldAlert,
  Users,
  X,
} from "lucide-react";
import { PHONE_MEDIA_QUERY } from "@/components/useIsPhone";

interface OverlapAndCatalogProps {
  analysis: FamilyAnalysis;
}

type OwnershipFilter = "all" | "exclusive" | "shared" | "excluded";
type SortOption = "price-desc" | "title-asc" | "shared-desc";
type ViewMode = "grid" | "list";

const PAGE_SIZE = 24;
const HEATMAP_LEGEND_STEPS = [0, 0.14, 0.28, 0.46, 0.65] as const;

function formatCatalogPrice(
  val: number,
  sym: string,
  region: SteamRegion,
  isFree?: boolean
): string {
  if (isFree || val === 0) return "FREE";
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
        <span className="font-sans text-[11px] text-bt-dim font-medium">
          No art · app {appid}
        </span>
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

/**
 * Isolated heatmap component so hovering cells never re-renders the catalog grid below.
 */
const OverlapMatrix = memo(function OverlapMatrix({
  analysis,
  effectiveMemberFilter,
  onToggleMemberFilter,
}: OverlapMatrixProps) {
  const [hoveredCell, setHoveredCell] = useState<{
    rowId: string;
    colId: string;
  } | null>(null);

  const maxOffDiagonal = useMemo(() => {
    let max = 1;
    for (const mA of analysis.members) {
      for (const mB of analysis.members) {
        if (mA.memberId === mB.memberId) continue;
        const val = analysis.overlapMatrix[mA.memberId]?.[mB.memberId] ?? 0;
        if (val > max) max = val;
      }
    }
    return max;
  }, [analysis]);

  const hoveredSummary = useMemo(() => {
    if (!hoveredCell) return null;
    const row = analysis.members.find((m) => m.memberId === hoveredCell.rowId);
    const col = analysis.members.find((m) => m.memberId === hoveredCell.colId);
    if (!row || !col) return null;
    const count = analysis.overlapMatrix[row.memberId]?.[col.memberId] ?? 0;
    if (row.memberId === col.memberId) {
      return `${row.name.toUpperCase()} // ${count} ELIGIBLE`;
    }
    return `${row.name.toUpperCase()} × ${col.name.toUpperCase()} // ${count} SHARED`;
  }, [analysis.members, analysis.overlapMatrix, hoveredCell]);

  return (
    <section className="sft-panel bg-bt-border">
      <div className="bg-bt-surface overflow-hidden">
        <div className="border-b border-bt-border bg-bt-elevated/50 px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="h-4 w-1 bg-bt-red" aria-hidden="true" />
              <Grid3X3 className="h-4 w-4 text-bt-red" />
              <h2 className="font-condensed text-xl font-bold uppercase tracking-wider text-white">
                Library Overlap Matrix
              </h2>
              <span className="p5-tag inline-flex items-center bg-bt-bg border border-bt-border px-2 py-0.5 font-sans text-[11px] font-semibold text-bt-muted">
                <span className="p5-unskew tabular-nums">
                  {analysis.members.length}×{analysis.members.length} overlap
                </span>
              </span>
            </div>
            <p className="text-xs text-bt-muted">
              Diagonal cells show each member&apos;s total eligible titles; off-diagonal cells map shared overlap between pairs.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            {hoveredSummary && (
              <div className="border border-bt-red/40 bg-bt-bg px-2.5 py-1 font-mono text-[11px] font-medium tracking-wider text-white tabular-nums">
                {hoveredSummary}
              </div>
            )}

            <div
              className="flex items-center gap-2 border border-bt-border bg-bt-bg px-3 py-1.5"
              aria-label="Overlap intensity legend"
            >
              <span className="font-sans text-[11px] text-bt-dim font-medium">
                0
              </span>
              <div className="flex items-center gap-1">
                {HEATMAP_LEGEND_STEPS.map((alpha) => (
                  <span
                    key={alpha}
                    className="h-3 w-4 border border-bt-border/80"
                    style={{
                      backgroundColor:
                        alpha === 0
                          ? "var(--bt-elevated)"
                          : `rgb(var(--bt-accent-rgb) / ${alpha})`,
                    }}
                  />
                ))}
              </div>
              <span className="font-sans text-[11px] text-bt-red font-semibold">
                High overlap
              </span>
            </div>
          </div>
        </div>

        <div
          className="tier-rail overflow-x-auto p-4 sm:p-5 max-lg:p-2"
          onMouseLeave={() => setHoveredCell(null)}
        >
          {/* Phones: short column labels and flexible cells so the grid fits the screen */}
          <table className="w-full border-separate border-spacing-1 text-xs max-lg:table-fixed">
            <thead>
              <tr>
                <th className="px-3 py-2 text-left font-sans text-[11px] text-bt-dim font-medium max-lg:w-[30%] max-lg:px-1">
                  Member
                </th>
                {analysis.members.map((col) => {
                  const isColHighlighted = hoveredCell?.colId === col.memberId;
                  const isFilteredMember =
                    effectiveMemberFilter === col.memberId;
                  return (
                    <th
                      key={col.memberId}
                      className="px-2 py-2 text-center min-w-[82px] max-lg:min-w-0 max-lg:p-0"
                    >
                      <button
                        type="button"
                        onClick={() => onToggleMemberFilter(col.memberId)}
                        title={`Filter catalog by ${col.name}`}
                        aria-label={`Filter catalog by ${col.name}`}
                        className={`w-full cursor-pointer max-lg:min-h-11 px-1.5 py-1 max-lg:min-h-11 max-lg:px-0 font-sans text-xs font-semibold transition-colors ${
                          isFilteredMember
                            ? "bg-bt-red text-white"
                            : isColHighlighted
                              ? "bg-bt-elevated text-white"
                              : "text-bt-muted hover:text-white"
                        }`}
                      >
                        <span className="block truncate max-lg:hidden">{col.name}</span>
                        <span className="block truncate lg:hidden" aria-hidden="true">
                          {col.name.slice(0, 3)}
                        </span>
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {analysis.members.map((row) => {
                const isRowHighlighted = hoveredCell?.rowId === row.memberId;
                const isFilteredMember = effectiveMemberFilter === row.memberId;
                return (
                  <tr key={row.memberId}>
                    <td className="pr-2 py-0.5 whitespace-nowrap max-lg:pr-0">
                      <button
                        type="button"
                        onClick={() => onToggleMemberFilter(row.memberId)}
                        title={`Filter catalog by ${row.name}`}
                        className={`flex w-full cursor-pointer max-lg:min-h-11 items-center gap-2 px-2.5 py-2 max-lg:min-h-11 max-lg:gap-1.5 max-lg:px-1.5 text-left font-sans text-sm font-semibold transition-colors ${
                          isFilteredMember
                            ? "bg-bt-red text-white"
                            : isRowHighlighted
                              ? "bg-bt-elevated text-white"
                              : "text-white hover:bg-bt-elevated/60"
                        }`}
                      >
                        <span
                          className={`h-2 w-2 shrink-0 ${
                            isFilteredMember
                              ? "bg-bt-on-accent"
                              : isRowHighlighted
                                ? "bg-bt-red"
                                : "bg-bt-border"
                          }`}
                        />
                        <span className="max-lg:min-w-0 max-lg:truncate">{row.name}</span>
                      </button>
                    </td>
                    {analysis.members.map((col) => {
                      const count =
                        analysis.overlapMatrix[row.memberId]?.[col.memberId] ??
                        0;
                      const isDiag = row.memberId === col.memberId;
                      const isHovered =
                        hoveredCell?.rowId === row.memberId &&
                        hoveredCell?.colId === col.memberId;
                      const isCrosshair =
                        !isHovered &&
                        (hoveredCell?.rowId === row.memberId ||
                          hoveredCell?.colId === col.memberId);
                      const intensity =
                        isDiag || count === 0
                          ? 0
                          : Math.min(1, count / maxOffDiagonal);
                      const accentAlpha = 0.1 + intensity * 0.52;

                      return (
                        <td
                          key={col.memberId}
                          className="p-0 text-center"
                          onMouseEnter={() =>
                            setHoveredCell({
                              rowId: row.memberId,
                              colId: col.memberId,
                            })
                          }
                        >
                          <div
                            title={
                              isDiag
                                ? `${row.name}: ${count} total eligible games`
                                : `${row.name} & ${col.name}: ${count} shared games`
                            }
                            className={`py-2.5 px-2 max-lg:px-0 max-lg:py-3 font-mono text-xs tabular-nums border transition-colors ${
                              isDiag
                                ? "bg-bt-elevated border-bt-border border-b-2 border-b-bt-red font-bold text-white"
                                : count === 0
                                  ? "bg-bt-bg/70 border-bt-border/70 font-medium text-bt-dim"
                                  : "font-semibold text-white"
                            } ${
                              isHovered
                                ? "ring-1 ring-inset ring-bt-ink/80"
                                : isCrosshair
                                  ? "ring-1 ring-inset ring-bt-red/35"
                                  : ""
                            }`}
                            style={
                              isDiag || count === 0
                                ? undefined
                                : {
                                    backgroundColor: `rgb(var(--bt-accent-rgb) / ${accentAlpha.toFixed(3)})`,
                                    borderColor: `rgb(var(--bt-accent-rgb) / ${(
                                      0.24 +
                                      intensity * 0.48
                                    ).toFixed(3)})`,
                                  }
                            }
                          >
                            {isDiag ? count : count === 0 ? "—" : count}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
});

interface CatalogCardProps {
  entry: CatalogEntry;
  sym: string;
  region: SteamRegion;
  effectiveMemberFilter: string;
  onToggleMemberFilter: (memberId: string) => void;
}

const CatalogGridCard = memo(function CatalogGridCard({
  entry,
  sym,
  region,
  effectiveMemberFilter,
  onToggleMemberFilter,
}: CatalogCardProps) {
  const isFree = entry.game.isFree || entry.game.rawPrice === 0;

  return (
    <article className="catalog-card-opt sft-panel p5-frame-interactive bg-bt-border group">
      <div className="bg-bt-surface flex flex-col overflow-hidden">
        {/* Steam Header Art Banner */}
        <div className="relative aspect-[460/215] w-full overflow-hidden bg-bt-bg border-b border-bt-border">
          <SteamHeaderArt
            key={entry.game.headerImage}
            src={entry.game.headerImage}
            alt={entry.game.name}
            appid={entry.game.appid}
            variant="card"
          />

          {/* Subtle Scrim for Overlay Legibility */}
          <div
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/45"
            aria-hidden="true"
          />

          {/* Top-Left Skewed Tags (no backdrop-blur for smooth 60/120fps scrolling) */}
          <div className="absolute left-2.5 top-2.5 flex flex-wrap items-center gap-1.5">
            {entry.isExclusive ? (
              <span data-keep-white="true" className="p5-tag inline-flex items-center bg-black/70 px-2 py-0.5 font-sans text-[11px] font-semibold text-white">
                <span className="p5-unskew">Exclusive</span>
              </span>
            ) : (
              <span
                data-keep-white="true"
                className="p5-tag inline-flex items-center bg-black/85 border border-white/25 px-2 py-0.5 font-sans text-[11px] font-semibold text-white"
              >
                <span className="p5-unskew tabular-nums">
                  SHARED ×{entry.ownerNames.length}
                </span>
              </span>
            )}

            {entry.game.familySharingExcluded && (
              <span
                data-keep-white="true"
                className="p5-tag inline-flex items-center bg-amber-950/90 border border-amber-400/60 px-2 py-0.5 font-sans text-[11px] font-semibold text-amber-300"
              >
                <span className="p5-unskew inline-flex items-center gap-1">
                  <ShieldAlert className="h-2.5 w-2.5" />
                  Opt-out
                </span>
              </span>
            )}
          </div>

          {/* Bottom-Right Price Tag */}
          <div
            data-keep-white="true"
            className={`absolute bottom-2 right-2 bg-black/88 border border-white/20 px-2 py-0.5 font-mono text-xs font-semibold tabular-nums ${
              isFree ? "text-zinc-300" : "text-white"
            }`}
          >
            {formatCatalogPrice(entry.game.rawPrice, sym, region, entry.game.isFree)}
          </div>
        </div>

        {/* Card Body */}
        <div className="flex flex-1 flex-col justify-between gap-3 p-3.5">
          <div>
            <h3
              title={entry.game.name}
              className="font-condensed text-lg font-bold leading-snug tracking-wide text-white line-clamp-1"
            >
              {entry.game.name}
            </h3>
            <div className="mt-0.5 flex items-center justify-between gap-2">
              <span aria-hidden="true" />
              <a
                href={`https://store.steampowered.com/app/${entry.game.appid}`}
                target="_blank"
                rel="noopener noreferrer"
                title={`Open ${entry.game.name} on Steam`}
                className="cursor-pointer max-lg:min-h-11 inline-flex items-center gap-1 font-sans text-[11px] text-bt-dim hover:text-bt-red transition-colors font-medium"
              >
                <span>Store</span>
                <ExternalLink className="h-2.5 w-2.5" />
              </a>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {entry.ownerIds.map((ownerId, idx) => {
              const ownerName = entry.ownerNames[idx] ?? ownerId;
              const isSelectedOwner = effectiveMemberFilter === ownerId;
              return (
                <button
                  key={ownerId}
                  type="button"
                  onClick={() => onToggleMemberFilter(ownerId)}
                  title={`Filter by ${ownerName}`}
                  className={`cursor-pointer max-lg:min-h-11 border px-2 py-0.5 text-[11px] font-sans transition-colors ${
                    isSelectedOwner
                      ? "border-bt-red bg-bt-red/20 text-white"
                      : "border-bt-border bg-bt-bg text-bt-muted hover:border-bt-red/60 hover:text-white"
                  }`}
                >
                  {ownerName}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </article>
  );
});

const CatalogListRow = memo(function CatalogListRow({
  entry,
  sym,
  region,
  effectiveMemberFilter,
  onToggleMemberFilter,
}: CatalogCardProps) {
  const isFree = entry.game.isFree || entry.game.rawPrice === 0;

  return (
    <tr className="catalog-row-opt hover:bg-bt-elevated/70 transition-colors">
      <td className="px-5 py-2.5">
        <div className="flex items-center gap-3 min-w-[240px]">
          <div className="h-[36px] w-[76px] shrink-0 overflow-hidden border border-bt-border bg-bt-bg">
            <SteamHeaderArt
              key={entry.game.headerImage}
              src={entry.game.headerImage}
              alt={entry.game.name}
              appid={entry.game.appid}
              variant="thumb"
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <a
                href={`https://store.steampowered.com/app/${entry.game.appid}`}
                target="_blank"
                rel="noopener noreferrer"
                className="cursor-pointer max-lg:min-h-11 font-condensed text-base font-bold tracking-wide text-white hover:text-bt-red transition-colors truncate"
              >
                {entry.game.name}
              </a>
              {entry.game.familySharingExcluded && (
                <span className="inline-flex shrink-0 items-center gap-1 border border-amber-400/50 bg-amber-500/15 px-1.5 py-0.5 font-sans text-[11px] font-semibold text-amber-300">
                  <ShieldAlert className="h-2.5 w-2.5" />
                  Opt-out
                </span>
              )}
            </div>
            <div className="font-mono text-[10px] tabular-nums text-bt-dim">
              AppID {entry.game.appid}
            </div>
          </div>
        </div>
      </td>

      <td className="px-4 py-2.5 whitespace-nowrap">
        {entry.isExclusive ? (
          <span className="p5-tag inline-flex items-center bg-bt-red px-2 py-0.5 font-sans text-[11px] font-semibold text-white">
            <span className="p5-unskew">Exclusive</span>
          </span>
        ) : (
          <span className="p5-tag inline-flex items-center bg-bt-bg border border-bt-border px-2 py-0.5 font-sans text-[11px] font-semibold text-white">
            <span className="p5-unskew tabular-nums">
              SHARED ×{entry.ownerNames.length}
            </span>
          </span>
        )}
      </td>

      <td className="px-4 py-2.5">
        <div className="flex flex-wrap gap-1.5">
          {entry.ownerIds.map((ownerId, idx) => {
            const ownerName = entry.ownerNames[idx] ?? ownerId;
            const isSelectedOwner = effectiveMemberFilter === ownerId;
            return (
              <button
                key={ownerId}
                type="button"
                onClick={() => onToggleMemberFilter(ownerId)}
                className={`cursor-pointer max-lg:min-h-11 border px-2 py-0.5 text-[11px] font-sans transition-colors ${
                  isSelectedOwner
                    ? "border-bt-red bg-bt-red/20 text-white"
                    : "border-bt-border bg-bt-bg text-bt-muted hover:border-bt-red/60 hover:text-white"
                }`}
              >
                {ownerName}
              </button>
            );
          })}
        </div>
      </td>

      <td
        className={`px-5 py-2.5 text-right font-mono text-sm font-semibold tabular-nums whitespace-nowrap ${
          isFree ? "text-bt-dim" : "text-white"
        }`}
      >
        {formatCatalogPrice(entry.game.rawPrice, sym, region, entry.game.isFree)}
      </td>
    </tr>
  );
});

/** Phone list view: one compact row per game, no sideways scrolling. */
const CatalogPhoneRow = memo(function CatalogPhoneRow({
  entry,
  sym,
  region,
  effectiveMemberFilter,
  onToggleMemberFilter,
}: CatalogCardProps) {
  const isFree = entry.game.isFree || entry.game.rawPrice === 0;
  return (
    <li className="catalog-phone-row-opt px-4 py-3 space-y-2">
      <div className="flex items-center gap-3">
        <div className="h-[43px] w-[92px] shrink-0 overflow-hidden border border-bt-border bg-bt-bg">
          <SteamHeaderArt
            key={entry.game.headerImage}
            src={entry.game.headerImage}
            alt=""
            appid={entry.game.appid}
            variant="thumb"
          />
        </div>
        <div className="min-w-0 flex-1">
          <a
            href={`https://store.steampowered.com/app/${entry.game.appid}`}
            target="_blank"
            rel="noopener noreferrer"
            className="line-clamp-2 font-condensed text-base font-bold leading-tight tracking-wide text-white"
          >
            {entry.game.name}
          </a>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            {entry.isExclusive ? (
              <span className="bg-bt-red px-1.5 py-0.5 font-sans text-xs font-semibold text-white">
                Exclusive
              </span>
            ) : (
              <span className="border border-bt-border bg-bt-bg px-1.5 py-0.5 font-sans text-xs font-semibold tabular-nums text-white">
                Shared ×{entry.ownerNames.length}
              </span>
            )}
            {entry.game.familySharingExcluded && (
              <span className="inline-flex items-center gap-1 border border-amber-400/50 bg-amber-500/15 px-1.5 py-0.5 font-sans text-xs font-semibold text-amber-300">
                <ShieldAlert className="h-3 w-3" />
                Opt-out
              </span>
            )}
          </div>
        </div>
        <div
          className={`shrink-0 text-right font-mono text-sm font-semibold tabular-nums ${
            isFree ? "text-bt-dim" : "text-white"
          }`}
        >
          {formatCatalogPrice(entry.game.rawPrice, sym, region, entry.game.isFree)}
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {entry.ownerIds.map((ownerId, idx) => {
          const ownerName = entry.ownerNames[idx] ?? ownerId;
          const isSelectedOwner = effectiveMemberFilter === ownerId;
          return (
            <button
              key={ownerId}
              type="button"
              onClick={() => onToggleMemberFilter(ownerId)}
              aria-pressed={isSelectedOwner}
              className={`cursor-pointer min-h-11 border px-3 font-sans text-xs transition-colors ${
                isSelectedOwner
                  ? "border-bt-red bg-bt-red/20 text-white"
                  : "border-bt-border bg-bt-bg text-bt-muted"
              }`}
            >
              {ownerName}
            </button>
          );
        })}
      </div>
    </li>
  );
});

export function OverlapAndCatalog({ analysis }: OverlapAndCatalogProps) {
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [filter, setFilter] = useState<OwnershipFilter>("all");
  const [memberFilter, setMemberFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<SortOption>("price-desc");
  // Phones start on the compact list; the art grid is one card per screen there.
  const [viewMode, setViewMode] = useState<ViewMode>(() =>
    typeof window !== "undefined" && window.matchMedia(PHONE_MEDIA_QUERY).matches
      ? "list"
      : "grid"
  );
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_SIZE);

  const sym = analysis.currencySymbol;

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

  const handleMemberChange = (nextMemberId: string) => {
    setMemberFilter(nextMemberId);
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
    { id: "exclusive", label: "Exclusive" },
    { id: "shared", label: "Shared" },
    ...(hasExcludedInCatalog
      ? [{ id: "excluded" as const, label: "Opt-Out" }]
      : []),
  ];

  return (
    <div className="space-y-6">
      {/* N x N Overlap Heatmap Matrix (isolated memoized component) */}
      <OverlapMatrix
        analysis={analysis}
        effectiveMemberFilter={effectiveMemberFilter}
        onToggleMemberFilter={handleToggleMemberFilter}
      />

      {/* Deduplicated Family Game Catalog */}
      <section className="sft-panel bg-bt-border">
        <div className="bg-bt-surface overflow-hidden">
          {/* Header */}
          <div className="border-b border-bt-border bg-bt-elevated/50 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="h-4 w-1 bg-bt-red" aria-hidden="true" />
                <h2 className="font-condensed text-xl font-bold uppercase tracking-wider text-white">
                  Shared Family Catalog
                </h2>
                <span className="p5-tag inline-flex items-center bg-bt-red px-2 py-0.5 font-sans text-[11px] font-semibold text-white">
                  <span className="p5-unskew tabular-nums">
                    {filteredCatalog.length} / {analysis.catalog.length} TITLES
                  </span>
                </span>
              </div>
              <p className="text-xs text-bt-muted">
                Deduplicated library across all active members with raw {analysis.region.toUpperCase()} store valuation.
              </p>
            </div>

            <div className="flex items-center gap-3 self-start sm:self-center">
              <div className="border border-bt-border bg-bt-bg px-3 py-1.5 text-right">
                <div className="font-sans text-[11px] text-bt-dim font-medium">
                  View Value
                </div>
                <div className="font-mono text-sm font-semibold tabular-nums text-white">
                  {formatTotal(filteredTotalValue)}
                </div>
              </div>
            </div>
          </div>

          {/* Filter & Control Toolbar */}
          <div className="border-b border-bt-border bg-bt-elevated/30 px-5 py-3 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            {/* Left group: Search + Ownership segmented buttons */}
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[210px] sm:flex-initial sm:w-64 max-lg:w-full max-lg:min-w-0 max-lg:flex-none">
                <Search className="pointer-events-none h-3.5 w-3.5 text-bt-dim absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => handleQueryChange(e.target.value)}
                  placeholder="Search title or AppID..."
                  aria-label="Search games by title or AppID"
                  className="w-full bg-bt-bg border border-bt-border pl-8 pr-8 py-1.5 max-lg:min-h-11 max-lg:pr-11 font-sans text-xs text-white placeholder:text-bt-dim focus:border-bt-red focus:outline-none transition-colors"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => handleQueryChange("")}
                    aria-label="Clear search"
                    className="cursor-pointer absolute right-2 top-1/2 -translate-y-1/2 p-0.5 max-lg:right-0 max-lg:h-11 max-lg:w-11 max-lg:inline-flex max-lg:items-center max-lg:justify-center text-bt-dim hover:text-white transition-colors"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div
                className="inline-flex border border-bt-border bg-bt-bg p-0.5 max-lg:flex max-lg:w-full"
                role="group"
                aria-label="Filter by ownership"
              >
                {ownershipTabs.map((tab) => {
                  const isActive = effectiveFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => handleFilterChange(tab.id)}
                      className={`cursor-pointer max-lg:min-h-11 px-3 py-1 max-lg:min-h-11 max-lg:flex-1 max-lg:px-1.5 font-condensed text-xs font-bold uppercase tracking-wider transition-colors ${
                        isActive
                          ? "bg-bt-red text-white"
                          : "bg-transparent text-bt-muted hover:text-white"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right group: Member filter + Sort + Grid/List toggle */}
            <div className="flex flex-wrap items-center gap-2.5 max-lg:grid max-lg:grid-cols-2">
              {/* Member Dropdown */}
              <div className="relative flex items-center">
                <Users className="pointer-events-none h-3.5 w-3.5 text-bt-dim absolute left-2.5" />
                <select
                  value={effectiveMemberFilter}
                  onChange={(e) => handleMemberChange(e.target.value)}
                  aria-label="Filter by member"
                  className="cursor-pointer max-lg:min-h-11 bg-bt-bg border border-bt-border pl-8 pr-7 py-1.5 max-lg:min-h-11 max-lg:w-full max-lg:min-w-0 font-sans text-xs text-white focus:border-bt-red focus:outline-none transition-colors"
                >
                  <option value="all">All members</option>
                  {analysis.members.map((m) => (
                    <option key={m.memberId} value={m.memberId}>
                      {m.name} ({m.totalGames})
                    </option>
                  ))}
                </select>
              </div>

              {/* Sort Dropdown */}
              <div className="relative flex items-center">
                <ArrowUpDown className="pointer-events-none h-3.5 w-3.5 text-bt-dim absolute left-2.5" />
                <select
                  value={sortBy}
                  onChange={(e) =>
                    handleSortChange(e.target.value as SortOption)
                  }
                  aria-label="Sort catalog"
                  className="cursor-pointer max-lg:min-h-11 bg-bt-bg border border-bt-border pl-8 pr-7 py-1.5 max-lg:min-h-11 max-lg:w-full max-lg:min-w-0 font-sans text-xs text-white focus:border-bt-red focus:outline-none transition-colors"
                >
                  <option value="price-desc">Price High→Low</option>
                  <option value="title-asc">Title A→Z</option>
                  <option value="shared-desc">Most Shared</option>
                </select>
              </div>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="cursor-pointer max-lg:min-h-11 border border-bt-border bg-bt-bg px-2.5 py-1.5 max-lg:min-h-11 font-sans text-[11px] text-bt-muted hover:border-bt-red hover:text-white transition-colors font-medium"
                >
                  Reset
                </button>
              )}

              {/* Grid / List View Toggle */}
              <div
                className="inline-flex border border-bt-border bg-bt-bg p-0.5 max-lg:flex"
                role="group"
                aria-label="Catalog view mode"
              >
                <button
                  type="button"
                  onClick={() => setViewMode("grid")}
                  title="Art Grid view"
                  aria-pressed={viewMode === "grid"}
                  className={`cursor-pointer max-lg:min-h-11 inline-flex items-center gap-1.5 px-2.5 py-1 max-lg:min-h-11 max-lg:flex-1 max-lg:justify-center font-condensed text-xs font-bold uppercase tracking-wider transition-colors ${
                    viewMode === "grid"
                      ? "bg-bt-red text-white"
                      : "text-bt-muted hover:text-white"
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  <span>Grid</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("list")}
                  title="Compact List view"
                  aria-pressed={viewMode === "list"}
                  className={`cursor-pointer max-lg:min-h-11 inline-flex items-center gap-1.5 px-2.5 py-1 max-lg:min-h-11 max-lg:flex-1 max-lg:justify-center font-condensed text-xs font-bold uppercase tracking-wider transition-colors ${
                    viewMode === "list"
                      ? "bg-bt-red text-white"
                      : "text-bt-muted hover:text-white"
                  }`}
                >
                  <List className="h-3.5 w-3.5" />
                  <span>List</span>
                </button>
              </div>
            </div>
          </div>

          {/* Catalog Content */}
          {filteredCatalog.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <Gamepad2 className="mx-auto mb-3 h-8 w-8 text-bt-dim" />
              <p className="font-condensed text-lg font-bold uppercase tracking-wider text-white">
                No Matching Titles
              </p>
              <p className="mt-1 font-sans text-xs text-bt-muted">
                Adjust your search query, ownership filter, or member selection.
              </p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="cursor-pointer max-lg:min-h-11 mt-4 bg-bt-red px-4 py-1.5 font-condensed text-xs font-bold uppercase tracking-wider text-white hover:bg-bt-red/90 transition-colors"
                >
                  Clear All Filters
                </button>
              )}
            </div>
          ) : viewMode === "grid" ? (
            <div className="p-4 sm:p-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-4">
                {visibleCatalog.map((entry) => (
                  <CatalogGridCard
                    key={entry.game.appid}
                    entry={entry}
                    sym={sym}
                    region={analysis.region}
                    effectiveMemberFilter={effectiveMemberFilter}
                    onToggleMemberFilter={handleToggleMemberFilter}
                  />
                ))}
              </div>
            </div>
          ) : (
            /* Compact High-Density List View */
            <>
            <ul className="lg:hidden divide-y divide-bt-border/60">
              {visibleCatalog.map((entry) => (
                <CatalogPhoneRow
                  key={entry.game.appid}
                  entry={entry}
                  sym={sym}
                  region={analysis.region}
                  effectiveMemberFilter={effectiveMemberFilter}
                  onToggleMemberFilter={handleToggleMemberFilter}
                />
              ))}
            </ul>
            <div className="tier-rail overflow-x-auto max-lg:hidden">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-bt-border bg-bt-bg/90 font-sans text-[11px] text-bt-dim font-medium">
                    <th className="px-5 py-2.5">Title</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Owners</th>
                    <th className="px-5 py-2.5 text-right">Raw Price</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-bt-border/60">
                  {visibleCatalog.map((entry) => (
                    <CatalogListRow
                      key={entry.game.appid}
                      entry={entry}
                      sym={sym}
                      region={analysis.region}
                      effectiveMemberFilter={effectiveMemberFilter}
                      onToggleMemberFilter={handleToggleMemberFilter}
                    />
                  ))}
                </tbody>
              </table>
            </div>
            </>
          )}

          {/* Pagination Footer for Large Libraries */}
          {filteredCatalog.length > visibleCount && (
            <div
              ref={loadMoreRef}
              className="border-t border-bt-border bg-bt-elevated/40 px-5 py-3 flex flex-wrap items-center justify-between gap-3"
            >
              <span className="font-mono text-xs text-bt-muted tabular-nums">
                Showing {visibleCatalog.length} of {filteredCatalog.length} titles
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                  className="cursor-pointer max-lg:min-h-11 bg-bt-red px-3.5 py-1.5 max-lg:min-h-11 font-condensed text-xs font-bold uppercase tracking-wider text-white hover:bg-bt-red/90 transition-colors"
                >
                  Load +{Math.min(PAGE_SIZE, filteredCatalog.length - visibleCount)} More
                </button>
                <button
                  type="button"
                  onClick={() => setVisibleCount(filteredCatalog.length)}
                  className="cursor-pointer max-lg:min-h-11 border border-bt-border bg-bt-bg px-3.5 py-1.5 max-lg:min-h-11 font-condensed text-xs font-bold uppercase tracking-wider text-bt-muted hover:border-bt-red hover:text-white transition-colors"
                >
                  Show All ({filteredCatalog.length})
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
