"use client";

import { useEffect, useState } from "react";
import { formatCardHours, formatCardMoney } from "@/lib/profile-card";
import type {
  FamilyWrappedAchievements,
  FamilyWrappedData,
  PlayerWrappedAchievements,
  PlayerWrappedData,
} from "@/lib/wrapped";
import {
  Award,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Crown,
  Download,
  Gamepad2,
  Layers,
  Loader2,
  Sparkles,
  Trophy,
  Users,
  Wallet,
} from "lucide-react";

export type CardFormat = "landscape" | "story";

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const FAMILY_SLIDES = [
  { id: "01", label: "Squad Overview", icon: Sparkles },
  { id: "02", label: "Co-Op Rotation", icon: Gamepad2 },
  { id: "03", label: "Squad Trophies", icon: Trophy },
  { id: "04", label: "Pool Economics", icon: Wallet },
  { id: "05", label: "Carry Board", icon: Crown },
  { id: "06", label: "Card Export", icon: Layers },
] as const;

const PLAYER_SLIDES = [
  { id: "01", label: "Overview", icon: Sparkles },
  { id: "02", label: "Top Games", icon: Gamepad2 },
  { id: "03", label: "Achievements", icon: Trophy },
  { id: "04", label: "Value Split", icon: Wallet },
  { id: "05", label: "Family Link", icon: Users },
  { id: "06", label: "Card Export", icon: Layers },
] as const;

interface StoryDeckProps {
  mode: "family" | "player";
  playerData: PlayerWrappedData | null;
  familyData: FamilyWrappedData | null;
  cardFormat: CardFormat;
  onCardFormatChange: (fmt: CardFormat) => void;
  cardImageUrl: string | null;
  canShareLink: boolean;
  imageLoading: boolean;
  onImageLoad: () => void;
  onImageError: () => void;
  downloading: boolean;
  onDownloadPng: () => void;
  copiedLink: boolean;
  onCopyShareLink: () => void;
}

