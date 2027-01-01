"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { DiscordMark } from "@/components/DiscordMark";
import { RegionSelect } from "@/components/RegionSelect";
import { SiteFooter } from "@/components/SiteFooter";
import { HeaderThemeSwitcher } from "@/components/ThemePicker";
import {
  StoryDeck,
  type CardFormat,
} from "@/components/wrapped/StoryDeck";
import { formatCardMoney } from "@/lib/profile-card";
import { STEAM_REGIONS, type SteamRegion } from "@/lib/types";
import type { FamilyWrappedData, PlayerWrappedData } from "@/lib/wrapped";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Bookmark,
  Loader2,
  LogIn,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Trophy,
  User,
  Users,
  XCircle,
} from "lucide-react";

type WrappedMode = "family" | "player";
type FamilySource = "adhoc" | "saved";

const REGION_STORAGE_KEY = "steamfam_preferred_region";
const SQUAD_STORAGE_KEY = "steamfam_wrapped_squad";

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

function hasStoredRegion(): boolean {
  try {
    return (window.localStorage.getItem(REGION_STORAGE_KEY) ?? "") in STEAM_REGIONS;
  } catch {
    return false;
  }
}

interface AdHocWarning {
  steamInput: string;
  reason: string;
}

export function WrappedStudio({ hasApiKey = true }: { hasApiKey?: boolean }) {
  const searchParams = useSearchParams();

  const initialSlug = searchParams.get("slug") || "";
  const initialMembersParam = searchParams.get("members") || "";
  const initialSquadName = searchParams.get("name") || "";
  const initialSteam =
    searchParams.get("steam") || searchParams.get("query") || "";

  const initialMode: WrappedMode =
    searchParams.get("mode") === "player" ||
    (Boolean(initialSteam) && !initialSlug && !initialMembersParam)
      ? "player"
      : "family";

  const [mode, setMode] = useState<WrappedMode>(initialMode);
  const [familySource, setFamilySource] = useState<FamilySource>(
    initialSlug ? "saved" : "adhoc"
  );
  const [region, setRegion] = useState<SteamRegion>(() => {
    const raw = searchParams.get("region") as SteamRegion | null;
    if (raw && raw in STEAM_REGIONS) return raw;
    if (typeof window !== "undefined") {
      try {
        const stored = window.localStorage.getItem(REGION_STORAGE_KEY);
        if (stored && stored in STEAM_REGIONS) return stored as SteamRegion;
      } catch {
        // Ignore
      }
    }
    return "ma";
  });

  const [squadName, setSquadName] = useState<string>(() => {
    if (initialSquadName) return initialSquadName;
    if (!initialMembersParam && !initialSlug && typeof window !== "undefined") {
      try {
        const raw = window.localStorage.getItem(SQUAD_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as { squadName?: string };
          if (typeof parsed.squadName === "string") return parsed.squadName;
        }
      } catch {
        // Ignore
      }
    }
    return "";
  });

  const [memberSlots, setMemberSlots] = useState<string[]>(() => {
    if (initialMembersParam) {
      const parsed = initialMembersParam
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 6);
      while (parsed.length < 3) parsed.push("");
      return parsed;
    }
    if (!initialSlug && typeof window !== "undefined") {
      try {
        const raw = window.localStorage.getItem(SQUAD_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as { members?: string[] };
          if (Array.isArray(parsed.members) && parsed.members.length > 0) {
            const slots = parsed.members
              .map((s) => String(s || "").trim())
              .slice(0, 6);
            while (slots.length < 3) slots.push("");
            return slots;
          }
        }
      } catch {
        // Ignore
      }
    }
    return ["", "", ""];
  });

  const [playerQuery, setPlayerQuery] = useState(initialSteam);
  const [selectedSlug, setSelectedSlug] = useState(initialSlug);

  const [steamUser, setSteamUser] = useState<AuthMeUser | null>(null);
  const [discordOAuthConfigured, setDiscordOAuthConfigured] = useState(false);
  const [savedFamilies, setSavedFamilies] = useState<SavedFamilyShortcut[]>([]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adHocWarnings, setAdHocWarnings] = useState<AdHocWarning[]>([]);
  const [playerData, setPlayerData] = useState<PlayerWrappedData | null>(null);
  const [familyData, setFamilyData] = useState<FamilyWrappedData | null>(null);

  const [downloading, setDownloading] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [imageLoading, setImageLoading] = useState(false);
  const [cardFormat, setCardFormat] = useState<CardFormat>("landscape");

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
          throw new Error(json.error || "Failed to generate Solo Wrapped.");
        }
        setPlayerData(json.wrapped);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to generate Solo Wrapped."
        );
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const loadSavedFamily = useCallback(
    async (slug: string, targetRegion: SteamRegion) => {
      const s = slug.trim();
      if (!s) return;
      setLoading(true);
      setError(null);
      setAdHocWarnings([]);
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

  const loadAdHocFamily = useCallback(
    async (
      inputs: string[],
      nameInput: string,
      targetRegion: SteamRegion
    ) => {
      const cleaned = inputs.map((m) => m.trim()).filter(Boolean);
      if (cleaned.length < 2) {
        setError("Paste at least 2 public Steam profiles (up to 6).");
        return;
      }
      setLoading(true);
      setError(null);
      setAdHocWarnings([]);
      setImageLoading(true);

      try {
        try {
          window.localStorage.setItem(
            SQUAD_STORAGE_KEY,
            JSON.stringify({ squadName: nameInput.trim(), members: cleaned })
          );
        } catch {
          // Ignore storage quota / private mode
        }

        const res = await fetch("/api/wrapped/family", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            members: cleaned,
            familyName: nameInput.trim(),
            region: targetRegion,
          }),
        });
        const json = (await res.json().catch(() => ({}))) as {
          wrapped?: FamilyWrappedData;
          warnings?: AdHocWarning[];
          error?: string;
        };
        if (!res.ok || !json.wrapped) {
          throw new Error(json.error || "Failed to generate Family Wrapped.");
        }
        setFamilyData(json.wrapped);
        setAdHocWarnings(Array.isArray(json.warnings) ? json.warnings : []);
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

  // Hydrate logged-in user and trigger URL deep-links
  useEffect(() => {
    let cancelled = false;
    const effectiveRegion = region;

    (async () => {
      if (hasApiKey) {
        if (initialMode === "family" && initialMembersParam) {
          const members = initialMembersParam
            .split(/[\n,]+/)
            .map((s) => s.trim())
            .filter(Boolean);
          void loadAdHocFamily(members, initialSquadName, effectiveRegion);
        } else if (initialMode === "family" && initialSlug) {
          void loadSavedFamily(initialSlug, effectiveRegion);
        } else if (initialMode === "player" && initialSteam) {
          void loadPlayer(initialSteam, effectiveRegion);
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
          discordOAuthConfigured?: boolean;
        };
        if (typeof meJson.discordOAuthConfigured === "boolean") {
          setDiscordOAuthConfigured(meJson.discordOAuthConfigured);
        }
        const famJson = (await famRes.json().catch(() => ({}))) as {
          activeFamily?: SavedFamilyShortcut | null;
          waitlistedIn?: SavedFamilyShortcut[];
          suggestedRegion?: string | null;
        };
        if (meJson.user) {
          setSteamUser(meJson.user);
          // Pre-fill Seat #1 with signed-in user's SteamID64 if all ad-hoc slots are empty
          setMemberSlots((prev) => {
            if (prev.every((s) => !s.trim()) && meJson.user?.steamId64) {
              return [meJson.user.steamId64, "", ""];
            }
            return prev;
          });
        }
        // Nobody picked prices yet: start on the ones for the country they are in. A shared
        // link is already loading with the prices above, so there the picker stays on those.
        let startRegion = effectiveRegion;
        const local = famJson.suggestedRegion;
        const openedFromLink = Boolean(initialMembersParam || initialSlug || initialSteam);
        if (
          local &&
          local in STEAM_REGIONS &&
          !openedFromLink &&
          !searchParams.get("region") &&
          !hasStoredRegion()
        ) {
          startRegion = local as SteamRegion;
          setRegion(startRegion);
        }
        const families: SavedFamilyShortcut[] = [
          ...(famJson.activeFamily ? [{ ...famJson.activeFamily, role: "active" as const }] : []),
          ...(famJson.waitlistedIn ?? []).map((f) => ({ ...f, role: "waitlist" as const })),
        ];
        if (families.length > 0) {
          setSavedFamilies(families);
          if (!initialSlug) {
            const first = families[0].slug;
            setSelectedSlug(first);
            if (!initialMembersParam && initialMode === "family") {
              setFamilySource("saved");
              if (hasApiKey) {
                void loadSavedFamily(first, startRegion);
              }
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
    if (mode === "family" && familyData) {
      if (familyData.adHocSteamIds && familyData.adHocSteamIds.length >= 2) {
        return `/api/og/wrapped/family?members=${encodeURIComponent(
          familyData.adHocSteamIds.join(",")
        )}&name=${encodeURIComponent(
          familyData.familyName
        )}&region=${encodeURIComponent(familyData.region)}&format=${cardFormat}`;
      }
      return `/api/og/wrapped/family?slug=${encodeURIComponent(
        familyData.slug
      )}&region=${encodeURIComponent(familyData.region)}&format=${cardFormat}`;
    }
    if (mode === "player" && playerData) {
      return `/api/og/wrapped?query=${encodeURIComponent(
        playerData.steamId64
      )}&region=${encodeURIComponent(playerData.region)}&format=${cardFormat}`;
    }
    return null;
  }, [mode, playerData, familyData, cardFormat]);

  const canShareLink = useMemo(() => {
    if (mode === "player" && Boolean(playerData)) return true;
    if (
      mode === "family" &&
      Boolean(familyData?.adHocSteamIds && familyData.adHocSteamIds.length >= 2)
    ) {
      return true;
    }
    return false;
  }, [mode, playerData, familyData]);

  const sharePageUrl = useMemo(() => {
    if (typeof window === "undefined") return "https://steamft.com/wrapped";
    const base = `${window.location.origin}/wrapped`;
    if (
      mode === "family" &&
      familyData?.adHocSteamIds &&
      familyData.adHocSteamIds.length >= 2
    ) {
      const qs = new URLSearchParams({
        members: familyData.adHocSteamIds.join(","),
        name: familyData.familyName,
        region: familyData.region,
      });
      return `${base}?${qs.toString()}`;
    }
    if (mode === "player" && playerData) {
      return `${base}?mode=player&steam=${encodeURIComponent(
        playerData.steamId64
      )}&region=${encodeURIComponent(playerData.region)}`;
    }
    return base;
  }, [mode, familyData, playerData]);

  const handleSlotChange = (index: number, rawValue: string) => {
    // Auto-split if user pastes a multi-line or comma-separated list of Steam profiles!
    if (/[\n,]/.test(rawValue)) {
      const tokens = rawValue
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (tokens.length > 1) {
        setMemberSlots((prev) => {
          const next = [...prev];
          let cursor = index;
          for (const tok of tokens) {
            if (cursor >= 6) break;
            if (cursor < next.length) {
              next[cursor] = tok;
            } else {
              next.push(tok);
            }
            cursor += 1;
          }
          return next.slice(0, 6);
        });
        return;
      }
    }

    setMemberSlots((prev) => {
      const next = [...prev];
      next[index] = rawValue;
      return next;
    });
  };

  const handleAddSlot = () => {
    setMemberSlots((prev) => (prev.length < 6 ? [...prev, ""] : prev));
  };

  const handleRemoveSlot = (index: number) => {
    setMemberSlots((prev) =>
      prev.length > 2 ? prev.filter((_, i) => i !== index) : prev
    );
  };

  const handleAdHocSubmit = (e: FormEvent) => {
    e.preventDefault();
    void loadAdHocFamily(memberSlots, squadName, region);
  };

  const handleSavedFamilySubmit = (e: FormEvent) => {
    e.preventDefault();
    void loadSavedFamily(selectedSlug, region);
  };

  const handlePlayerSubmit = (e: FormEvent) => {
    e.preventDefault();
    void loadPlayer(playerQuery, region);
  };

  const handleRegionChange = (next: SteamRegion) => {
    setRegion(next);
    try {
      window.localStorage.setItem(REGION_STORAGE_KEY, next);
    } catch {
      // Ignore
    }
    if (mode === "family" && familyData) {
      if (familyData.adHocSteamIds && familyData.adHocSteamIds.length >= 2) {
        void loadAdHocFamily(
          familyData.adHocSteamIds,
          familyData.familyName,
          next
        );
      } else if (selectedSlug) {
        void loadSavedFamily(selectedSlug, next);
      }
    } else if (mode === "player" && playerData) {
      void loadPlayer(playerData.steamId64, next);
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
      const suffix = cardFormat === "story" ? "-story" : "";
      a.download =
        mode === "family" && familyData
          ? `steamft-family-wrapped-2026-${familyData.familyName
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, "-")}${suffix}.png`
          : `steamft-solo-wrapped-2026-${(playerData?.personaName || "player")
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, "-")}${suffix}.png`;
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

  const filledMemberCount = memberSlots.filter((s) => s.trim().length > 0).length;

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
                2026 FAMILY WRAPPED
              </span>
              <span className="font-display text-xl sm:text-2xl tracking-wide text-white truncate">
                STEAM FAMILY YEAR IN REVIEW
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
              <div className="flex items-center gap-1.5">
                <a
                  href="/api/auth/steam?returnTo=/wrapped"
                  className="cursor-pointer max-lg:min-h-11 inline-flex items-center gap-1.5 px-3 py-1.5 bg-bt-elevated hover:bg-bt-red border border-bt-border hover:border-bt-red font-mono text-xs uppercase tracking-wider text-white transition-colors"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Steam</span>
                  <span className="sm:hidden">Sign in</span>
                </a>
                {discordOAuthConfigured && (
                  <a
                    href="/api/auth/discord?returnTo=/wrapped"
                    data-keep-white="true"
                    className="cursor-pointer max-lg:min-h-11 inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#5865F2] hover:bg-[#4752C4] border border-[#5865F2]/70 font-mono text-xs uppercase tracking-wider text-white transition-colors"
                  >
                    <DiscordMark className="h-3.5 w-3.5" />
                    <span>Discord</span>
                  </a>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Wide 2-Column Editorial Studio */}
      <main className="relative z-10 mx-auto w-full max-w-[1720px] flex-1 px-4 sm:px-6 lg:px-8 py-6 lg:py-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
          {/* Left Column (5 cols): Family Builder + Secondary Solo Tab */}
          <section className="lg:col-span-5 space-y-5">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.2em] text-amber-400">
                <Sparkles className="h-3.5 w-3.5" />
                <span>VALVE HAS SOLO REPLAY — THIS IS FOR YOUR SQUAD</span>
              </div>
              <h1 className="font-display text-4xl sm:text-5xl text-white tracking-wide leading-[0.95]">
                2026 STEAM FAMILY WRAPPED
              </h1>
              <p className="text-sm text-bt-muted leading-relaxed">
                Paste 2 to 6 Steam profiles, no sign-in needed, or pick your saved family. See who carried it, how much sharing saved you, the games you all played and your rarest achievement.
              </p>
            </div>

            {/* Primary Family Tab + Subtle Secondary Solo Tab */}
            <div
              role="tablist"
              aria-label="Wrapped card mode"
              className="flex items-center gap-2 p-1 bg-bt-surface border border-bt-border"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === "family"}
                onClick={() => {
                  setMode("family");
                  setError(null);
                }}
                className={`cursor-pointer max-lg:min-h-11 flex-1 flex items-center justify-center gap-2 py-2.5 px-3 font-condensed text-sm font-bold uppercase tracking-wider transition-colors ${
                  mode === "family"
                    ? "bg-bt-red text-white"
                    : "text-bt-muted hover:text-white hover:bg-bt-elevated"
                }`}
              >
                <Users className="h-4 w-4" />
                <span>Steam Family Wrapped (2–6)</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "player"}
                onClick={() => {
                  setMode("player");
                  setError(null);
                }}
                className={`cursor-pointer max-lg:min-h-11 flex items-center justify-center gap-1.5 py-2.5 px-3 font-mono text-[11px] uppercase tracking-wider transition-colors ${
                  mode === "player"
                    ? "bg-bt-elevated text-white border border-bt-border"
                    : "text-bt-dim hover:text-bt-muted"
                }`}
              >
                <User className="h-3.5 w-3.5" />
                <span>Solo Card</span>
              </button>
            </div>

            {/* Family Builder Box */}
            {mode === "family" ? (
              <div className="bg-bt-surface border border-bt-border p-5 space-y-4">
                {!hasApiKey && (
                  <div className="p-3 bg-amber-500/10 border border-amber-500/30 font-mono text-xs text-amber-300">
                    STEAM_API_KEY is not configured in this local environment.
                    Live Steam lookups work on steamft.com.
                  </div>
                )}

                {/* Source Switcher: Instant Paste vs Saved Family */}
                {savedFamilies.length > 0 && (
                  <div className="grid grid-cols-2 gap-1.5 p-1 bg-bt-bg border border-bt-border">
                    <button
                      type="button"
                      onClick={() => {
                        setFamilySource("saved");
                        setError(null);
                      }}
                      className={`cursor-pointer max-lg:min-h-11 flex items-center justify-center gap-1.5 py-1.5 px-2.5 font-mono text-[11px] uppercase tracking-wider transition-colors ${
                        familySource === "saved"
                          ? "bg-bt-elevated text-white font-semibold"
                          : "text-bt-muted hover:text-white"
                      }`}
                    >
                      <Bookmark className="h-3.5 w-3.5 text-bt-red" />
                      <span>Saved Family ({savedFamilies.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFamilySource("adhoc");
                        setError(null);
                      }}
                      className={`cursor-pointer max-lg:min-h-11 flex items-center justify-center gap-1.5 py-1.5 px-2.5 font-mono text-[11px] uppercase tracking-wider transition-colors ${
                        familySource === "adhoc"
                          ? "bg-bt-elevated text-white font-semibold"
                          : "text-bt-muted hover:text-white"
                      }`}
                    >
                      <Users className="h-3.5 w-3.5 text-bt-red" />
                      <span>Paste 2–6 Profiles</span>
                    </button>
                  </div>
                )}

                {familySource === "saved" && savedFamilies.length > 0 ? (
                  <form onSubmit={handleSavedFamilySubmit} className="space-y-3">
                    <label
                      htmlFor="wrapped-family-select"
                      className="block font-mono text-[11px] uppercase tracking-wider text-bt-muted"
                    >
                      Select Your Saved SteamFT Family
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <select
                        id="wrapped-family-select"
                        value={selectedSlug}
                        onChange={(e) => setSelectedSlug(e.target.value)}
                        className="flex-1 bg-bt-bg border border-bt-border px-3.5 py-2.5 font-mono text-sm text-white focus:outline-none focus:border-bt-red"
                      >
                        {savedFamilies.map((f) => (
                          <option key={f.slug} value={f.slug}>
                            {f.name} ({f.slug})
                          </option>
                        ))}
                      </select>
                      <button
                        type="submit"
                        disabled={loading || !hasApiKey || !selectedSlug}
                        className="cursor-pointer max-lg:min-h-11 disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-bt-red hover:bg-bt-red/90 font-condensed font-bold uppercase tracking-wider text-sm text-white transition-colors"
                      >
                        {loading ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Sparkles className="h-4 w-4" />
                        )}
                        <span>Wrap Squad</span>
                      </button>
                    </div>
                  </form>
                ) : (
                  <form onSubmit={handleAdHocSubmit} className="space-y-3.5">
                    <div>
                      <label
                        htmlFor="wrapped-squad-name"
                        className="block font-mono text-[11px] uppercase tracking-wider text-bt-muted mb-1.5"
                      >
                        Squad / Family Name (Optional)
                      </label>
                      <input
                        id="wrapped-squad-name"
                        type="text"
                        maxLength={42}
                        value={squadName}
                        onChange={(e) => setSquadName(e.target.value)}
                        placeholder="e.g. BelTeez Squad / The Council"
                        className="w-full bg-bt-bg border border-bt-border px-3.5 py-2 font-mono text-sm text-white placeholder:text-bt-dim focus:outline-none focus:border-bt-red"
                      />
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[11px] uppercase tracking-wider text-bt-muted">
                          Steam Profiles ({filledMemberCount}/6 seats • min 2)
                        </span>
                        <span className="font-mono text-[10px] text-bt-dim">
                          URL, vanity ID, or SteamID64
                        </span>
                      </div>

                      {memberSlots.map((val, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <span className="w-6 text-center font-mono text-xs text-bt-dim">
                            #{idx + 1}
                          </span>
                          <input
                            type="text"
                            value={val}
                            onChange={(e) =>
                              handleSlotChange(idx, e.target.value)
                            }
                            placeholder={
                              idx === 0
                                ? "steamcommunity.com/id/yourname (or paste comma list)"
                                : `Member #${idx + 1} Steam URL / vanity / ID`
                            }
                            aria-label={`Steam Family member ${idx + 1}`}
                            className="flex-1 bg-bt-bg border border-bt-border px-3 py-2 font-mono text-xs sm:text-sm text-white placeholder:text-bt-dim focus:outline-none focus:border-bt-red"
                          />
                          {memberSlots.length > 2 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveSlot(idx)}
                              aria-label={`Remove seat ${idx + 1}`}
                              className="cursor-pointer max-lg:min-h-11 p-2 text-bt-dim hover:text-rose-400 transition-colors"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      ))}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        {memberSlots.length < 6 ? (
                          <button
                            type="button"
                            onClick={handleAddSlot}
                            className="cursor-pointer max-lg:min-h-11 inline-flex items-center gap-1.5 font-mono text-xs text-bt-muted hover:text-white transition-colors"
                          >
                            <Plus className="h-3.5 w-3.5 text-bt-red" />
                            <span>Add Seat ({memberSlots.length}/6)</span>
                          </button>
                        ) : (
                          <span className="font-mono text-[11px] text-bt-dim">
                            Max 6 Steam Family seats reached
                          </span>
                        )}

                        {steamUser &&
                          !memberSlots.some((s) =>
                            s.includes(steamUser.steamId64)
                          ) && (
                            <button
                              type="button"
                              onClick={() => {
                                setMemberSlots((prev) => {
                                  const emptyIdx = prev.findIndex(
                                    (s) => !s.trim()
                                  );
                                  if (emptyIdx >= 0) {
                                    const next = [...prev];
                                    next[emptyIdx] = steamUser.steamId64;
                                    return next;
                                  }
                                  if (prev.length < 6) {
                                    return [...prev, steamUser.steamId64];
                                  }
                                  return prev;
                                });
                              }}
                              className="cursor-pointer max-lg:min-h-11 font-mono text-[11px] text-bt-red hover:underline"
                            >
                              + Add my Steam ({steamUser.personaName})
                            </button>
                          )}
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={
                        loading || !hasApiKey || filledMemberCount < 2
                      }
                      className="cursor-pointer max-lg:min-h-11 w-full disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2 px-5 py-3 bg-bt-red hover:bg-bt-red/90 font-condensed font-bold uppercase tracking-wider text-sm text-white transition-colors"
                    >
                      {loading ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Sparkles className="h-4 w-4" />
                      )}
                      <span>Generate 2026 Family Wrapped</span>
                    </button>
                  </form>
                )}

                <div className="pt-2 border-t border-bt-border flex items-center justify-between gap-3">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-bt-muted">
                    Pricing Region
                  </span>
                  <RegionSelect
                    value={region}
                    onChange={handleRegionChange}
                  />
                </div>

                {adHocWarnings.length > 0 && (
                  <div className="p-3 bg-amber-500/10 border border-amber-500/30 space-y-1 font-mono text-xs text-amber-200">
                    <div className="flex items-center gap-1.5 font-bold text-amber-300">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        Skipped {adHocWarnings.length} private/unresolvable
                        profile(s):
                      </span>
                    </div>
                    {adHocWarnings.map((w, i) => (
                      <div key={i} className="text-[11px] text-amber-200/90">
                        • {w.steamInput}: {w.reason}
                      </div>
                    ))}
                  </div>
                )}

                {error && (
                  <div className="flex items-start gap-2 p-3 bg-red-500/10 border border-red-500/40 text-red-200 text-xs font-mono">
                    <XCircle className="h-4 w-4 text-bt-red shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}
              </div>
            ) : (
              /* Secondary Solo Quick Card Tab */
              <div className="bg-bt-surface border border-bt-border p-5 space-y-4">
                <div className="p-3 bg-bt-bg border border-bt-border font-mono text-[11px] text-bt-muted leading-relaxed">
                  Quick solo card for a single public Steam library. Have at
                  least one friend&apos;s Steam URL? Switch back to{" "}
                  <button
                    type="button"
                    onClick={() => setMode("family")}
                    className="cursor-pointer max-lg:min-h-11 text-white underline hover:text-bt-red"
                  >
                    Steam Family Wrapped
                  </button>{" "}
                  for the full squad MVP &amp; overlap breakdown.
                </div>

                <form onSubmit={handlePlayerSubmit} className="space-y-3">
                  <label
                    htmlFor="wrapped-steam-input"
                    className="block font-mono text-[11px] uppercase tracking-wider text-bt-muted"
                  >
                    Steam Profile URL, Vanity ID, or SteamID64
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      id="wrapped-steam-input"
                      type="text"
                      value={playerQuery}
                      onChange={(e) => setPlayerQuery(e.target.value)}
                      placeholder="e.g. MarioBelTeez or 7656119..."
                      className="flex-1 bg-bt-bg border border-bt-border px-3.5 py-2.5 font-mono text-sm text-white placeholder:text-bt-dim focus:outline-none focus:border-bt-red"
                    />
                    <button
                      type="submit"
                      disabled={loading || !hasApiKey || !playerQuery.trim()}
                      className="cursor-pointer max-lg:min-h-11 disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-bt-red hover:bg-bt-red/90 font-condensed font-bold uppercase tracking-wider text-sm text-white transition-colors"
                    >
                      {loading ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Search className="h-4 w-4" />
                      )}
                      <span>Generate</span>
                    </button>
                  </div>
                </form>

                <div className="pt-2 border-t border-bt-border flex items-center justify-between gap-3">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-bt-muted">
                    Pricing Region
                  </span>
                  <RegionSelect
                    value={region}
                    onChange={handleRegionChange}
                  />
                </div>

                {error && (
                  <div className="flex items-start gap-2 p-3 bg-red-500/10 border border-red-500/40 text-red-200 text-xs font-mono">
                    <XCircle className="h-4 w-4 text-bt-red shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}
              </div>
            )}

            {/* Summary Callout under Builder when Family Wrapped is loaded */}
            {mode === "family" && familyData && (
              <div className="bg-bt-surface border border-bt-border p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-amber-400">
                    {familyData.archetype.title}
                  </span>
                  <span className="font-mono text-[10px] uppercase tracking-wider text-bt-dim">
                    {familyData.memberCount} ACTIVE MEMBERS
                  </span>
                </div>
                {familyData.mvpContributor && (
                  <div className="flex items-center gap-2 text-amber-400 font-condensed text-base font-bold uppercase tracking-wider">
                    <Trophy className="h-4 w-4" />
                    <span>
                      MVP Carry: {familyData.mvpContributor.name} (
                      {familyData.mvpContributor.sharePercent}% of pool)
                    </span>
                  </div>
                )}
                <p className="text-xs text-bt-muted leading-relaxed">
                  Pooling unlocked{" "}
                  <span className="text-white font-semibold">
                    {familyData.uniqueCatalogGames} unique shareable games
                  </span>{" "}
                  worth{" "}
                  <span className="text-emerald-400 font-semibold">
                    {formatCardMoney(
                      familyData.uniqueCatalogValue,
                      familyData.region
                    )}
                  </span>{" "}
                  ({formatCardMoney(familyData.overlapValue, familyData.region)}{" "}
                  duplicate overlap saved).
                </p>
              </div>
            )}
          </section>

          {/* Right Column (7 cols): 6-Slide Story Deck + Hybrid A+C Card Stage */}
          <section className="lg:col-span-7 space-y-4">
            {(mode === "family" && familyData) ||
            (mode === "player" && playerData) ? (
              <StoryDeck
                key={`${mode}-${familyData?.slug ?? ""}-${(
                  familyData?.adHocSteamIds ?? []
                ).join("_")}-${playerData?.steamId64 ?? ""}`}
                mode={mode}
                playerData={playerData}
                familyData={familyData}
                cardFormat={cardFormat}
                onCardFormatChange={(fmt) => {
                  setCardFormat(fmt);
                  setImageLoading(true);
                }}
                cardImageUrl={cardImageUrl}
                canShareLink={canShareLink}
                imageLoading={imageLoading}
                onImageLoad={() => setImageLoading(false)}
                onImageError={() => setImageLoading(false)}
                downloading={downloading}
                onDownloadPng={() => void handleDownloadPng()}
                copiedLink={copiedLink}
                onCopyShareLink={() => void handleCopyShareLink()}
              />
            ) : (
              <div className="bg-bt-surface border border-bt-border p-4 sm:p-6 space-y-4">
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-bt-muted">
                    6-SLIDE FAMILY STORY DECK // HYBRID A+C CARD (16:9 &amp; 9:16)
                  </div>
                  <h2 className="font-condensed text-lg font-bold uppercase tracking-wider text-white">
                    {mode === "family"
                      ? "Paste 2–6 Steam profiles on the left to launch your Family Replay"
                      : "Enter a public Steam profile to render a quick solo card"}
                  </h2>
                </div>

                <div className="relative w-full aspect-[1200/675] bg-bt-bg border border-bt-border overflow-hidden flex items-center justify-center bg-[radial-gradient(circle_at_15%_20%,rgba(124,58,237,0.24),transparent_45%),radial-gradient(circle_at_85%_80%,rgba(244,63,94,0.2),transparent_45%)]">
                  <div className="p-8 text-center max-w-lg space-y-3">
                    <Users className="h-9 w-9 text-bt-red mx-auto" />
                    <div className="font-display text-2xl sm:text-3xl text-white tracking-wide">
                      {mode === "family"
                        ? "WHO CARRIED YOUR STEAM FAMILY IN 2026?"
                        : "READY TO RENDER SOLO CARD"}
                    </div>
                    <p className="font-mono text-xs text-bt-muted leading-relaxed">
                      {mode === "family"
                        ? "Six slides to click through: who carried, the games you all played, your rarest achievement and what sharing saved you. Then a picture to share."
                        : "Paste any public Steam URL, vanity ID, or 17-digit SteamID64 on the left."}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 font-mono text-[11px] text-bt-dim">
                  <span>
                    Every downloaded card carries the{" "}
                    <span className="text-white">STEAMFT.COM/WRAPPED</span>{" "}
                    watermark — ready for Discord, Reddit, Stories, or X.
                  </span>
                  <Link
                    href="/"
                    className="inline-flex items-center gap-1 text-bt-red hover:underline"
                  >
                    <span>Open full Wishlist &amp; Roulette Analyzer</span>
                    <ArrowUpRight className="h-3 w-3" />
                  </Link>
                </div>
              </div>
            )}
          </section>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
