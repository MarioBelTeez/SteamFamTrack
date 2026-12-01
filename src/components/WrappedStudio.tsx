"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { RegionSelect } from "@/components/RegionSelect";
import { SiteFooter } from "@/components/SiteFooter";
import { HeaderThemeSwitcher } from "@/components/ThemePicker";
import { formatCardHours, formatCardMoney } from "@/lib/profile-card";
import { STEAM_REGIONS, type SteamRegion } from "@/lib/types";
import type { FamilyWrappedData, PlayerWrappedData } from "@/lib/wrapped";
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Copy,
  Download,
  Loader2,
  LogIn,
  Search,
  Sparkles,
  Trophy,
  User,
  Users,
  XCircle,
} from "lucide-react";

type WrappedMode = "player" | "family";

interface AuthMeUser {
  steamId64: string;
  personaName: string;
  avatarUrl: string;
}

interface SavedFamilyShortcut {
  slug: string;
  name: string;
  role: "active" | "waitlist";
}

export function WrappedStudio({ hasApiKey }: { hasApiKey: boolean }) {
  const searchParams = useSearchParams();

  const initialRegion: SteamRegion = (() => {
    const raw = searchParams.get("region") as SteamRegion | null;
    return raw && raw in STEAM_REGIONS ? raw : "ma";
  })();
  const initialSlug = searchParams.get("slug") || "";
  const initialSteam =
    searchParams.get("steam") || searchParams.get("query") || "";
  const initialMode: WrappedMode =
    searchParams.get("mode") === "family" || Boolean(initialSlug)
      ? "family"
      : "player";

  const [mode, setMode] = useState<WrappedMode>(initialMode);
  const [region, setRegion] = useState<SteamRegion>(initialRegion);
  const [playerQuery, setPlayerQuery] = useState(initialSteam);
  const [selectedSlug, setSelectedSlug] = useState(initialSlug);

  const [steamUser, setSteamUser] = useState<AuthMeUser | null>(null);
  const [savedFamilies, setSavedFamilies] = useState<SavedFamilyShortcut[]>([]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [playerData, setPlayerData] = useState<PlayerWrappedData | null>(null);
  const [familyData, setFamilyData] = useState<FamilyWrappedData | null>(null);

  const [downloading, setDownloading] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [imageLoading, setImageLoading] = useState(false);

  const loadPlayer = useCallback(
    async (targetQuery: string, targetRegion: SteamRegion) => {
      const q = targetQuery.trim();
      if (!q) return;
      setLoading(true);
      setError(null);
      setImageLoading(true);
      try {
        const res = await fetch(
          `/api/wrapped/player?query=${encodeURIComponent(
            q
          )}&region=${encodeURIComponent(targetRegion)}`
        );
        const json = (await res.json().catch(() => ({}))) as {
          wrapped?: PlayerWrappedData;
          error?: string;
        };
        if (!res.ok || !json.wrapped) {
          throw new Error(json.error || "Failed to generate Player Wrapped.");
        }
        setPlayerData(json.wrapped);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Failed to generate Player Wrapped."
        );
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const loadFamily = useCallback(
    async (slug: string, targetRegion: SteamRegion) => {
      const s = slug.trim();
      if (!s) return;
      setLoading(true);
      setError(null);
      setImageLoading(true);
      try {
        const res = await fetch(
          `/api/wrapped/family?slug=${encodeURIComponent(
            s
          )}&region=${encodeURIComponent(targetRegion)}`
        );
        const json = (await res.json().catch(() => ({}))) as {
          wrapped?: FamilyWrappedData;
          error?: string;
        };
        if (!res.ok || !json.wrapped) {
          throw new Error(json.error || "Failed to generate Family Wrapped.");
        }
        setFamilyData(json.wrapped);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Failed to generate Family Wrapped."
        );
      } finally {
        setLoading(false);
      }
    },
    []
  );

  // Hydrate logged-in user + saved families and trigger initial URL-requested fetch
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (hasApiKey) {
        if (initialMode === "family" && initialSlug) {
          void loadFamily(initialSlug, initialRegion);
        } else if (initialMode === "player" && initialSteam) {
          void loadPlayer(initialSteam, initialRegion);
        }
      }

      try {
        const [meRes, famRes] = await Promise.all([
          fetch("/api/auth/me"),
          fetch("/api/me/families"),
        ]);
        if (cancelled) return;
        const meJson = (await meRes.json().catch(() => ({}))) as {
          user?: AuthMeUser | null;
        };
        const famJson = (await famRes.json().catch(() => ({}))) as {
          families?: SavedFamilyShortcut[];
        };
        if (meJson.user) setSteamUser(meJson.user);
        if (Array.isArray(famJson.families)) {
          setSavedFamilies(famJson.families);
          if (!initialSlug && famJson.families.length > 0) {
            const first = famJson.families[0].slug;
            setSelectedSlug(first);
            if (initialMode === "family" && hasApiKey) {
              void loadFamily(first, initialRegion);
            }
          }
        }
      } catch {
        // Non-fatal
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cardImageUrl = useMemo(() => {
    if (mode === "player" && playerData) {
      return `/api/og/wrapped?query=${encodeURIComponent(
        playerData.steamId64
      )}&region=${encodeURIComponent(playerData.region)}`;
    }
    if (mode === "family" && familyData) {
      return `/api/og/wrapped/family?slug=${encodeURIComponent(
        familyData.slug
      )}&region=${encodeURIComponent(familyData.region)}`;
    }
    return null;
  }, [mode, playerData, familyData]);

  const sharePageUrl = useMemo(() => {
    if (typeof window === "undefined") return "https://steamft.com/wrapped";
    const base = `${window.location.origin}/wrapped`;
    if (mode === "player" && playerData) {
      return `${base}?steam=${encodeURIComponent(
        playerData.steamId64
      )}&region=${encodeURIComponent(playerData.region)}`;
    }
    return base;
  }, [mode, playerData]);

  const handlePlayerSubmit = (e: FormEvent) => {
    e.preventDefault();
    void loadPlayer(playerQuery, region);
  };

  const handleRegionChange = (next: SteamRegion) => {
    setRegion(next);
    if (mode === "player" && playerData) {
      void loadPlayer(playerData.steamId64, next);
    } else if (mode === "family" && selectedSlug) {
      void loadFamily(selectedSlug, next);
    }
  };

  const handleDownloadPng = async () => {
    if (!cardImageUrl || downloading) return;
    setDownloading(true);
    try {
      const res = await fetch(cardImageUrl);
      if (!res.ok) throw new Error("Failed to render PNG card");
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objUrl;
      a.download =
        mode === "player" && playerData
          ? `steamft-wrapped-2026-${playerData.personaName
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, "-")}.png`
          : `steamft-family-wrapped-2026-${
              familyData?.slug || "family"
            }.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objUrl);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not download card image."
      );
    } finally {
      setDownloading(false);
    }
  };

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(sharePageUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-bt-bg text-bt-text relative overflow-x-hidden">
      {/* Top Bar */}
      <header className="relative z-20 border-b border-bt-border bg-bt-surface/90 backdrop-blur">
        <div className="mx-auto w-full max-w-[1720px] px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/"
              className="inline-flex items-center gap-2 text-bt-muted hover:text-white transition-colors font-mono text-xs uppercase tracking-wider"
            >
              <ArrowLeft className="h-4 w-4 text-bt-red" />
              <span className="hidden sm:inline">Launchpad</span>
            </Link>
            <span className="text-bt-border">/</span>
            <div className="flex items-center gap-2 min-w-0">
              <span className="px-2 py-0.5 bg-bt-red text-white font-mono text-[10px] font-bold uppercase tracking-[0.18em]">
                2026 WRAPPED
              </span>
              <span className="font-display text-xl sm:text-2xl tracking-wide text-white truncate">
                STEAMFT YEAR IN REVIEW
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <HeaderThemeSwitcher />
            {steamUser ? (
              <div className="hidden sm:flex items-center gap-2 px-2.5 py-1.5 bg-bt-bg border border-bt-border font-mono text-xs text-white">
                {steamUser.avatarUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={steamUser.avatarUrl}
                    alt=""
                    className="h-5 w-5 object-cover border border-bt-red"
                  />
                )}
                <span className="max-w-[140px] truncate">
                  {steamUser.personaName}
                </span>
              </div>
            ) : (
              <a
                href="/api/auth/steam?returnTo=/wrapped"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-bt-elevated hover:bg-bt-red border border-bt-border hover:border-bt-red font-mono text-xs uppercase tracking-wider text-white transition-colors"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Sign in</span>
              </a>
            )}
          </div>
        </div>
      </header>

      {/* Wide 2-Column Editorial Studio */}
      <main className="relative z-10 mx-auto w-full max-w-[1720px] flex-1 px-4 sm:px-6 lg:px-8 py-6 lg:py-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
          {/* Left Column (5 cols): Controls + Honest Breakdown */}
          <section className="lg:col-span-5 space-y-5">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.2em] text-amber-400">
                <Sparkles className="h-3.5 w-3.5" />
                <span>PLAYER CARD + FULL STEAM FAMILY CARD</span>
              </div>
              <h1 className="font-display text-4xl sm:text-5xl text-white tracking-wide leading-[0.95]">
                YOUR 2026 STEAM &amp; FAMILY WRAPPED
              </h1>
              <p className="text-sm text-bt-muted leading-relaxed">
                Generate a watermarked 1200×675 share card from any public Steam
                profile — or pull your saved Steam Family squad&apos;s combined
                2026 rotation, pool value, and top contributor.
              </p>
            </div>

            {/* Mode Switcher */}
            <div
              role="tablist"
              aria-label="Wrapped card mode"
              className="grid grid-cols-2 gap-2 p-1 bg-bt-surface border border-bt-border"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === "player"}
                onClick={() => {
                  setMode("player");
                  setError(null);
                }}
                className={`cursor-pointer flex items-center justify-center gap-2 py-2.5 px-3 font-condensed text-sm font-bold uppercase tracking-wider transition-colors ${
                  mode === "player"
                    ? "bg-bt-red text-white"
                    : "text-bt-muted hover:text-white hover:bg-bt-elevated"
                }`}
              >
                <User className="h-4 w-4" />
                <span>Player Wrapped</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "family"}
                onClick={() => {
                  setMode("family");
                  setError(null);
                  if (
                    hasApiKey &&
                    !familyData &&
                    !loading &&
                    (selectedSlug || savedFamilies[0]?.slug)
                  ) {
                    const slugToLoad = selectedSlug || savedFamilies[0].slug;
                    setSelectedSlug(slugToLoad);
                    void loadFamily(slugToLoad, region);
                  }
                }}
                className={`cursor-pointer flex items-center justify-center gap-2 py-2.5 px-3 font-condensed text-sm font-bold uppercase tracking-wider transition-colors ${
                  mode === "family"
                    ? "bg-bt-red text-white"
                    : "text-bt-muted hover:text-white hover:bg-bt-elevated"
                }`}
              >
                <Users className="h-4 w-4" />
                <span>Family Wrapped</span>
              </button>
            </div>

            {/* Generator Form Card */}
            <div className="bg-bt-surface border border-bt-border p-5 space-y-4">
              {!hasApiKey && (
                <div className="border border-amber-500/40 bg-amber-500/10 p-3 font-mono text-xs text-amber-200">
                  STEAM_API_KEY is not configured in this local environment. Live
                  Steam lookups work on steamft.com.
                </div>
              )}

              {mode === "player" ? (
                <form onSubmit={handlePlayerSubmit} className="space-y-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="wrapped-steam-input"
                      className="block font-mono text-[11px] uppercase tracking-wider text-bt-muted"
                    >
                      Steam Profile URL, Vanity ID, or SteamID64
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="wrapped-steam-input"
                        type="text"
                        value={playerQuery}
                        onChange={(e) => setPlayerQuery(e.target.value)}
                        placeholder="https://steamcommunity.com/id/yourname"
                        className="flex-1 min-w-0 bg-bt-bg border border-bt-border focus:border-bt-red px-3 py-2.5 font-mono text-xs text-white placeholder:text-bt-dim outline-none"
                      />
                      <button
                        type="submit"
                        disabled={loading || !playerQuery.trim() || !hasApiKey}
                        className="cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-2 px-4 py-2.5 bg-bt-red hover:bg-bt-red/90 text-white font-condensed font-bold uppercase tracking-wider text-sm transition-colors shrink-0"
                      >
                        {loading ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Search className="h-4 w-4" />
                        )}
                        <span>Generate</span>
                      </button>
                    </div>
                  </div>

                  {steamUser && (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[10px] uppercase tracking-wider text-bt-dim">
                        Quick fill:
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setPlayerQuery(steamUser.steamId64);
                          void loadPlayer(steamUser.steamId64, region);
                        }}
                        className="cursor-pointer inline-flex items-center gap-1.5 px-2.5 py-1 bg-bt-bg hover:bg-bt-elevated border border-bt-border hover:border-bt-red font-mono text-[11px] text-white transition-colors"
                      >
                        <Sparkles className="h-3 w-3 text-amber-400" />
                        <span>My Steam ({steamUser.personaName})</span>
                      </button>
                    </div>
                  )}
                </form>
              ) : (
                <div className="space-y-4">
                  {!steamUser ? (
                    <div className="border border-bt-border bg-bt-bg p-4 space-y-3">
                      <p className="text-xs text-bt-muted leading-relaxed">
                        Saved Steam Families on SteamFT are private to their
                        roster. Sign in with Steam to pick one of your families
                        and render your squad&apos;s 2026 Wrapped card.
                      </p>
                      <a
                        href="/api/auth/steam?returnTo=/wrapped?mode=family"
                        className="inline-flex items-center gap-2 px-4 py-2 bg-bt-red text-white font-condensed font-bold uppercase tracking-wider text-xs"
                      >
                        <LogIn className="h-3.5 w-3.5" />
                        <span>Sign in with Steam</span>
                      </a>
                    </div>
                  ) : savedFamilies.length === 0 ? (
                    <div className="border border-bt-border bg-bt-bg p-4 space-y-3">
                      <p className="text-xs text-bt-muted leading-relaxed">
                        No saved Steam Family found for{" "}
                        <span className="text-white font-semibold">
                          {steamUser.personaName}
                        </span>{" "}
                        yet. Build and save your family on the Launchpad first!
                      </p>
                      <Link
                        href="/"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-bt-red text-white font-condensed font-bold uppercase tracking-wider text-xs"
                      >
                        <span>Create Your Steam Family</span>
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <label className="block font-mono text-[11px] uppercase tracking-wider text-bt-muted">
                        Select Your Saved Steam Family
                      </label>
                      <div className="grid grid-cols-1 gap-2">
                        {savedFamilies.map((fam) => {
                          const active = selectedSlug === fam.slug;
                          return (
                            <button
                              key={fam.slug}
                              type="button"
                              onClick={() => {
                                setSelectedSlug(fam.slug);
                                void loadFamily(fam.slug, region);
                              }}
                              className={`cursor-pointer flex items-center justify-between gap-2 px-3.5 py-2.5 border text-left transition-colors ${
                                active
                                  ? "bg-bt-elevated border-bt-red text-white"
                                  : "bg-bt-bg border-bt-border hover:border-bt-red/60 text-bt-muted hover:text-white"
                              }`}
                            >
                              <span className="font-condensed font-bold uppercase tracking-wider text-sm truncate">
                                {fam.name}
                              </span>
                              <span className="font-mono text-[10px] uppercase tracking-widest text-bt-dim">
                                {fam.role}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="pt-3 border-t border-bt-border/80 flex items-center justify-between gap-3">
                <span className="font-mono text-[11px] uppercase tracking-wider text-bt-muted">
                  Pricing Region
                </span>
                <RegionSelect value={region} onChange={handleRegionChange} />
              </div>

              {error && (
                <div className="border border-bt-red/60 bg-bt-red/10 p-3 flex items-start gap-2 text-xs text-red-200">
                  <XCircle className="h-4 w-4 text-bt-red shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}
            </div>

            {/* Honest Stats Note + Highlights */}
            {mode === "player" && playerData && (
              <div className="bg-bt-surface border border-bt-border p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-bt-border/80">
                  <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-amber-400">
                    {playerData.year} ARCHETYPE
                  </span>
                  <span className="font-mono text-[10px] text-bt-muted">
                    LVL {playerData.steamLevel ?? "—"}
                  </span>
                </div>
                <div>
                  <div className="font-display text-2xl text-white tracking-wide">
                    {playerData.archetype.title}
                  </div>
                  <p className="text-xs text-bt-muted mt-0.5">
                    {playerData.archetype.subtitle}
                  </p>
                </div>
                <p className="font-mono text-[11px] text-bt-dim leading-relaxed border-t border-bt-border/70 pt-2.5">
                  Steam&apos;s public API reports lifetime hours and each
                  game&apos;s last-played date — never per-year hours. Wrapped
                  counts titles booted in {playerData.year} honestly alongside
                  your lifetime library value.
                </p>
              </div>
            )}

            {mode === "family" && familyData && familyData.mvpContributor && (
              <div className="bg-bt-surface border border-bt-border p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-bt-border/80">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.18em] text-emerald-400">
                    <Trophy className="h-3.5 w-3.5" />
                    <span>SQUAD MVP CONTRIBUTOR</span>
                  </span>
                  <span className="font-mono text-xs text-white font-bold">
                    {familyData.mvpContributor.sharePercent}% SHARE
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-2xl text-white">
                    {familyData.mvpContributor.name}
                  </span>
                  <span className="font-mono text-xs text-bt-muted">
                    {formatCardMoney(
                      familyData.mvpContributor.totalRawValue,
                      familyData.region
                    )}{" "}
                    · {familyData.mvpContributor.exclusiveGames} exclusives
                  </span>
                </div>
                <div className="font-mono text-[11px] text-bt-dim pt-1">
                  Combined squad playtime:{" "}
                  <span className="text-white">
                    {formatCardHours(familyData.combinedLifetimeHours)}
                  </span>{" "}
                  across {familyData.memberCount} members.
                </div>
              </div>
            )}
          </section>

          {/* Right Column (7 cols): Live 1200x675 Shareable Card Stage */}
          <section className="lg:col-span-7 space-y-4">
            <div className="bg-bt-surface border border-bt-border p-4 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-bt-muted">
                    SHAREABLE CARD PREVIEW // 1200 × 675 PNG
                  </div>
                  <h2 className="font-condensed text-lg font-bold uppercase tracking-wider text-white">
                    {mode === "player"
                      ? playerData
                        ? `${playerData.personaName} — 2026 Player Wrapped`
                        : "Enter a public Steam profile to render your card"
                      : familyData
                        ? `${familyData.familyName} — 2026 Family Wrapped`
                        : "Select a saved Steam Family to render your squad card"}
                  </h2>
                </div>

                {cardImageUrl && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleDownloadPng()}
                      disabled={downloading}
                      className="cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5 px-3.5 py-2 bg-bt-red hover:bg-bt-red/90 text-white font-condensed font-bold uppercase tracking-wider text-xs transition-colors"
                    >
                      {downloading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                      <span>Download PNG</span>
                    </button>

                    {mode === "player" && playerData && (
                      <button
                        type="button"
                        onClick={() => void handleCopyShareLink()}
                        className="cursor-pointer inline-flex items-center gap-1.5 px-3.5 py-2 bg-bt-bg hover:bg-bt-elevated border border-bt-border hover:border-bt-red text-white font-condensed font-bold uppercase tracking-wider text-xs transition-colors"
                      >
                        {copiedLink ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                            <span>Copied Link</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5 text-bt-red" />
                            <span>Copy Share URL</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* 16:9 Card Frame */}
              <div className="relative w-full aspect-[1200/675] bg-bt-bg border border-bt-border overflow-hidden flex items-center justify-center">
                {cardImageUrl ? (
                  <>
                    {imageLoading && (
                      <div className="absolute inset-0 z-10 bg-bt-bg/80 flex flex-col items-center justify-center gap-2.5 text-bt-muted">
                        <Loader2 className="h-7 w-7 animate-spin text-bt-red" />
                        <span className="font-mono text-xs uppercase tracking-wider">
                          Rendering high-res 2026 Wrapped PNG...
                        </span>
                      </div>
                    )}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      key={cardImageUrl}
                      src={cardImageUrl}
                      alt="SteamFT 2026 Wrapped Card"
                      onLoad={() => setImageLoading(false)}
                      onError={() => setImageLoading(false)}
                      className="w-full h-full object-contain"
                    />
                  </>
                ) : (
                  <div className="p-8 text-center max-w-md space-y-3">
                    <Sparkles className="h-8 w-8 text-bt-red mx-auto" />
                    <div className="font-display text-2xl text-white tracking-wide">
                      READY TO RENDER YOUR 2026 CARD
                    </div>
                    <p className="font-mono text-xs text-bt-muted leading-relaxed">
                      {mode === "player"
                        ? "Paste any Steam URL, custom vanity ID, or 17-digit SteamID64 on the left (Game details must be Public)."
                        : "Sign in with Steam and select one of your saved families on the left to generate your squad card."}
                    </p>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 font-mono text-[11px] text-bt-dim">
                <span>
                  Every downloaded card carries the{" "}
                  <span className="text-white">STEAMFT.COM/WRAPPED</span>{" "}
                  watermark — ready for Discord, Reddit, or X.
                </span>
                <Link
                  href="/"
                  className="inline-flex items-center gap-1 text-bt-red hover:underline"
                >
                  <span>Analyze a full 6-player Steam Family</span>
                  <ArrowUpRight className="h-3 w-3" />
                </Link>
              </div>
            </div>
          </section>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