export function StoryDeck({
  mode,
  playerData,
  familyData,
  cardFormat,
  onCardFormatChange,
  cardImageUrl,
  canShareLink,
  imageLoading,
  onImageLoad,
  onImageError,
  downloading,
  onDownloadPng,
  copiedLink,
  onCopyShareLink,
}: StoryDeckProps) {
  const [slide, setSlide] = useState(0);
  const slides = mode === "family" ? FAMILY_SLIDES : PLAYER_SLIDES;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowRight") {
        setSlide((s) => Math.min(5, s + 1));
      } else if (e.key === "ArrowLeft") {
        setSlide((s) => Math.max(0, s - 1));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const active = mode === "family" ? familyData : playerData;
  if (!active) return null;

  const prevSlide = () => setSlide((s) => Math.max(0, s - 1));
  const nextSlide = () => setSlide((s) => Math.min(slides.length - 1, s + 1));

  return (
    <section className="rounded-2xl border border-white/10 bg-[#0b0a18]/95 backdrop-blur-md shadow-2xl overflow-hidden">
      {/* Story Progress Bars + Slide Tabs */}
      <div className="border-b border-white/10 bg-black/35 px-4 sm:px-6 pt-4 pb-3 space-y-3">
        <div className="grid grid-cols-6 gap-2">
          {slides.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSlide(idx)}
              aria-label={`Jump to slide ${item.id}: ${item.label}`}
              className="group cursor-pointer max-lg:min-h-11 py-1 text-left focus:outline-none"
            >
              <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 motion-reduce:transition-none ${
                    idx < slide
                      ? "w-full bg-violet-400"
                      : idx === slide
                        ? "w-full bg-gradient-to-r from-violet-500 via-rose-500 to-sky-400"
                        : "w-0 bg-transparent group-hover:w-1/3 group-hover:bg-white/25"
                  }`}
                />
              </div>
              <div className="mt-1.5 hidden xl:flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider">
                <span
                  className={
                    idx === slide
                      ? "text-rose-400 font-bold"
                      : "text-slate-400 group-hover:text-slate-200"
                  }
                >
                  {item.id}
                </span>
                <span
                  className={
                    idx === slide
                      ? "text-white font-semibold truncate"
                      : "text-slate-400 group-hover:text-slate-200 truncate"
                  }
                >
                  {item.label}
                </span>
              </div>
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-slate-300">
            <span className="inline-flex items-center rounded-md bg-rose-500/20 border border-rose-500/40 px-2 py-0.5 text-rose-300 font-bold">
              {slides[slide].id} / 06
            </span>
            <span className="font-semibold text-white">
              {slides[slide].label}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={prevSlide}
              disabled={slide === 0}
              className="cursor-pointer max-lg:min-h-11 inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 font-mono text-xs text-slate-200 hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed transition"
            >
              <ChevronLeft className="w-4 h-4" />
              Prev
            </button>
            <button
              type="button"
              onClick={nextSlide}
              disabled={slide === slides.length - 1}
              className="cursor-pointer max-lg:min-h-11 inline-flex items-center gap-1 rounded-lg border border-violet-400/40 bg-violet-600/30 px-3 py-1.5 font-mono text-xs text-white hover:bg-violet-600/50 disabled:opacity-40 disabled:cursor-not-allowed transition"
            >
              Next
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Slide Body */}
      <div className="relative p-5 sm:p-8 min-h-[440px] bg-[radial-gradient(circle_at_10%_15%,rgba(124,58,237,0.22),transparent_45%),radial-gradient(circle_at_90%_85%,rgba(244,63,94,0.18),transparent_45%)]">
        {slide === 0 && mode === "family" && familyData && (
          <SlideOverviewFamily data={familyData} />
        )}
        {slide === 0 && mode === "player" && playerData && (
          <SlideOverviewPlayer data={playerData} />
        )}

        {slide === 1 && mode === "family" && familyData && (
          <SlideTopGamesFamily data={familyData} />
        )}
        {slide === 1 && mode === "player" && playerData && (
          <SlideTopGamesPlayer data={playerData} />
        )}

        {slide === 2 && mode === "family" && familyData && (
          <SlideAchievementsDeck
            year={familyData.year}
            ach={familyData.achievements}
            isFamily
          />
        )}
        {slide === 2 && mode === "player" && playerData && (
          <SlideAchievementsDeck
            year={playerData.year}
            ach={playerData.achievements}
            isFamily={false}
          />
        )}

        {slide === 3 && mode === "family" && familyData && (
          <SlideValueSplitFamily data={familyData} />
        )}
        {slide === 3 && mode === "player" && playerData && (
          <SlideValueSplitPlayer data={playerData} />
        )}

        {slide === 4 && mode === "family" && familyData && (
          <SlideCarryBoardFamily data={familyData} />
        )}
        {slide === 4 && mode === "player" && playerData && (
          <SlideSquadPlayer data={playerData} />
        )}

        {slide === 5 && (
          <SlideExport
            cardFormat={cardFormat}
            onCardFormatChange={onCardFormatChange}
            cardImageUrl={cardImageUrl}
            canShareLink={canShareLink}
            imageLoading={imageLoading}
            onImageLoad={onImageLoad}
            onImageError={onImageError}
            downloading={downloading}
            onDownloadPng={onDownloadPng}
            copiedLink={copiedLink}
            onCopyShareLink={onCopyShareLink}
          />
        )}
      </div>
    </section>
  );
}

function GlassCard({
  label,
  value,
  sub,
  accentClass = "border-t-violet-400",
}: {
  label: string;
  value: string;
  sub: string;
  accentClass?: string;
}) {
  return (
    <div
      className={`rounded-xl border border-white/10 border-t-2 ${accentClass} bg-white/[0.04] p-4 space-y-1`}
    >
      <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
        {label}
      </p>
      <p className="font-display text-3xl sm:text-4xl tracking-tight text-white">
        {value}
      </p>
      <p className="font-mono text-xs text-slate-300">{sub}</p>
    </div>
  );
}

function SlideOverviewFamily({ data }: { data: FamilyWrappedData }) {
  const rarest = data.achievements?.rarestAchievement;
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
      <div className="lg:col-span-5 rounded-2xl border border-white/15 bg-[#120f26]/85 p-6 space-y-5">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-violet-300">
            {data.memberCount} Active Steam Family Seats
          </p>
          <h2 className="font-display text-4xl sm:text-5xl text-white leading-none mt-1">
            {data.familyName}
          </h2>
        </div>

        <div className="flex flex-wrap gap-2">
          {data.memberAvatars.slice(0, 6).map((m, i) =>
            m.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={m.name + i}
                src={m.avatarUrl}
                alt={m.name}
                title={m.name}
                className="w-12 h-12 rounded-xl border border-violet-400/50 object-cover"
              />
            ) : (
              <div
                key={m.name + i}
                title={m.name}
                className="w-12 h-12 rounded-xl border border-violet-400/50 bg-white/5 flex items-center justify-center font-display text-lg text-white"
              >
                {m.name.slice(0, 2).toUpperCase()}
              </div>
            )
          )}
        </div>

        <div className="rounded-xl border border-violet-400/40 bg-violet-500/15 p-4 space-y-1">
          <p className="font-mono text-[11px] uppercase tracking-widest text-violet-300">
            {data.year} Squad Archetype
          </p>
          <p className="font-display text-3xl text-white tracking-wide">
            {data.archetype.title}
          </p>
          <p className="text-sm text-slate-200">{data.archetype.subtitle}</p>
        </div>

        {data.mvpContributor && (
          <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-4 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-mono text-[10px] uppercase tracking-widest text-amber-300">
                Top Pool Carry
              </p>
              <p className="font-display text-2xl text-white truncate">
                {data.mvpContributor.name}
              </p>
            </div>
            <span className="font-display text-2xl text-amber-300 shrink-0">
              {data.mvpContributor.sharePercent}% Share
            </span>
          </div>
        )}
      </div>

      <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
        <GlassCard
          label="Shared Family Pool"
          value={String(data.uniqueCatalogGames)}
          sub="unique shareable games unlocked"
          accentClass="border-t-rose-500"
        />
        <GlassCard
          label="Pooled Catalog Value"
          value={formatCardMoney(data.uniqueCatalogValue, data.region)}
          sub={`${formatCardMoney(data.overlapValue, data.region)} duplicate overlap saved`}
          accentClass="border-t-emerald-400"
        />
        <GlassCard
          label={`Booted in ${data.year}`}
          value={data.hasLastPlayedData ? String(data.gamesTouchedInYear) : "Hidden"}
          sub={
            data.sharedObsessionsCount > 0
              ? `${data.sharedObsessionsCount} games co-played by 2+ members`
              : "unique titles booted by squad"
          }
          accentClass="border-t-violet-400"
        />
        <GlassCard
          label={rarest ? "Rarest Squad Trophy" : "Combined Squad Hours"}
          value={
            rarest
              ? `${rarest.globalPercent}%`
              : formatCardHours(data.combinedLifetimeHours)
          }
          sub={
            rarest
              ? `${rarest.unlockedBy} • ${rarest.name}`
              : `${formatCardHours(data.combinedLifetimeHours)} lifetime across squad`
          }
          accentClass={rarest ? "border-t-amber-400" : "border-t-sky-400"}
        />
      </div>
    </div>
  );
}

function SlideOverviewPlayer({ data }: { data: PlayerWrappedData }) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
      <div className="lg:col-span-5 rounded-2xl border border-white/15 bg-[#120f26]/85 p-6 space-y-5">
        <div className="flex items-center gap-4">
          {data.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={data.avatarUrl}
              alt={data.personaName}
              className="w-20 h-20 rounded-2xl border-2 border-violet-400 object-cover"
            />
          ) : (
            <div className="w-20 h-20 rounded-2xl border-2 border-violet-400 bg-violet-500/20 flex items-center justify-center font-display text-3xl text-white">
              {data.personaName.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div>
            <p className="font-mono text-xs uppercase tracking-widest text-violet-300">
              {data.steamLevel !== null
                ? `Steam Level ${data.steamLevel}`
                : "Solo Quick Wrapped"}
            </p>
            <h2 className="font-display text-4xl text-white leading-none mt-1">
              {data.personaName}
            </h2>
          </div>
        </div>

        <div className="rounded-xl border border-violet-400/40 bg-violet-500/15 p-4 space-y-1">
          <p className="font-mono text-[11px] uppercase tracking-widest text-violet-300">
            {data.year} Player Archetype
          </p>
          <p className="font-display text-3xl text-white tracking-wide">
            {data.archetype.title}
          </p>
          <p className="text-sm text-slate-200">{data.archetype.subtitle}</p>
        </div>
      </div>

      <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
        <GlassCard
          label={`Booted in ${data.year}`}
          value={data.hasLastPlayedData ? String(data.gamesTouchedInYear) : "Hidden"}
          sub={`out of ${data.totalGames} owned games`}
          accentClass="border-t-rose-500"
        />
        <GlassCard
          label="Lifetime Playtime"
          value={formatCardHours(data.totalLifetimeHours)}
          sub={`${data.unplayedGames} unplayed games in backlog`}
          accentClass="border-t-sky-400"
        />
        <GlassCard
          label="Total Library Value"
          value={formatCardMoney(data.totalRawValue, data.region)}
          sub={`${formatCardMoney(data.shareableRawValue, data.region)} shareable`}
          accentClass="border-t-emerald-400"
        />
        <GlassCard
          label="Rarest 2026 Trophy"
          value={
            data.achievements?.rarestAchievement
              ? `${data.achievements.rarestAchievement.globalPercent}%`
              : `${data.shareableGames}`
          }
          sub={
            data.achievements?.rarestAchievement
              ? data.achievements.rarestAchievement.name
              : "shareable titles in library"
          }
          accentClass="border-t-amber-400"
        />
      </div>
    </div>
  );
}

function SlideTopGamesFamily({ data }: { data: FamilyWrappedData }) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-rose-400">
            Slide 02 • Shared Obsessions &amp; Squad Rotation
          </p>
          <h3 className="font-display text-3xl sm:text-4xl text-white">
            Most-Played Games Across {data.familyName}
          </h3>
        </div>
        {data.sharedObsessionsCount > 0 && (
          <span className="rounded-full border border-emerald-400/40 bg-emerald-500/10 px-3 py-1 font-mono text-xs text-emerald-300">
            {data.sharedObsessionsCount} games co-played by 2+ members in {data.year}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {data.spotlightGames.map((g, i) => (
          <div
            key={g.appid}
            className="flex items-center gap-4 rounded-xl border border-white/10 bg-white/[0.04] p-3 hover:border-violet-400/40 transition"
          >
            <span className="font-display text-2xl text-rose-400 w-7 text-center">
              {String(i + 1).padStart(2, "0")}
            </span>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={g.headerImage}
              alt={g.name}
              className="w-24 h-11 rounded-md object-cover border border-white/10 shrink-0"
            />
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="font-semibold text-white truncate">{g.name}</p>
              <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs text-slate-300">
                {g.touchedInYearCount >= 2 ? (
                  <span className="rounded bg-emerald-500/20 border border-emerald-400/40 px-1.5 py-0.2 text-[10px] font-bold text-emerald-300 uppercase">
                    {g.touchedInYearCount} played in {data.year}
                  </span>
                ) : g.touchedInYearCount === 1 ? (
                  <span className="text-violet-300">Booted in {data.year}</span>
                ) : null}
                <span>
                  {g.ownerCount} {g.ownerCount === 1 ? "owner" : "owners"} •{" "}
                  {formatCardMoney(g.rawPrice, data.region)}
                </span>
              </div>
            </div>
            <div className="font-display text-2xl text-white shrink-0">
              {formatCardHours(g.combinedLifetimeHours)}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function SlideTopGamesPlayer({ data }: { data: PlayerWrappedData }) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-rose-400">
            Slide 02 • Rotation
          </p>
          <h3 className="font-display text-3xl sm:text-4xl text-white">
            {data.hasLastPlayedData
              ? `Top ${data.year} Games`
              : "Top Lifetime Games"}
          </h3>
        </div>
        <span className="font-mono text-xs text-slate-400">
          Steam reports lifetime hours + last-played timestamp
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {data.spotlightGames.map((g, i) => (
          <div
            key={g.appid}
            className="flex items-center gap-4 rounded-xl border border-white/10 bg-white/[0.04] p-3"
          >
            <span className="font-display text-2xl text-rose-400 w-7 text-center">
              {String(i + 1).padStart(2, "0")}
            </span>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={g.headerImage}
              alt={g.name}
              className="w-24 h-11 rounded-md object-cover border border-white/10 shrink-0"
            />
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-white truncate">{g.name}</p>
              <p className="font-mono text-xs text-slate-300">
                {g.touchedInYear ? "Booted in 2026" : "Lifetime pick"} •{" "}
                {g.isFree ? "Free" : formatCardMoney(g.rawPrice, data.region)}
              </p>
            </div>
            <div className="font-display text-2xl text-white shrink-0">
              {formatCardHours(g.playtimeHours)}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function SlideAchievementsDeck({
  year,
  ach,
  isFamily,
}: {
  year: number;
  ach: FamilyWrappedAchievements | PlayerWrappedAchievements | null;
  isFamily: boolean;
}) {
  const maxMonth = ach ? Math.max(1, ...ach.monthlyUnlocks) : 1;
  const rarest = ach?.rarestAchievement ?? null;
  const unlockedBy =
    rarest && "unlockedBy" in rarest && typeof rarest.unlockedBy === "string"
      ? rarest.unlockedBy
      : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-amber-400">
            Slide 03 • {isFamily ? "Squad Trophies & Monthly Pulse" : "Trophies & Monthly Pulse"}
          </p>
          <h3 className="font-display text-3xl sm:text-4xl text-white">
            {isFamily
              ? `${year} Squad Achievements & Rarest Unlock`
              : `${year} Achievements & Rarest Unlock`}
          </h3>
        </div>
        {ach && (
          <span className="font-mono text-xs text-slate-300">
            Scanned {ach.scannedGames} top {isFamily ? "member-game pairs" : "games"}
          </span>
        )}
      </div>

      {!ach ? (
        <div className="rounded-xl border border-white/10 bg-white/[0.04] p-6 text-slate-300 text-sm">
          Steam achievement details were private or unavailable for these
          profiles. Ensure Steam &ldquo;Game details&rdquo; are set to Public to
          unlock monthly unlock charts and the rarest {year} trophy.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 space-y-4">
            {rarest ? (
              <div className="rounded-2xl border border-amber-400/40 bg-amber-500/10 p-5 space-y-2">
                <div className="flex items-center justify-between font-mono text-xs uppercase tracking-wider text-amber-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Award className="w-4 h-4" />
                    Rarest {year} Trophy
                  </span>
                  <span className="rounded bg-amber-400/20 px-2 py-0.5 font-bold">
                    {rarest.globalPercent}% Global
                  </span>
                </div>
                <p className="font-display text-3xl text-white leading-tight">
                  {rarest.name}
                </p>
                <p className="text-sm text-slate-200">
                  {rarest.gameName}
                  {unlockedBy ? (
                    <span className="text-amber-300 font-semibold">
                      {" "}
                      • Unlocked by {unlockedBy}
                    </span>
                  ) : null}
                </p>
                {rarest.description && (
                  <p className="text-xs text-slate-300 pt-1">
                    {rarest.description}
                  </p>
                )}
              </div>
            ) : (
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5 text-sm text-slate-300">
                No {year} achievement unlock timestamps found across the scanned
                top rotation titles.
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <GlassCard
                label={`Unlocked in ${year}`}
                value={String(ach.totalUnlockedInYear)}
                sub={isFamily ? "squad trophies earned" : "achievements earned"}
                accentClass="border-t-amber-400"
              />
              <GlassCard
                label="Perfected (100%)"
                value={String(ach.perfectedGames)}
                sub={`across ${ach.scannedGames} scanned`}
                accentClass="border-t-emerald-400"
              />
            </div>
          </div>

          <div className="lg:col-span-7 rounded-2xl border border-white/10 bg-white/[0.04] p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between mb-4">
              <p className="font-mono text-xs uppercase tracking-wider text-slate-300">
                {isFamily ? `Squad Monthly Unlocks (${year})` : `Monthly Unlocks (${year})`}
              </p>
              <p className="font-mono text-xs text-violet-300">
                Peak: {Math.max(...ach.monthlyUnlocks)} / mo
              </p>
            </div>

            <div className="grid grid-cols-12 gap-2 items-end h-44 pt-4">
              {ach.monthlyUnlocks.map((count, idx) => {
                const pct = Math.round((count / maxMonth) * 100);
                return (
                  <div
                    key={MONTHS[idx]}
                    className="flex flex-col items-center justify-end h-full gap-1.5"
                  >
                    <span className="font-mono text-[10px] text-slate-300">
                      {count > 0 ? count : ""}
                    </span>
                    <div className="w-full flex-1 flex items-end">
                      <div
                        style={{
                          height: `${Math.max(count > 0 ? 10 : 4, pct)}%`,
                        }}
                        className={`w-full rounded-t-md transition-all ${
                          count > 0
                            ? "bg-gradient-to-t from-violet-600 via-rose-500 to-amber-400"
                            : "bg-white/10"
                        }`}
                      />
                    </div>
                    <span className="font-mono text-[10px] uppercase text-slate-400">
                      {MONTHS[idx]}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SlideValueSplitFamily({ data }: { data: FamilyWrappedData }) {
  const { activeYearValue, dormantPlayedValue, unplayedValue } =
    data.valueSplit;
  const total = Math.max(
    1,
    activeYearValue + dormantPlayedValue + unplayedValue
  );
  const activePct = Math.round((activeYearValue / total) * 100);
  const dormantPct = Math.round((dormantPlayedValue / total) * 100);
  const unplayedPct = Math.max(0, 100 - activePct - dormantPct);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-emerald-400">
            Slide 04 • Pool Economics &amp; Backlog Split
          </p>
          <h3 className="font-display text-3xl sm:text-4xl text-white">
            {formatCardMoney(data.uniqueCatalogValue, data.region)} Shared Pool •{" "}
            {formatCardMoney(data.overlapValue, data.region)} Overlap Saved
          </h3>
        </div>
        <span className="font-mono text-xs text-slate-300">
          Sum of solo copies: {formatCardMoney(data.sumCopiesValue, data.region)}
        </span>
      </div>

      <div className="h-6 w-full rounded-full overflow-hidden bg-white/10 flex border border-white/10">
        <div
          style={{ width: `${activePct}%` }}
          className="bg-emerald-400 h-full"
          title={`Active ${data.year}: ${activePct}%`}
        />
        <div
          style={{ width: `${dormantPct}%` }}
          className="bg-violet-500 h-full"
          title={`Dormant played: ${dormantPct}%`}
        />
        <div
          style={{ width: `${unplayedPct}%` }}
          className="bg-rose-500/80 h-full"
          title={`Unplayed squad backlog: ${unplayedPct}%`}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <GlassCard
          label={`Active ${data.year} Pool`}
          value={formatCardMoney(activeYearValue, data.region)}
          sub={`${activePct}% booted by at least 1 member in ${data.year}`}
          accentClass="border-t-emerald-400"
        />
        <GlassCard
          label="Dormant Played Pool"
          value={formatCardMoney(dormantPlayedValue, data.region)}
          sub={`${dormantPct}% played in earlier years`}
          accentClass="border-t-violet-400"
        />
        <GlassCard
          label="Untouched Squad Backlog"
          value={formatCardMoney(unplayedValue, data.region)}
          sub={`${unplayedPct}% (${data.unplayedPoolGames} shared games at 0h)`}
          accentClass="border-t-rose-500"
        />
      </div>
    </div>
  );
}

function SlideValueSplitPlayer({ data }: { data: PlayerWrappedData }) {
  const { activeYearValue, dormantPlayedValue, unplayedValue } =
    data.valueSplit;
  const total = Math.max(
    1,
    activeYearValue + dormantPlayedValue + unplayedValue
  );
  const activePct = Math.round((activeYearValue / total) * 100);
  const dormantPct = Math.round((dormantPlayedValue / total) * 100);
  const unplayedPct = Math.max(0, 100 - activePct - dormantPct);

  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono text-xs uppercase tracking-widest text-emerald-400">
          Slide 04 • Library Value Split
        </p>
        <h3 className="font-display text-3xl sm:text-4xl text-white">
          Active {data.year} Value vs Dormant Backlog
        </h3>
      </div>

      <div className="h-6 w-full rounded-full overflow-hidden bg-white/10 flex border border-white/10">
        <div
          style={{ width: `${activePct}%` }}
          className="bg-emerald-400 h-full"
        />
        <div
          style={{ width: `${dormantPct}%` }}
          className="bg-violet-500 h-full"
        />
        <div
          style={{ width: `${unplayedPct}%` }}
          className="bg-rose-500/80 h-full"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <GlassCard
          label={`Active ${data.year} Value`}
          value={formatCardMoney(activeYearValue, data.region)}
          sub={`${activePct}% of library value booted in ${data.year}`}
          accentClass="border-t-emerald-400"
        />
        <GlassCard
          label="Dormant Played"
          value={formatCardMoney(dormantPlayedValue, data.region)}
          sub={`${dormantPct}% played in previous years`}
          accentClass="border-t-violet-400"
        />
        <GlassCard
          label="Unplayed Backlog"
          value={formatCardMoney(unplayedValue, data.region)}
          sub={`${unplayedPct}% (${data.unplayedGames} games at 0h)`}
          accentClass="border-t-rose-500"
        />
      </div>
    </div>
  );
}

function SlideCarryBoardFamily({ data }: { data: FamilyWrappedData }) {
  const badgeStyles: Record<
    FamilyWrappedData["memberStandings"][number]["roleBadge"],
    string
  > = {
    "THE CARRY": "border-amber-400/50 bg-amber-500/20 text-amber-300",
    "CORE PILLAR": "border-emerald-400/50 bg-emerald-500/15 text-emerald-300",
    "FAIR SHARE": "border-sky-400/40 bg-sky-500/15 text-sky-300",
    "POOL RIDER": "border-rose-400/40 bg-rose-500/15 text-rose-300",
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-amber-400">
            Slide 05 • Squad Fairness &amp; Contribution Ledger
          </p>
          <h3 className="font-display text-3xl sm:text-4xl text-white">
            Who Carried {data.familyName} in {data.year}?
          </h3>
        </div>
        <span className="font-mono text-xs text-slate-400">
          Ranked by shareable library value contributed
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {data.memberStandings.map((m, idx) => (
          <div
            key={m.steamId64 || m.memberId}
            className={`rounded-xl border p-3.5 space-y-2.5 ${
              idx === 0
                ? "border-amber-400/50 bg-amber-500/[0.08]"
                : "border-white/10 bg-white/[0.04]"
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="font-display text-2xl text-slate-400 w-6">
                  #{idx + 1}
                </span>
                {m.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={m.avatarUrl}
                    alt={m.name}
                    className="w-10 h-10 rounded-xl object-cover border border-white/15 shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center font-display text-base text-white shrink-0">
                    {m.name.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="font-semibold text-white truncate">{m.name}</p>
                  <p className="font-mono text-[11px] text-slate-300">
                    {formatCardMoney(m.totalRawValue, data.region)} •{" "}
                    {m.exclusiveGames} exclusives
                  </p>
                </div>
              </div>

              <span
                className={`shrink-0 rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${
                  badgeStyles[m.roleBadge]
                }`}
              >
                {m.roleBadge}
              </span>
            </div>

            <div className="space-y-1">
              <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  style={{ width: `${Math.min(100, Math.max(4, m.sharePercent))}%` }}
                  className={
                    idx === 0
                      ? "h-full bg-amber-400 rounded-full"
                      : "h-full bg-violet-400 rounded-full"
                  }
                />
              </div>
              <div className="flex items-center justify-between font-mono text-[11px] text-slate-400">
                <span>{m.sharePercent}% of pool value</span>
                <span>
                  {data.hasLastPlayedData
                    ? `${m.gamesTouchedInYear} booted in ${data.year} • `
                    : ""}
                  {formatCardHours(m.lifetimeHours)}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function SlideSquadPlayer({ data }: { data: PlayerWrappedData }) {
  return (
    <div className="space-y-5">
      <div>
        <p className="font-mono text-xs uppercase tracking-widest text-sky-400">
          Slide 05 • Family Context
        </p>
        <h3 className="font-display text-3xl sm:text-4xl text-white">
          Steam Family Spotlight
        </h3>
      </div>

      {data.familySpotlight ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <GlassCard
            label="Saved Family"
            value={data.familySpotlight.familyName}
            sub={`${data.familySpotlight.memberCount} active members`}
            accentClass="border-t-sky-400"
          />
          <GlassCard
            label="Shared Pool"
            value={String(data.familySpotlight.uniqueFamilyGames)}
            sub={formatCardMoney(
              data.familySpotlight.familyCatalogValue,
              data.region
            )}
            accentClass="border-t-emerald-400"
          />
          <GlassCard
            label="Your Contribution"
            value={
              data.familySpotlight.playerSharePercent !== null
                ? `${data.familySpotlight.playerSharePercent}%`
                : "Active"
            }
            sub="share of family pool value"
            accentClass="border-t-violet-400"
          />
        </div>
      ) : (
        <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-6 space-y-2">
          <p className="text-white font-semibold">
            Want the full 6-player squad Wrapped?
          </p>
          <p className="text-sm text-slate-300">
            Switch to the primary{" "}
            <span className="text-white font-semibold">
              Steam Family Wrapped
            </span>{" "}
            tab on the left and paste 2–6 friends&apos; Steam profiles to reveal
            your squad MVP, overlap savings, and co-played 2026 games.
          </p>
        </div>
      )}
    </div>
  );
}

function SlideExport({
  cardFormat,
  onCardFormatChange,
  cardImageUrl,
  canShareLink,
  imageLoading,
  onImageLoad,
  onImageError,
  downloading,
  onDownloadPng,
  copiedLink,
  onCopyShareLink,
}: Omit<StoryDeckProps, "mode" | "playerData" | "familyData">) {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-violet-300">
            Slide 06 • Shareable Card Export
          </p>
          <h3 className="font-display text-3xl sm:text-4xl text-white">
            Download Hybrid A+C Card
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-white/15 bg-black/40 p-1">
            <button
              type="button"
              onClick={() => onCardFormatChange("landscape")}
              className={`cursor-pointer max-lg:min-h-11 rounded-md px-3 py-1.5 font-mono text-xs transition ${
                cardFormat === "landscape"
                  ? "bg-violet-600 text-white font-semibold"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              16:9 Card (1200×675)
            </button>
            <button
              type="button"
              onClick={() => onCardFormatChange("story")}
              className={`cursor-pointer max-lg:min-h-11 rounded-md px-3 py-1.5 font-mono text-xs transition ${
                cardFormat === "story"
                  ? "bg-rose-600 text-white font-semibold"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              9:16 Story (1080×1920)
            </button>
          </div>

          <button
            type="button"
            onClick={onDownloadPng}
            disabled={downloading || !cardImageUrl}
            className="cursor-pointer max-lg:min-h-11 inline-flex items-center gap-2 rounded-lg bg-rose-600 hover:bg-rose-500 px-4 py-2 font-mono text-xs font-semibold text-white disabled:opacity-50 transition"
          >
            {downloading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            Download PNG
          </button>

          {canShareLink && (
            <button
              type="button"
              onClick={onCopyShareLink}
              className="cursor-pointer max-lg:min-h-11 inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 px-4 py-2 font-mono text-xs text-slate-200 transition"
            >
              {copiedLink ? (
                <>
                  <Check className="w-4 h-4 text-emerald-400" />
                  Copied Link
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  Copy Share Link
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {cardImageUrl && (
        <div className="relative rounded-xl border border-white/15 bg-black/50 p-3 flex items-center justify-center overflow-hidden">
          {imageLoading && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/60 backdrop-blur-sm">
              <Loader2 className="w-6 h-6 animate-spin text-violet-400" />
            </div>
          )}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={cardImageUrl}
            alt="SteamFT 2026 Wrapped Card"
            onLoad={onImageLoad}
            onError={onImageError}
            className={
              cardFormat === "story"
                ? "max-h-[640px] w-auto rounded-lg shadow-2xl border border-white/10"
                : "w-full max-w-4xl h-auto rounded-lg shadow-2xl border border-white/10"
            }
          />
        </div>
      )}
    </div>
  );
}
