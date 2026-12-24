"use client";

import { confirmAction } from "@/components/ConfirmDialog";
import { type MouseEvent, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { DiscordSDK } from "@discord/embedded-app-sdk";
import { CommunityLinksCard } from "@/components/CommunityLinksCard";
import { DiscordMark } from "@/components/DiscordMark";
import type { DiscordAccountLinkInfo } from "@/lib/steam-auth";
import {
  authorizeDiscordActivity,
  type DiscordActivityAuthResult,
  isDiscordActivityEnvironment,
  openExternalUrl,
  patchDiscordActivityUrls,
} from "@/lib/discord-activity";
import { ContributionBoard } from "@/components/ContributionBoard";
import { FamilyLeaderboard } from "@/components/FamilyLeaderboard";
import { GameCheckerCard } from "@/components/GameCheckerCard";
import {
  FamilyLaunchpad,
  type SteamSessionUser,
} from "@/components/FamilyLaunchpad";
import { MemberEditorModal } from "@/components/MemberEditorModal";
import { MonthlyHistory } from "@/components/MonthlyHistory";
import { OverlapAndCatalog } from "@/components/OverlapAndCatalog";
import { RegionSelect } from "@/components/RegionSelect";
import { SaveFamilyModal } from "@/components/SaveFamilyModal";
import { SiteFooter } from "@/components/SiteFooter";
import { StartScreen } from "@/components/StartScreen";
import {
  HAS_FAMILY_STORAGE_KEY,
  START_HOLD_ATTR,
  authErrorMessage,
  responseHasSavedFamily,
  shouldShowStartScreen,
} from "@/lib/start-screen";
import { SeatListingCard } from "@/components/lfg/SeatListingCard";
import { MemberConfirmationsCard } from "@/components/MemberConfirmationsCard";
import { InboxBell } from "@/components/InboxBell";
import { UnconfirmedSeatsNotice } from "@/components/UnconfirmedSeatsNotice";
import { SwapSimulator } from "@/components/SwapSimulator";
import { PhoneSheet } from "@/components/PhoneSheet";
import { useIsPhone } from "@/components/useIsPhone";
import {
  HeaderThemeSwitcher,
  ThemeGalleryTab,
  ThemeSwatchList,
  syncThemeAcrossApp,
} from "@/components/ThemePicker";
import { isValidThemeId, type ThemeId } from "@/lib/themes";
import {
  activeLockedSlots,
  daysUntilUnlock,
  MAX_FAMILY_SEATS,
} from "@/lib/locked-slots";
import {
  FamilyAnalysis,
  FamilyMemberInput,
  LockedSlot,
  MemberLibrary,
  MonthlySnapshotRecord,
  STEAM_REGIONS,
  SavedFamilyData,
  SteamRegion,
} from "@/lib/types";
import {
  AlertTriangle,
  ArrowRightLeft,
  ArrowUpRight,
  BarChart3,
  Bookmark,
  Calendar,
  ChevronRight,
  Eye,
  FlaskConical,
  Grid3X3,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Menu,
  MoreHorizontal,
  Palette,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShoppingCart,
  Sparkles,
  Trash2,
  Trophy,
  Unlink,
  Users,
  Check,
  Globe,
} from "lucide-react";

type TabId =
  | "board"
  | "overlap"
  | "simulator"
  | "history"
  | "checker"
  | "leaderboard"
  | "themes";

interface NavItem {
  id: TabId;
  index: string;
  label: string;
  /** Phone tab bar / More sheet label. */
  short: string;
  sectionTitle: string;
  icon: typeof BarChart3;
}

const NAV_ITEMS: NavItem[] = [
  {
    id: "board",
    short: "Board",
    index: "01",
    label: "Contribution Board",
    sectionTitle: "CONTRIBUTION BOARD",
    icon: BarChart3,
  },
  {
    id: "overlap",
    short: "Library",
    index: "02",
    label: "Overlap & Catalog",
    sectionTitle: "OVERLAP & CATALOG",
    icon: Grid3X3,
  },
  {
    id: "simulator",
    short: "Swap sim",
    index: "03",
    label: "Waitlist & Swap Simulator",
    sectionTitle: "WAITLIST & SWAP SIMULATOR",
    icon: ArrowRightLeft,
  },
  {
    id: "history",
    short: "History",
    index: "04",
    label: "Monthly Deltas",
    sectionTitle: "MONTHLY DELTAS",
    icon: Calendar,
  },
  {
    id: "checker",
    short: "Cart",
    index: "05",
    label: "Game & Discount Checker",
    sectionTitle: "GAME & DISCOUNT CHECKER",
    icon: Search,
  },
  {
    id: "leaderboard",
    short: "Awards",
    index: "06",
    label: "Family Leaderboard",
    sectionTitle: "FAMILY LEADERBOARD & AWARDS",
    icon: Trophy,
  },
  {
    id: "themes",
    short: "Themes",
    index: "07",
    label: "Themes",
    sectionTitle: "THEMES & APPEARANCE",
    icon: Palette,
  },
];

interface MemberWarning {
  memberId: string;
  memberName: string;
  steamInput: string;
  reason: string;
}

interface AnalyzeResponse {
  mode?: "live" | string;
  analysis: FamilyAnalysis;
  activeLibraries: MemberLibrary[];
  waitlistLibraries: MemberLibrary[];
  warnings?: MemberWarning[];
  error?: string;
}

type AccountSavedFamily = SavedFamilyData & {
  ownerSteamId64?: string | null;
  userRole?: "owner" | "active" | "waitlist";
};

/** Phone bottom tab bar; the rest of NAV_ITEMS live in the More sheet. */
const PHONE_TAB_IDS: TabId[] = ["board", "overlap", "checker", "leaderboard"];

const REGION_STORAGE_KEY = "steamfam_preferred_region";
const PUBLIC_SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://steamft.com";

function parseSteamRegion(value: unknown): SteamRegion | null {
  if (typeof value === "string" && value in STEAM_REGIONS) {
    return value as SteamRegion;
  }
  return null;
}

function readStoredRegion(): SteamRegion | null {
  try {
    return parseSteamRegion(window.localStorage.getItem(REGION_STORAGE_KEY));
  } catch {
    return null;
  }
}

function writeStoredRegion(region: SteamRegion): void {
  try {
    window.localStorage.setItem(REGION_STORAGE_KEY, region);
  } catch {
    // Ignore storage errors in restricted iframes / private mode
  }
}

interface MeFamiliesResponse {
  user?: SteamSessionUser | null;
  discordLink?: DiscordAccountLinkInfo | null;
  discordOAuthConfigured?: boolean;
  preferredRegion?: SteamRegion | null;
  preferredTheme?: ThemeId | null;
  activeFamily?: AccountSavedFamily | null;
  waitlistedIn?: AccountSavedFamily[];
}

interface FamilyDashboardProps {
  initialFamily?: AccountSavedFamily;
  initialHasApiKey?: boolean;
  initialHasDatabase?: boolean;
}

export function FamilyDashboard({
  initialFamily,
  initialHasApiKey,
  initialHasDatabase,
}: FamilyDashboardProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TabId>("board");
  const [hasApiKey, setHasApiKey] = useState(Boolean(initialHasApiKey));
  const [hasDatabase, setHasDatabase] = useState(
    Boolean(initialHasDatabase ?? initialFamily)
  );
  const [region, setRegion] = useState<SteamRegion>(
    initialFamily?.region ?? "ma"
  );
  const [includeExcluded, setIncludeExcluded] = useState(false);

  const [members, setMembers] = useState<FamilyMemberInput[]>(
    initialFamily?.members ?? []
  );
  const [waitlist, setWaitlist] = useState<FamilyMemberInput[]>(
    initialFamily?.waitlist ?? []
  );
  const [lockedSlots, setLockedSlots] = useState<LockedSlot[]>(
    initialFamily?.lockedSlots ?? []
  );
  const [snapshots, setSnapshots] = useState<MonthlySnapshotRecord[]>(
    initialFamily?.snapshots ?? []
  );

  const [analysis, setAnalysis] = useState<FamilyAnalysis | null>(null);
  const [activeLibraries, setActiveLibraries] = useState<MemberLibrary[]>([]);
  const [waitlistLibraries, setWaitlistLibraries] = useState<MemberLibrary[]>([]);
  const [warnings, setWarnings] = useState<MemberWarning[]>([]);

  const [loading, setLoading] = useState(
    Boolean(initialFamily && initialFamily.members.length > 0)
  );
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [activeSavedFamily, setActiveSavedFamily] =
    useState<AccountSavedFamily | null>(initialFamily ?? null);
  const [myActiveFamily, setMyActiveFamily] =
    useState<AccountSavedFamily | null>(null);
  const [waitlistedFamilies, setWaitlistedFamilies] = useState<
    AccountSavedFamily[]
  >([]);
  const [isPreviewMode, setIsPreviewMode] = useState(false);
  const [deletingFamily, setDeletingFamily] = useState(false);
  const [steamUser, setSteamUser] = useState<SteamSessionUser | null>(null);
  const [discordLink, setDiscordLink] = useState<DiscordAccountLinkInfo | null>(
    null
  );
  const [discordOAuthConfigured, setDiscordOAuthConfigured] = useState(false);
  const [unlinkingDiscord, setUnlinkingDiscord] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [isDiscordActivity, setIsDiscordActivity] = useState(false);
  // Two-door start screen: null until the visitor picks "track"; meLoaded guards against a flash for returning users.
  const [startChoice, setStartChoice] = useState<"track" | null>(null);
  const [meLoaded, setMeLoaded] = useState(false);
  const [discordActivityLoading, setDiscordActivityLoading] = useState(false);
  const isPhone = useIsPhone();
  // Phone-only sheets: account & settings, the More tools/family panel, the region picker.
  const [phoneSheet, setPhoneSheet] = useState<"menu" | "more" | "region" | null>(
    null
  );
  const [discordUnlinked, setDiscordUnlinked] = useState<{
    username: string;
    linkToken: string;
  } | null>(null);

  const manualLaunchRef = useRef(false);
  const isPreviewModeRef = useRef(false);
  const discordSdkRef = useRef<DiscordSDK | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  const showNotice = useCallback((message: string) => {
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    setNotice(message);
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice(null);
      noticeTimerRef.current = null;
    }, 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  const hasActiveRoster = members.length > 0;
  const isOwner = !activeSavedFamily
    ? true
    : Boolean(
        steamUser &&
          (activeSavedFamily.userRole === "owner" ||
            activeSavedFamily.ownerSteamId64 === steamUser.steamId64)
      );

  const loadSavedFamily = useCallback(
    (fam: AccountSavedFamily, regionOverride?: SteamRegion | null) => {
      isPreviewModeRef.current = false;
      setIsPreviewMode(false);
      const effectiveRegion = regionOverride ?? fam.region;
      setActiveSavedFamily({ ...fam, region: effectiveRegion });
      setRegion(effectiveRegion);
      setMembers(fam.members);
      setWaitlist(fam.waitlist);
      setLockedSlots(activeLockedSlots(fam.lockedSlots));
      setSnapshots(fam.snapshots ?? []);
      setActiveTab("board");
      setAnalysis(null);
      setActiveLibraries([]);
      setWaitlistLibraries([]);
      setError(null);
      setWarnings([]);
      setNotice(null);
      setLoading(fam.members.length > 0);
    },
    []
  );

  const enterPreviewSandbox = useCallback(() => {
    isPreviewModeRef.current = true;
    setIsPreviewMode(true);
    setActiveSavedFamily(null);
    setMembers([]);
    setWaitlist([]);
    setSnapshots([]);
    setAnalysis(null);
    setActiveLibraries([]);
    setWaitlistLibraries([]);
    setWarnings([]);
    setError(null);
    setNotice(null);
    setLoading(false);
    setActiveTab("board");
  }, []);

  useEffect(() => {
    fetch("/api/analyze")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        if (typeof d.hasApiKey === "boolean") {
          setHasApiKey(d.hasApiKey);
        }
        if (typeof d.hasDatabase === "boolean") {
          setHasDatabase(d.hasDatabase);
        }
      })
      .catch(() => {});
  }, []);

  const persistRegionPreference = useCallback(
    (nextRegion: SteamRegion, opts?: { syncFamily?: boolean }) => {
      writeStoredRegion(nextRegion);

      if (steamUser) {
        fetch("/api/me/preferences", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ region: nextRegion }),
        }).catch(() => {});
      }

      if (opts?.syncFamily !== false && activeSavedFamily && isOwner) {
        setActiveSavedFamily((prev) =>
          prev ? { ...prev, region: nextRegion } : prev
        );
        fetch(`/api/families/${encodeURIComponent(activeSavedFamily.slug)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ region: nextRegion }),
        }).catch(() => {});
      }
    },
    [activeSavedFamily, isOwner, steamUser]
  );

  const applyMeFamiliesResponse = useCallback(
    (d: MeFamiliesResponse) => {
      setSteamUser(d?.user ?? null);
      setDiscordLink(d?.discordLink ?? null);
      if (typeof d?.discordOAuthConfigured === "boolean") {
        setDiscordOAuthConfigured(d.discordOAuthConfigured);
      }
      setMyActiveFamily(d?.activeFamily ?? null);
      setWaitlistedFamilies(
        Array.isArray(d?.waitlistedIn) ? d.waitlistedIn : []
      );
      // Remembered for the next visit's first paint (see buildStartScreenInitScript).
      try {
        window.localStorage.setItem(
          HAS_FAMILY_STORAGE_KEY,
          responseHasSavedFamily(d ?? {}) ? "1" : "0"
        );
      } catch {
        // Storage blocked: the start screen just shows straight away next time.
      }
      const acctRegion = parseSteamRegion(d?.preferredRegion);
      if (acctRegion) {
        writeStoredRegion(acctRegion);
        setRegion(acctRegion);
      }
      if (isValidThemeId(d?.preferredTheme)) {
        syncThemeAcrossApp(d.preferredTheme);
      }
      if (
        !initialFamily &&
        !isPreviewModeRef.current &&
        !manualLaunchRef.current &&
        d?.activeFamily
      ) {
        loadSavedFamily(d.activeFamily, acctRegion);
      }
    },
    [initialFamily, loadSavedFamily]
  );

  /**
   * Signs this Discord participant in through their own linked Steam account. Pass the
   * account the page already has (or null for none) to skip the reload when it is unchanged.
   */
  const syncDiscordActivitySession = useCallback(async (
    knownSteamId64?: string | null
  ): Promise<DiscordActivityAuthResult | null> => {
    setDiscordActivityLoading(true);
    try {
      const { sdk, auth } = await authorizeDiscordActivity();
      discordSdkRef.current = sdk;
      if (auth.linked) {
        setDiscordUnlinked(null);
      } else if (auth.linkToken) {
        setDiscordUnlinked({
          username:
            auth.discordUser?.globalName ||
            auth.discordUser?.username ||
            "Discord User",
          linkToken: auth.linkToken,
        });
      }
      // The server just set (linked) or cleared (unlinked) the session for this Discord
      // participant, so reload who we are when it changed: cart picks follow that account.
      const verifiedSteamId64 = auth.linked ? (auth.user?.steamId64 ?? null) : null;
      if (knownSteamId64 === undefined || verifiedSteamId64 !== knownSteamId64) {
        const meRes = await fetch("/api/me/families");
        if (meRes.ok) {
          const meData = (await meRes.json()) as MeFamiliesResponse;
          applyMeFamiliesResponse(meData);
        }
      }
      return auth;
    } catch {
      // Non-fatal: user can still use Preview Sandbox or manual launch
      return null;
    } finally {
      setDiscordActivityLoading(false);
    }
  }, [applyMeFamiliesResponse]);

  const handleDiscordSteamSignIn = useCallback(
    async (e: MouseEvent<HTMLAnchorElement>) => {
      if (!isDiscordActivity) return;
      e.preventDefault();

      if (discordUnlinked?.linkToken) {
        await openExternalUrl(
          `${PUBLIC_SITE_URL}/api/auth/steam?discord_link=${encodeURIComponent(
            discordUnlinked.linkToken
          )}`,
          discordSdkRef.current
        );
        return;
      }

      const auth = await syncDiscordActivitySession();
      if (auth && !auth.linked && auth.linkToken) {
        await openExternalUrl(
          `${PUBLIC_SITE_URL}/api/auth/steam?discord_link=${encodeURIComponent(
            auth.linkToken
          )}`,
          discordSdkRef.current
        );
      }
    },
    [discordUnlinked, isDiscordActivity, syncDiscordActivitySession]
  );

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("start") === "track") {
      queueMicrotask(() => setStartChoice("track"));
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!initialFamily) {
      const stored = readStoredRegion();
      if (stored) {
        queueMicrotask(() => {
          if (!cancelled) setRegion(stored);
        });
      }
    }
    const inDiscord = isDiscordActivityEnvironment();
    if (inDiscord) {
      void patchDiscordActivityUrls();
      queueMicrotask(() => {
        if (!cancelled) setIsDiscordActivity(true);
      });
    }

    const params = new URLSearchParams(window.location.search);
    const authError = params.get("authError");
    const discordLinked = params.get("discordLinked");
    if (authError || discordLinked) {
      params.delete("authError");
      params.delete("discordLinked");
      const nextQuery = params.toString();
      const nextUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ""}${window.location.hash}`;
      window.history.replaceState(null, "", nextUrl);
      queueMicrotask(() => {
        if (cancelled) return;
        if (discordLinked === "1") {
          showNotice(
            "Discord account linked! Your account now syncs across Web, Bot & Activity."
          );
        } else {
          const message = authErrorMessage(authError);
          if (message) setError(message);
        }
      });
    }

    fetch("/api/me/families")
      .then((r) =>
        r.ok
          ? r.json()
          : { user: null, activeFamily: null, waitlistedIn: [] }
      )
      .then((d: MeFamiliesResponse) => {
        if (cancelled) return;
        applyMeFamiliesResponse(d);
        setMeLoaded(true);
        document.documentElement.removeAttribute(START_HOLD_ATTR);
        // In the Activity, always confirm who this Discord participant is (silent, no
        // prompt): a session left in this Discord client by another account must not be
        // the one cart picks are charged to.
        if (inDiscord) {
          void syncDiscordActivitySession(d?.user?.steamId64 ?? null);
        }
      })
      .catch(() => {
        if (!cancelled) setMeLoaded(true);
        document.documentElement.removeAttribute(START_HOLD_ATTR);
      });

    return () => {
      cancelled = true;
    };
  }, [initialFamily, applyMeFamiliesResponse, showNotice, syncDiscordActivitySession]);

  const triggerRefresh = useCallback(() => {
    if (members.length === 0) return;
    setLoading(true);
    setError(null);
    setRefreshNonce((prev) => prev + 1);
  }, [members.length]);

  useEffect(() => {
    if (members.length === 0) return;

    const controller = new AbortController();
    fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "live",
        region,
        includeExcluded,
        members,
        waitlist,
      }),
      signal: controller.signal,
    })
      .then(async (res) => {
        const data = (await res.json()) as AnalyzeResponse;
        if (!res.ok || data.error) {
          throw new Error(data.error ?? `Request failed (${res.status})`);
        }
        return data;
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        setError(null);
        setAnalysis(data.analysis);
        setActiveLibraries(data.activeLibraries);
        setWaitlistLibraries(data.waitlistLibraries);
        setWarnings(data.warnings ?? []);
        setLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setWarnings([]);
        setError(
          err instanceof Error ? err.message : "Failed to load family data"
        );
        setLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [region, includeExcluded, members, waitlist, refreshNonce]);

  const handleLaunchFamily = ({
    region: nextRegion,
    members: nextMembers,
    waitlist: nextWaitlist,
  }: {
    region: SteamRegion;
    members: FamilyMemberInput[];
    waitlist: FamilyMemberInput[];
  }) => {
    manualLaunchRef.current = true;
    isPreviewModeRef.current = true;
    setIsPreviewMode(true);
    setActiveSavedFamily(null);
    setSnapshots([]);
    setRegion(nextRegion);
    setMembers(nextMembers);
    setWaitlist(nextWaitlist);
    setLockedSlots([]);
    setActiveTab("board");
    setAnalysis(null);
    setActiveLibraries([]);
    setWaitlistLibraries([]);
    setError(null);
    setWarnings([]);
    setNotice(null);
    setLoading(nextMembers.length > 0);
  };

  const handleResetToLaunchpad = () => {
    enterPreviewSandbox();
  };

  const handleBrandClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (initialFamily) return;
    e.preventDefault();

    if (activeSavedFamily) {
      setActiveTab("board");
      return;
    }

    const fallbackSaved = myActiveFamily ?? waitlistedFamilies[0] ?? null;
    if (fallbackSaved) {
      loadSavedFamily(fallbackSaved);
      return;
    }

    if (hasActiveRoster) {
      handleResetToLaunchpad();
      return;
    }

    if (startChoice) {
      setStartChoice(null);
      window.history.replaceState(null, "", "/");
    }
  };

  const handleStartTrack = () => {
    setStartChoice("track");
    window.history.replaceState(null, "", "/?start=track");
  };

  const hasSavedFamilies = Boolean(myActiveFamily) || waitlistedFamilies.length > 0;
  const showStartScreen = shouldShowStartScreen({
    hasActiveRoster,
    hasInitialFamily: Boolean(initialFamily),
    isDiscordActivity,
    startChoice,
    hasSavedFamilies,
  });
  const BrandHeading = showStartScreen ? "p" : "h1";

  const handleSaveMembers = async (
    nextMembers: FamilyMemberInput[],
    nextWaitlist: FamilyMemberInput[],
    nextLockedSlots: LockedSlot[] = lockedSlots
  ) => {
    const cleanLocks = activeLockedSlots(nextLockedSlots);
    setMembers(nextMembers);
    setWaitlist(nextWaitlist);
    setLockedSlots(cleanLocks);
    setNotice(null);
    setError(null);

    if (nextMembers.length > 0) {
      setLoading(true);
    } else {
      setLoading(false);
      setAnalysis(null);
      setActiveLibraries([]);
      setWaitlistLibraries([]);
      setWarnings([]);
    }

    if (!activeSavedFamily || !isOwner) return;

    try {
      const res = await fetch(`/api/families/${activeSavedFamily.slug}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          region,
          members: nextMembers,
          waitlist: nextWaitlist,
          lockedSlots: cleanLocks,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "Failed to persist member edits");
      }
      const updatedFamily: AccountSavedFamily = {
        ...activeSavedFamily,
        region,
        members: nextMembers,
        waitlist: nextWaitlist,
      };
      setActiveSavedFamily(updatedFamily);
      setMyActiveFamily((prev) =>
        prev?.slug === updatedFamily.slug ? updatedFamily : prev
      );
      showNotice("Saved member changes to group.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save member edits"
      );
    }
  };

  const handleSaveSnapshot = async (monthKey: string) => {
    if (!activeSavedFamily || !analysis || !isOwner) return;

    const res = await fetch(
      `/api/families/${activeSavedFamily.slug}/snapshots`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          snapshotMonth: monthKey,
          analysis,
        }),
      }
    );
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Failed to record snapshot");
      return;
    }

    setSnapshots((prev) => {
      const filtered = prev.filter((s) => s.snapshotMonth !== data.snapshotMonth);
      return [data as MonthlySnapshotRecord, ...filtered].sort((a, b) =>
        b.snapshotMonth.localeCompare(a.snapshotMonth)
      );
    });
    showNotice(`Recorded ${monthKey} snapshot.`);
  };

  const handleDeleteFamily = async () => {
    if (!activeSavedFamily || !isOwner || deletingFamily) return;
    if (
      !(await confirmAction({
        title: "Delete this family?",
        body: `"${activeSavedFamily.name}" will be deleted for everyone in it. This can't be undone.`,
        confirmLabel: "Delete family",
      }))
    ) {
      return;
    }

    setDeletingFamily(true);
    setError(null);
    try {
      const res = await fetch(`/api/families/${activeSavedFamily.slug}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error ?? "Failed to delete family");
      }
      const deletedSlug = activeSavedFamily.slug;
      setMyActiveFamily((prev) => (prev?.slug === deletedSlug ? null : prev));
      setWaitlistedFamilies((prev) =>
        prev.filter((fam) => fam.slug !== deletedSlug)
      );
      enterPreviewSandbox();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to delete family"
      );
    } finally {
      setDeletingFamily(false);
    }
  };

  const handleSteamSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      const res = await fetch("/api/auth/steam/logout", { method: "POST" });
      if (!res.ok) {
        throw new Error(`Sign-out failed (${res.status})`);
      }
      setSteamUser(null);
      setDiscordLink(null);
      setMyActiveFamily(null);
      setWaitlistedFamilies([]);
      if (activeSavedFamily) {
        if (initialFamily) {
          router.push("/");
          return;
        }
        enterPreviewSandbox();
      }
    } catch {
      setError("Failed to sign out of Steam session. Please try again.");
    } finally {
      setSigningOut(false);
    }
  };

  const handleDiscordUnlink = async () => {
    if (unlinkingDiscord) return;
    setUnlinkingDiscord(true);
    try {
      const res = await fetch("/api/auth/discord", { method: "DELETE" });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? `Unlink failed (${res.status})`);
      }
      setDiscordLink(null);
      showNotice("Discord account unlinked. You can re-link anytime.");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to unlink Discord account. Please try again."
      );
    } finally {
      setUnlinkingDiscord(false);
    }
  };

  const canUseDiscordAuth =
    !isDiscordActivity && hasDatabase && discordOAuthConfigured;

  const activeNav =
    NAV_ITEMS.find((item) => item.id === activeTab) ?? NAV_ITEMS[0];
  const activeRegion = STEAM_REGIONS[region];
  const upNextMember = analysis?.fairness?.upNextMemberId
    ? analysis.fairness.members.find(
        (m) => m.memberId === analysis.fairness.upNextMemberId
      ) ?? analysis.fairness.members.find((m) => m.isUpNext)
    : undefined;

  const steamAuthControl = steamUser ? (
    <div className="border border-bt-border bg-bt-surface px-2.5 py-1 flex items-center gap-2">
      {steamUser.avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={steamUser.avatarUrl}
          alt={steamUser.personaName}
          width={24}
          height={24}
          className="h-6 w-6 shrink-0 object-cover border border-bt-border"
        />
      ) : (
        <span className="h-6 w-6 shrink-0 border border-bt-border bg-bt-bg flex items-center justify-center font-sans text-[11px] text-bt-muted">
          {(steamUser.personaName || "ST").slice(0, 2).toUpperCase()}
        </span>
      )}
      <span className="font-sans text-xs font-semibold text-white max-w-[120px] sm:max-w-[140px] truncate">
        {steamUser.personaName}
      </span>
      {/* Phones mount their own bell in the phone top bar. */}
      {!isPhone && (
        <InboxBell
          className="border-l border-bt-border pl-2 ml-0.5"
          onChanged={() => window.location.reload()}
        />
      )}
      {canUseDiscordAuth &&
        (discordLink ? (
          <div className="inline-flex items-center gap-1.5 border-l border-bt-border pl-2 ml-0.5">
            <span
              title={
                discordLink.discordUsername
                  ? `Linked to Discord (@${discordLink.discordUsername})`
                  : "Linked to Discord"
              }
              className="inline-flex items-center gap-1 font-sans text-[11px] text-[#7289DA] max-w-[110px] truncate"
            >
              <DiscordMark className="h-3.5 w-3.5 shrink-0 text-[#5865F2]" />
              <span className="hidden md:inline truncate">
                {discordLink.discordUsername
                  ? `@${discordLink.discordUsername}`
                  : "Linked"}
              </span>
            </span>
            <button
              type="button"
              onClick={() => {
                void handleDiscordUnlink();
              }}
              disabled={unlinkingDiscord}
              title="Unlink Discord account"
              aria-label="Unlink Discord account"
              className="cursor-pointer max-lg:min-h-11 inline-flex items-center gap-0.5 font-sans text-[11px] text-bt-muted hover:text-bt-red transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red font-medium"
            >
              {unlinkingDiscord ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Unlink className="h-3 w-3" />
              )}
              <span className="hidden lg:inline">Unlink</span>
            </button>
          </div>
        ) : (
          <a
            href="/api/auth/discord"
            title="Link Discord so Web, Bot & Activity share your account"
            className="cursor-pointer max-lg:min-h-11 inline-flex items-center gap-1 border-l border-bt-border pl-2 ml-0.5 font-sans text-[11px] text-[#7289DA] hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red font-medium"
          >
            <DiscordMark className="h-3.5 w-3.5 shrink-0 text-[#5865F2]" />
            <span className="hidden sm:inline">Link Discord</span>
          </a>
        ))}
      <button
        type="button"
        onClick={handleSteamSignOut}
        disabled={signingOut}
        title="Sign out"
        aria-label="Sign out"
        className="cursor-pointer max-lg:min-h-11 inline-flex items-center gap-1 border-l border-bt-border pl-2 ml-0.5 font-sans text-[11px] text-bt-muted hover:text-bt-red transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red font-medium"
      >
        {signingOut ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <LogOut className="h-3.5 w-3.5" />
        )}
        <span className="hidden sm:inline">Sign Out</span>
      </button>
    </div>
  ) : hasApiKey ? (
    <div className="flex items-center gap-1.5">
      <a
        href="/api/auth/steam"
        onClick={(e) => {
          void handleDiscordSteamSignIn(e);
        }}
        className="inline-flex items-center gap-1.5 border border-bt-border bg-bt-surface hover:border-bt-red text-white font-condensed font-bold uppercase tracking-wider text-xs px-2.5 sm:px-3 py-1.5 cursor-pointer max-lg:min-h-11 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red"
      >
        <LogIn className="h-3.5 w-3.5 text-bt-red shrink-0" />
        <span className="hidden sm:inline">Sign in with Steam</span>
        <span className="sm:hidden">Steam</span>
      </a>
      {canUseDiscordAuth && (
        <a
          href="/api/auth/discord"
          data-keep-white="true"
          title="Sign in with Discord (or link Discord & Steam together)"
          className="inline-flex items-center gap-1.5 border border-[#5865F2]/70 bg-[#5865F2] hover:bg-[#4752C4] text-white font-condensed font-bold uppercase tracking-wider text-xs px-2.5 sm:px-3 py-1.5 cursor-pointer max-lg:min-h-11 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5865F2]"
        >
          <DiscordMark className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden md:inline">Sign in with Discord</span>
          <span className="md:hidden">Discord</span>
        </a>
      )}
    </div>
  ) : null;

  const brandAriaLabel = initialFamily
    ? "SteamFT Home"
    : activeSavedFamily
      ? `Open ${activeSavedFamily.name} Contribution Board`
      : myActiveFamily || waitlistedFamilies.length > 0
        ? "Return to your saved Steam Family"
        : hasActiveRoster
          ? "Return to SteamFT Launchpad"
          : "SteamFT Home";

  const handleRegionChange = (nextRegion: SteamRegion) => {
    setLoading(true);
    setRegion(nextRegion);
    persistRegionPreference(nextRegion, { syncFamily: true });
  };

  const showDashboard = !showStartScreen && hasActiveRoster;
  const closePhoneSheet = () => setPhoneSheet(null);
  const goToTab = (id: TabId) => {
    setActiveTab(id);
    setPhoneSheet(null);
    window.scrollTo({ top: 0 });
  };
  const moreTabActive = !PHONE_TAB_IDS.includes(activeTab);

  /** The SteamFT mark. Each copy needs its own gradient id: a hidden header's gradient would not paint. */
  const renderBrandMark = (gradientId: string, className = "h-9 w-9 shrink-0") => (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient
          id={gradientId}
          x1="8"
          y1="8"
          x2="56"
          y2="56"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#2AA8FF" />
          <stop offset="52%" stopColor="#2AA8FF" />
          <stop offset="100%" stopColor="#E5002D" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="30.5" fill="#0B1320" />
      <circle
        cx="32"
        cy="32"
        r="29"
        stroke={`url(#${gradientId})`}
        strokeWidth="2.6"
      />
      <circle
        cx="38.5"
        cy="23.5"
        r="6"
        fill="#0B1320"
        stroke="#1E9EFF"
        strokeWidth="3.2"
      />
      <path
        d="M29.5 39.5C30.8 35 34.2 32.5 38.5 32.5C43.6 32.5 47.5 36.2 47.5 41.2V42.5H33.5"
        fill="#0B1320"
        stroke="#1E9EFF"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle
        cx="26"
        cy="26.5"
        r="6.5"
        fill="#0B1320"
        stroke="#FFFFFF"
        strokeWidth="3.4"
      />
      <path
        d="M16 44.5V42.8C16 37.2 20.4 33.8 26 33.8C31.6 33.8 36 37.2 36 42.8V44.5H16Z"
        fill="#0B1320"
        stroke="#FFFFFF"
        strokeWidth="3.4"
        strokeLinejoin="round"
      />
      <line
        x1="21"
        y1="50.5"
        x2="43"
        y2="50.5"
        stroke="#E5002D"
        strokeWidth="3.4"
        strokeLinecap="round"
      />
    </svg>
  );

  /** The family status cards: the desktop rail shows them beside the stage, phones in the More sheet. */
  const renderFamilyRail = (after: () => void = () => {}) => (
    <>
      {/* 2. Family Status & 6-Slot Meter Card */}
      <div className="sft-panel bg-bt-border">
        <div className="bg-bt-surface p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <span className="font-sans text-[11px] text-bt-muted font-medium">
              Active slots
            </span>
            <span className="font-sans text-xs font-medium text-white">
              <span className="text-bt-red">{members.length}</span> / 6
            </span>
          </div>

          {/* 6-Segment Visual Slot Bar */}
          <div
            className="grid grid-cols-6 gap-1.5"
            role="img"
            aria-label={`${members.length} of 6 active Steam Family slots occupied`}
          >
            {Array.from({ length: 6 }, (_, idx) => {
              const filled = idx < members.length;
              return (
                <div
                  key={idx}
                  className={`h-2.5 transition-colors ${
                    filled ? "bg-bt-red" : "bg-bt-border/60"
                  }`}
                />
              );
            })}
          </div>

          {/* Waitlist & Catalog Count */}
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <div className="inline-flex items-center gap-2 bg-bt-elevated border border-bt-border px-2.5 py-1">
              <span className="font-sans text-[11px] text-bt-muted font-medium">
                Waitlist
              </span>
              <span className="font-sans text-xs font-medium text-white">
                {waitlist.length}
              </span>
            </div>

            {analysis && (
              <span className="font-sans text-[11px] text-bt-dim">
                {analysis.uniqueGamesCount} unique
              </span>
            )}
          </div>

          {/* Include Excluded Titles Toggle */}
          <div className="border-t border-bt-border pt-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <span
                id="include-excluded-label"
                className="block font-condensed text-xs font-bold uppercase tracking-wider text-white"
              >
                Include excluded titles
              </span>
              <span className="block font-sans text-[11px] text-bt-dim mt-0.5">
                {analysis
                  ? `${analysis.excludedGamesCount} non-shareable in catalog`
                  : "Non-Family-Sharing games"}
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={includeExcluded}
              aria-labelledby="include-excluded-label"
              onClick={() => {
                setLoading(true);
                setIncludeExcluded((prev) => !prev);
              }}
              className={`sft-hit cursor-pointer relative inline-flex h-5 w-10 shrink-0 items-center border p-0.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red ${
                includeExcluded
                  ? "bg-bt-red border-bt-red"
                  : "bg-bt-bg border-bt-border hover:border-bt-muted"
              }`}
            >
              <span
                className={`h-3.5 w-3.5 transition-transform ${
                  includeExcluded
                    ? "translate-x-[18px] bg-bt-on-accent"
                    : "translate-x-0 bg-bt-muted"
                }`}
              />
            </button>
          </div>
        </div>
      </div>

      {/* 3. Quick Fairness Spotlight */}
      {analysis?.fairness?.upNextMemberName && (
        <div className="p5-frame bg-bt-red/70">
          <div className="bg-bt-surface bg-gradient-to-br from-bt-red/10 via-bt-surface to-bt-surface p-4 space-y-3">
            <div className="p5-tag bg-bt-red px-2 py-0.5">
              <span className="p5-unskew font-sans text-[11px] font-medium text-white">
                Up next to contribute
              </span>
            </div>

            <div className="font-condensed text-2xl leading-none text-white truncate font-bold">
              {analysis.fairness.upNextMemberName}
            </div>

            <div className="grid grid-cols-2 gap-2 bg-bt-bg/85 border border-bt-border p-2.5">
              <div>
                <span className="block font-sans text-[11px] text-bt-dim font-medium">
                  Current
                </span>
                <span className="font-mono text-sm font-medium text-bt-red">
                  {upNextMember
                    ? `${upNextMember.sharePercent.toFixed(1)}%`
                    : "—"}
                </span>
              </div>
              <div className="border-l border-bt-border pl-2.5">
                <span className="block font-sans text-[11px] text-bt-dim font-medium">
                  Equal target
                </span>
                <span className="font-mono text-sm font-medium text-white">
                  {analysis.fairness.expectedSharePercent.toFixed(1)}%
                </span>
              </div>
            </div>

            {activeTab !== "board" && (
              <button
                type="button"
                onClick={() => {
                    setActiveTab("board");
                    after();
                  }}
                className="cursor-pointer max-lg:min-h-11 w-full flex items-center justify-between gap-2 bg-bt-elevated border border-bt-border hover:border-bt-red px-3 py-1.5 max-lg:min-h-11 font-condensed text-xs font-bold uppercase tracking-wider text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red"
              >
                <span>Open Contribution Board</span>
                <ArrowUpRight className="h-3.5 w-3.5 text-bt-red" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* 4. Your Families & Preview Sandbox Switcher */}
      {steamUser &&
        (myActiveFamily || waitlistedFamilies.length > 0) && (
          <div className="bg-bt-surface border border-bt-border p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-bt-border/80">
              <span className="inline-flex items-center gap-1.5 font-sans text-[11px] text-bt-muted font-medium">
                <Bookmark className="h-3 w-3 text-bt-red" />
                Your families
              </span>
              <span className="font-sans text-[11px] text-bt-dim">
                {(myActiveFamily ? 1 : 0) + waitlistedFamilies.length}
              </span>
            </div>

            <div className="space-y-1.5">
              {myActiveFamily && (
                <button
                  type="button"
                  onClick={() => {
                    loadSavedFamily(myActiveFamily);
                    after();
                  }}
                  aria-current={
                    !isPreviewMode &&
                    activeSavedFamily?.slug === myActiveFamily.slug
                      ? "page"
                      : undefined
                  }
                  className={`cursor-pointer max-lg:min-h-11 w-full text-left group flex items-center justify-between gap-2 px-2.5 py-2 max-lg:min-h-12 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red ${
                    !isPreviewMode &&
                    activeSavedFamily?.slug === myActiveFamily.slug
                      ? "bg-bt-elevated border-l-[3px] border-l-bt-red border-y border-r border-y-bt-border border-r-bt-border text-white"
                      : "bg-bt-bg/70 hover:bg-bt-elevated border border-bt-border/80 hover:border-bt-red/60 text-bt-muted hover:text-white"
                  }`}
                >
                  <span className="min-w-0">
                    <span className="block font-condensed text-xs font-bold uppercase tracking-wider text-white truncate">
                      {myActiveFamily.name}
                    </span>
                    <span className="block font-sans text-[11px] text-bt-dim truncate">
                      /f/{myActiveFamily.slug}
                    </span>
                  </span>
                  <span className="shrink-0 bg-bt-red/15 border border-bt-red/50 px-1.5 py-0.5 font-sans text-[11px] text-bt-red font-medium">
                    Active
                  </span>
                </button>
              )}

              {waitlistedFamilies.map((fam) => {
                const isCurrent =
                  !isPreviewMode &&
                  activeSavedFamily?.slug === fam.slug;
                return (
                  <button
                    key={fam.slug}
                    type="button"
                    onClick={() => {
                      loadSavedFamily(fam);
                      after();
                    }}
                    aria-current={isCurrent ? "page" : undefined}
                    className={`cursor-pointer max-lg:min-h-11 w-full text-left group flex items-center justify-between gap-2 px-2.5 py-2 max-lg:min-h-12 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red ${
                      isCurrent
                        ? "bg-bt-elevated border-l-[3px] border-l-bt-red border-y border-r border-y-bt-border border-r-bt-border text-white"
                        : "bg-bt-bg/70 hover:bg-bt-elevated border border-bt-border/80 hover:border-bt-red/60 text-bt-muted hover:text-white"
                    }`}
                  >
                    <span className="min-w-0">
                      <span className="block font-condensed text-xs font-bold uppercase tracking-wider text-white truncate">
                        {fam.name}
                      </span>
                      <span className="block font-sans text-[11px] text-bt-dim truncate">
                        /f/{fam.slug}
                      </span>
                    </span>
                    <span className="shrink-0 bg-bt-bg border border-bt-border px-1.5 py-0.5 font-sans text-[11px] text-bt-muted font-medium">
                      Waitlist
                    </span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => {
                    enterPreviewSandbox();
                    after();
                  }}
                className={`cursor-pointer max-lg:min-h-11 w-full text-left group flex items-center justify-between gap-2 px-2.5 py-2 max-lg:min-h-12 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red ${
                  !activeSavedFamily
                    ? "bg-bt-elevated border-l-[3px] border-l-amber-400 border-y border-r border-y-bt-border border-r-bt-border text-white"
                    : "bg-bt-bg/70 hover:bg-bt-elevated border border-bt-border/80 hover:border-amber-400/60 text-bt-muted hover:text-white"
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <FlaskConical className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                  <span className="font-condensed text-xs font-bold uppercase tracking-wider truncate">
                    Preview Sandbox
                  </span>
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-bt-dim group-hover:text-amber-400 transition-colors" />
              </button>
            </div>
          </div>
        )}

      {/* 5. Owner Delete Family / Preview Reset */}
      {activeSavedFamily && isOwner && (
        <button
          type="button"
          onClick={handleDeleteFamily}
          disabled={deletingFamily}
          className="cursor-pointer max-lg:min-h-11 w-full inline-flex items-center justify-center gap-2 bg-bt-surface border border-bt-border hover:border-bt-red/70 hover:bg-bt-red/10 px-3.5 py-2 max-lg:min-h-11 font-condensed text-xs font-bold uppercase tracking-wider text-bt-muted hover:text-bt-red transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red"
        >
          {deletingFamily ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-bt-red" />
          ) : (
            <Trash2 className="h-3.5 w-3.5 text-bt-red" />
          )}
          <span>Delete Family</span>
        </button>
      )}

      {!activeSavedFamily && (
        <button
          type="button"
          onClick={() => {
            handleResetToLaunchpad();
            after();
          }}
          className="cursor-pointer max-lg:min-h-11 w-full inline-flex items-center justify-center gap-2 bg-bt-surface border border-bt-border hover:border-bt-red/70 hover:bg-bt-elevated px-3.5 py-2.5 max-lg:min-h-11 font-condensed text-xs font-bold uppercase tracking-wider text-bt-muted hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red"
        >
          <RotateCcw className="h-3.5 w-3.5 text-bt-red" />
          <span>Start New Family</span>
        </button>
      )}

      {/* LFG: owners can list open seats, or (full family) list to replace a member */}
      {activeSavedFamily && isOwner && (
        <SeatListingCard
          familyId={activeSavedFamily.id}
          slug={activeSavedFamily.slug}
          memberCount={members.length}
        />
      )}

      {/* Owner-only: who confirmed through the invite link (needed only for LFG) */}
      {activeSavedFamily && isOwner && members.length > 1 && (
        <MemberConfirmationsCard
          slug={activeSavedFamily.slug}
          rosterKey={members.map((m) => m.steamUrlOrId).join("|")}
        />
      )}
    </>
  );

  return (
    <div
      className={`min-h-screen flex flex-col relative bg-bt-bg text-white overflow-x-clip ${
        showDashboard
          ? "sft-tabbar-host max-lg:pb-[calc(var(--sft-tabbar-h)+env(safe-area-inset-bottom))]"
          : ""
      }`}
    >
      {/* Subtle ambient crimson micro-dot top backdrop */}
      <div
        aria-hidden="true"
        className="dot-grid pointer-events-none fixed inset-0 z-0 opacity-75"
      />

      {/* Top Command Header */}
      <header className="max-lg:hidden sticky top-0 z-30 bg-bt-bg/95 backdrop-blur-md border-b border-bt-border">
        {/* 2px solid crimson razor stripe */}
        <div className="h-[2px] w-full bg-bt-red" />

        <div className="mx-auto w-full max-w-[1720px] px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-4">
          {/* Brand Identity */}
          <div className="flex items-center gap-3.5 min-w-0">
            <Link
              href="/"
              onClick={handleBrandClick}
              aria-label={brandAriaLabel}
              className="cursor-pointer max-lg:min-h-11 shrink-0 flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red"
            >
              {renderBrandMark("sft-nav-ring")}
            </Link>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <Link
                  href="/"
                  onClick={handleBrandClick}
                  className="cursor-pointer max-lg:min-h-11 min-w-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red"
                >
                  {/* The start screen has its own <h1>; keep one per page. */}
                  <BrandHeading className="font-display text-2xl sm:text-3xl leading-none tracking-wider uppercase text-white hover:text-white/90 transition-colors truncate">
                    {activeSavedFamily ? activeSavedFamily.name : "STEAMFAMTRACK"}
                  </BrandHeading>
                </Link>
                {isDiscordActivity && (
                  <span className="p5-tag px-2.5 py-0.5 border bg-[#5865F2]/20 border-[#5865F2]/60 text-[#C7CEFF]">
                    <span className="p5-unskew inline-flex items-center gap-1.5 font-sans text-[11px] font-medium">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#5865F2]" />
                      Discord Activity
                    </span>
                  </span>
                )}
                {hasActiveRoster && !activeSavedFamily && (
                  <span className="p5-tag px-2.5 py-0.5 border bg-amber-950/60 border-amber-500/50 text-amber-300">
                    <span className="p5-unskew inline-flex items-center gap-1.5 font-sans text-[11px] font-medium">
                      <FlaskConical className="h-3 w-3" />
                      Preview sandbox
                    </span>
                  </span>
                )}
                {activeSavedFamily && !isOwner && (
                  <span className="p5-tag px-2.5 py-0.5 border bg-bt-elevated border-bt-border text-bt-muted">
                    <span className="p5-unskew inline-flex items-center gap-1.5 font-sans text-[11px] font-medium">
                      <Eye className="h-3 w-3 text-bt-red" />
                      {activeSavedFamily.userRole === "waitlist"
                        ? "WAITLISTED"
                        : "VIEW ONLY"}
                    </span>
                  </span>
                )}
              </div>
              <p className="font-sans text-[11px] text-bt-muted mt-1 truncate font-medium">
                {activeSavedFamily
                  ? `/f/${activeSavedFamily.slug}`
                  : "Steam Family tracker by BelTeez"}
              </p>
            </div>
          </div>

          {/* Right Command Bar & Steam Session Auth */}
          <div className="flex flex-wrap items-center gap-2.5">
            {hasActiveRoster ? (
              <div className="flex flex-wrap items-center gap-2 bg-bt-surface border border-bt-border p-1.5">
                {/* Region Picker */}
                <RegionSelect
                  value={region}
                  onChange={handleRegionChange}
                  ariaLabel="Pricing region"
                  compact
                />

                {/* Edit Roster (Owner or Preview Sandbox) */}
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => setEditorOpen(true)}
                    className="cursor-pointer max-lg:min-h-11 inline-flex items-center gap-1.5 bg-bt-elevated border border-bt-border px-3 py-1.5 font-condensed text-xs font-bold uppercase tracking-wider text-white hover:border-bt-red transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red"
                  >
                    <Users className="h-3.5 w-3.5 text-bt-red" />
                    <span>Edit Roster</span>
                    <span className="font-sans text-[11px] text-bt-muted">
                      ({members.length}/6)
                    </span>
                  </button>
                )}

                {/* Save to Steam Account (Preview Sandbox Only) */}
                {!activeSavedFamily && hasDatabase && (
                  <button
                    type="button"
                    onClick={() => setSaveModalOpen(true)}
                    className="cursor-pointer max-lg:min-h-11 inline-flex items-center gap-1.5 bg-bt-bg border border-bt-red/50 px-3 py-1.5 font-condensed text-xs font-bold uppercase tracking-wider text-white hover:bg-bt-red/15 hover:border-bt-red transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red"
                  >
                    <Save className="h-3.5 w-3.5 text-bt-red" />
                    Save to Steam Account
                  </button>
                )}

                {/* Primary Refresh CTA */}
                <button
                  type="button"
                  onClick={triggerRefresh}
                  disabled={loading}
                  className="cursor-pointer max-lg:min-h-11 p5-btn inline-flex items-center gap-1.5 bg-bt-red hover:bg-bt-red-hover px-4 py-1.5 font-condensed text-xs font-extrabold uppercase tracking-widest text-white disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                  />
                  Refresh
                </button>
              </div>
            ) : null}

            <Link
              href={
                activeSavedFamily
                  ? `/wrapped?mode=family&slug=${encodeURIComponent(
                      activeSavedFamily.slug
                    )}`
                  : "/wrapped"
              }
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 bg-bt-elevated hover:bg-bt-red border border-amber-500/50 hover:border-bt-red font-condensed font-bold uppercase tracking-wider text-xs text-white transition-colors"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-400" />
              <span>2026 Wrapped</span>
            </Link>

            <HeaderThemeSwitcher
              onOpenThemesTab={
                hasActiveRoster ? () => setActiveTab("themes") : undefined
              }
            />

            {steamAuthControl}
          </div>
        </div>
      </header>

      {/* Phone top bar: brand, inbox and one menu button. Everything else lives in sheets. */}
      <header className="lg:hidden sticky top-0 z-30 bg-bt-bg/95 backdrop-blur-md border-b border-bt-border pt-[env(safe-area-inset-top)]">
        <div className="h-[2px] w-full bg-bt-red" />
        <div className="flex h-14 items-center gap-1 pl-3 pr-1.5">
          <Link
            href="/"
            onClick={handleBrandClick}
            aria-label={brandAriaLabel}
            className="cursor-pointer max-lg:min-h-11 flex min-w-0 flex-1 items-center gap-2.5 self-stretch focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-bt-red"
          >
            {renderBrandMark("sft-phone-ring", "h-8 w-8 shrink-0")}
            <span className="min-w-0">
              <span className="block truncate font-display text-[22px] leading-none tracking-wider uppercase text-white">
                {activeSavedFamily ? activeSavedFamily.name : "STEAMFAMTRACK"}
              </span>
              <span className="mt-0.5 flex min-w-0 items-center gap-1.5 font-sans text-xs text-bt-muted">
                {isDiscordActivity ? (
                  <>
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#5865F2]" />
                    <span className="truncate">Discord Activity</span>
                  </>
                ) : hasActiveRoster && !activeSavedFamily ? (
                  <>
                    <FlaskConical className="h-3 w-3 shrink-0 text-amber-400" />
                    <span className="truncate text-amber-300">Preview sandbox</span>
                  </>
                ) : activeSavedFamily && !isOwner ? (
                  <>
                    <Eye className="h-3 w-3 shrink-0 text-bt-red" />
                    <span className="truncate">
                      {activeSavedFamily.userRole === "waitlist" ? "Waitlisted" : "View only"}
                    </span>
                  </>
                ) : (
                  <span className="truncate">
                    {activeSavedFamily
                      ? `/f/${activeSavedFamily.slug}`
                      : "Steam Family tracker by BelTeez"}
                  </span>
                )}
              </span>
            </span>
          </Link>

          {steamUser && isPhone && (
            <InboxBell phone onChanged={() => window.location.reload()} />
          )}

          {!steamUser && hasApiKey && (
            <a
              href="/api/auth/steam"
              onClick={(e) => {
                void handleDiscordSteamSignIn(e);
              }}
              className="inline-flex h-11 shrink-0 items-center gap-1.5 border border-bt-border bg-bt-surface px-3 font-condensed text-sm font-bold uppercase tracking-wider text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red"
            >
              <LogIn className="h-4 w-4 text-bt-red shrink-0" />
              Sign in
            </a>
          )}

          <button
            type="button"
            data-mobile-menu
            onClick={() => setPhoneSheet("menu")}
            aria-label="Menu: account, theme and settings"
            aria-haspopup="dialog"
            className="cursor-pointer inline-flex h-11 w-11 shrink-0 items-center justify-center text-white focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-bt-red"
          >
            {steamUser?.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={steamUser.avatarUrl}
                alt=""
                width={30}
                height={30}
                className="h-[30px] w-[30px] object-cover border border-bt-border"
              />
            ) : (
              <Menu className="h-6 w-6" />
            )}
          </button>
        </div>
      </header>

      {/* Main Content: Launchpad vs. Active 2-Column Workspace */}
      <main className="relative z-10 mx-auto w-full max-w-[1720px] flex-1 px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
        {/* A stranger may have put this account on their roster: offer the way out here too. */}
        {steamUser && !isDiscordActivity && (
          <UnconfirmedSeatsNotice className="mb-6" dismissible onChanged={() => window.location.reload()} />
        )}
        {isDiscordActivity && discordUnlinked && !steamUser && (
          <div className="mb-6 border border-[#5865F2]/60 bg-bt-surface p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <div className="font-sans text-[11px] text-[#9AA4FF] font-medium">
                Discord activity · link Steam account
              </div>
              <p className="text-sm text-bt-muted">
                Signed in as{" "}
                <span className="text-white font-semibold">
                  {discordUnlinked.username}
                </span>
                . Verify your Steam account once to auto-load your family inside
                Discord.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  void openExternalUrl(
                    `${PUBLIC_SITE_URL}/api/auth/steam?discord_link=${encodeURIComponent(
                      discordUnlinked.linkToken
                    )}`,
                    discordSdkRef.current
                  );
                }}
                className="p5-btn cursor-pointer max-lg:min-h-11 inline-flex items-center gap-1.5 bg-[#5865F2] hover:bg-[#4752C4] text-white font-condensed font-bold uppercase tracking-wider text-xs px-3.5 py-2 transition-colors"
              >
                <LogIn className="h-3.5 w-3.5 shrink-0" />
                <span>Verify &amp; Link Steam</span>
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
              </button>
              <button
                type="button"
                disabled={discordActivityLoading}
                onClick={() => void syncDiscordActivitySession()}
                className="cursor-pointer max-lg:min-h-11 inline-flex items-center gap-1.5 border border-bt-border bg-bt-bg hover:border-bt-red text-white font-condensed font-bold uppercase tracking-wider text-xs px-3 py-2 transition-colors disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${
                    discordActivityLoading ? "animate-spin" : ""
                  }`}
                />
                <span>I&apos;ve Linked — Refresh</span>
              </button>
            </div>
          </div>
        )}
        {showStartScreen ? (
          <>
            {/* The start screen is in the static HTML so first-time visitors see it on
                first paint. Returning accounts get this spinner instead until the account
                check below decides (html[data-sft-start-hold], set by the head script). */}
            {!meLoaded && (
              <div className="sft-start-wait min-h-[50vh] items-center justify-center">
                <Loader2 className="h-6 w-6 animate-spin text-bt-red" aria-label="Loading" />
              </div>
            )}
            <div className="sft-start-screen">
            {(error || notice) && (
              <div
                role={error ? "alert" : "status"}
                className={`mb-6 border px-4 py-3 text-sm text-white ${
                  error ? "border-bt-red/60 bg-bt-red/10" : "border-emerald-500/40 bg-emerald-950/40"
                }`}
              >
                {error ?? notice}
              </div>
            )}
            <StartScreen signedIn={Boolean(steamUser)} onTrack={handleStartTrack} />
            </div>
          </>
        ) : !hasActiveRoster ? (
          <FamilyLaunchpad
            initialRegion={region}
            onRegionChange={(nextRegion) => {
              setRegion(nextRegion);
              persistRegionPreference(nextRegion, { syncFamily: false });
            }}
            onSteamSignIn={
              isDiscordActivity
                ? (e) => {
                    void handleDiscordSteamSignIn(e);
                  }
                : undefined
            }
            hasApiKey={hasApiKey}
            variant={startChoice === "track" && !hasSavedFamilies ? "guided" : "default"}
            steamUser={steamUser}
            discordLink={discordLink}
            canUseDiscordAuth={canUseDiscordAuth}
            unlinkingDiscord={unlinkingDiscord}
            onUnlinkDiscord={() => {
              void handleDiscordUnlink();
            }}
            savedFamilies={[
              ...(myActiveFamily
                ? [
                    {
                      slug: myActiveFamily.slug,
                      name: myActiveFamily.name,
                      role: "active" as const,
                    },
                  ]
                : []),
              ...waitlistedFamilies.map((f) => ({
                slug: f.slug,
                name: f.name,
                role: "waitlist" as const,
              })),
            ]}
            onSelectSavedFamily={(slug) => {
              const target =
                myActiveFamily?.slug === slug
                  ? myActiveFamily
                  : waitlistedFamilies.find((f) => f.slug === slug);
              if (target) loadSavedFamily(target);
            }}
            recentFamilies={[]}
            loading={loading}
            error={error}
            onLaunch={handleLaunchFamily}
          />
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-[310px_minmax(0,1fr)] 2xl:grid-cols-[340px_minmax(0,1fr)] gap-6 lg:gap-8">
            {/* Left Sticky Command Rail (desktop; phones get the tab bar + More sheet) */}
            {!isPhone && (
            <aside className="max-lg:hidden xl:sticky xl:top-24 xl:self-start space-y-5">
              {/* 1. Tactical Navigation Stack */}
              <nav
                aria-label="Dashboard sections"
                className="bg-bt-surface border border-bt-border p-1.5"
              >
                <div className="hidden xl:flex items-center justify-between px-2.5 pt-1.5 pb-2 mb-1 border-b border-bt-border/80">
                  <span className="font-sans text-[11px] text-bt-dim font-medium">
                    Navigation · modules
                  </span>
                  <span className="font-sans text-[11px] text-bt-red">
                    {activeNav.index}/{String(NAV_ITEMS.length).padStart(2, "0")}
                  </span>
                </div>

                <div className="flex xl:flex-col gap-1.5 overflow-x-auto xl:overflow-visible tier-rail pb-1.5 xl:pb-0">
                  {NAV_ITEMS.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setActiveTab(item.id)}
                        aria-current={isActive ? "page" : undefined}
                        className={`cursor-pointer max-lg:min-h-11 shrink-0 xl:shrink group flex items-center justify-between gap-3 px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red ${
                          isActive
                            ? "bg-bt-elevated text-white border-l-[3px] border-l-bt-red border-y border-r border-y-bt-border border-r-bt-border"
                            : "bg-transparent text-bt-muted hover:text-white hover:bg-bt-elevated/60 border-l-[3px] border-l-transparent border-y border-r border-y-transparent border-r-transparent"
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`font-sans text-[11px] tracking-wider ${
                              isActive
                                ? "text-bt-red font-medium"
                                : "text-bt-dim group-hover:text-bt-muted"
                            }`}
                          >
                            {item.index}
                          </span>
                          <Icon
                            className={`h-4 w-4 shrink-0 ${
                              isActive
                                ? "text-white"
                                : "text-bt-dim group-hover:text-white"
                            }`}
                          />
                          <span className="font-condensed text-sm font-bold uppercase tracking-wider whitespace-nowrap xl:whitespace-normal">
                            {item.label}
                          </span>
                        </span>

                        <span className="flex items-center gap-1.5 shrink-0">
                          {item.id === "history" && snapshots.length > 0 && (
                            <span className="bg-bt-bg border border-bt-border px-1.5 py-0.5 font-sans text-[11px] text-white">
                              {snapshots.length}
                            </span>
                          )}
                          {isActive && (
                            <ChevronRight className="h-3.5 w-3.5 text-bt-red" />
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </nav>

              {renderFamilyRail()}
            </aside>
            )}

            {/* Right Main Stage */}
            <section className="min-w-0 space-y-6">
              {/* Phone command strip: region, roster and refresh in thumb reach */}
              <div className="lg:hidden space-y-2">
                <div className="flex items-stretch gap-2">
                  <button
                    type="button"
                    onClick={() => setPhoneSheet("region")}
                    aria-label={`Pricing region: ${activeRegion.label}. Change`}
                    className="cursor-pointer inline-flex min-h-11 min-w-0 flex-1 items-center gap-2 border border-bt-border bg-bt-surface px-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red"
                  >
                    <Globe className="h-4 w-4 shrink-0 text-bt-red" />
                    <span className="min-w-0 truncate font-sans text-sm text-white">
                      <span className="font-semibold">{activeRegion.currency}</span>
                      <span className="text-bt-muted"> · {activeRegion.label}</span>
                    </span>
                  </button>
                  {isOwner && (
                    <button
                      type="button"
                      data-mobile-edit-roster
                      onClick={() => setEditorOpen(true)}
                      className="cursor-pointer inline-flex min-h-11 shrink-0 items-center gap-1.5 border border-bt-border bg-bt-elevated px-3 font-condensed text-sm font-bold uppercase tracking-wider text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red"
                    >
                      <Users className="h-4 w-4 text-bt-red" />
                      Roster
                      <span className="font-sans text-xs font-medium text-bt-muted">
                        {members.length}/6
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={triggerRefresh}
                    disabled={loading}
                    aria-label="Refresh Steam data"
                    className="cursor-pointer inline-flex h-11 w-11 shrink-0 items-center justify-center bg-bt-red text-white disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red"
                  >
                    <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
                  </button>
                </div>
                {!activeSavedFamily && hasDatabase && (
                  <button
                    type="button"
                    onClick={() => setSaveModalOpen(true)}
                    className="cursor-pointer w-full inline-flex min-h-11 items-center justify-center gap-2 border border-bt-red/60 bg-bt-red/10 px-3 font-condensed text-sm font-bold uppercase tracking-wider text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red"
                  >
                    <Save className="h-4 w-4 text-bt-red" />
                    Save to Steam account
                  </button>
                )}
              </div>
              {/* Active View Section Header Bar */}
              <div className="flex flex-wrap items-end justify-between gap-4 border-b border-bt-border pb-4 max-lg:pb-3">
                <div className="flex items-baseline gap-3 min-w-0">
                  <span className="font-mono text-sm sm:text-base font-medium text-bt-red tracking-wider shrink-0">
                    {`${activeNav.index} //`}
                  </span>
                  <h2 className="font-display text-3xl sm:text-4xl leading-none tracking-wider uppercase text-white truncate max-lg:whitespace-normal">
                    {activeNav.sectionTitle}
                  </h2>
                </div>

                <div className="max-lg:hidden inline-flex items-center gap-2 bg-bt-surface border border-bt-border px-3 py-1.5 font-sans text-xs shrink-0">
                  <span className="h-1.5 w-1.5 bg-bt-red" />
                  <span className="text-white font-medium">
                    {activeRegion.currency} ({activeRegion.symbol})
                  </span>
                  <span className="text-bt-dim">{"//"}</span>
                  <span className="text-bt-muted">{activeRegion.label}</span>
                </div>
              </div>

              {/* Notice Banner */}
              {notice && (
                <div
                  role="status"
                  className="border border-emerald-500/40 border-l-4 border-l-emerald-400 bg-emerald-950/30 px-4 py-3 font-sans text-xs sm:text-sm text-emerald-200"
                >
                  {notice}
                </div>
              )}

              {/* Error Banner */}
              {error && (
                <div
                  role="alert"
                  className="border border-bt-red/40 border-l-4 border-l-bt-red bg-bt-red/10 px-4 py-3 text-sm text-white flex flex-wrap items-center justify-between gap-4"
                >
                  <span className="font-sans text-xs sm:text-sm">{error}</span>
                  {isOwner && (
                    <button
                      type="button"
                      onClick={() => setEditorOpen(true)}
                      className="cursor-pointer max-lg:min-h-11 shrink-0 inline-flex items-center gap-1.5 bg-bt-elevated border border-bt-red/60 hover:bg-bt-red px-3 py-1.5 font-condensed text-xs font-bold uppercase tracking-wider text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red"
                    >
                      <Users className="h-3.5 w-3.5" />
                      Edit Roster
                    </button>
                  )}
                </div>
              )}

              {/* Per-Member Lookup Warnings Banner */}
              {warnings.length > 0 && (
                <div
                  role="status"
                  className="border-y border-r border-amber-500/35 border-l-4 border-l-amber-400 bg-amber-500/10 px-5 py-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <p className="font-condensed text-sm font-bold uppercase tracking-wider text-amber-200">
                          {warnings.length === 1
                            ? "1 Member Lookup Issue"
                            : `${warnings.length} Member Lookup Issues`}
                        </p>
                        <p className="font-sans text-[11px] text-amber-200/75 mt-0.5">
                          Fix Steam IDs/URLs or ask affected members to set
                          Steam Privacy &rarr; Game Details to Public.
                        </p>
                      </div>
                    </div>

                    {isOwner && (
                      <button
                        type="button"
                        onClick={() => setEditorOpen(true)}
                        className="cursor-pointer max-lg:min-h-11 shrink-0 inline-flex items-center gap-1.5 bg-bt-elevated border border-amber-400/50 hover:border-amber-300 px-3 py-1.5 font-condensed text-xs font-bold uppercase tracking-wider text-amber-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
                      >
                        <Users className="h-3.5 w-3.5 text-amber-400" />
                        Edit Roster
                      </button>
                    )}
                  </div>

                  <ul className="space-y-1.5 border-t border-amber-500/20 pt-2.5">
                    {warnings.map((w) => (
                      <li
                        key={`${w.memberId}-${w.steamInput}`}
                        className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 font-sans text-xs text-amber-100/90"
                      >
                        <span className="font-semibold text-white">
                          {w.memberName}
                        </span>
                        {w.steamInput && (
                          <span className="text-[11px] text-amber-200/60">
                            ({w.steamInput})
                          </span>
                        )}
                        <span className="text-amber-400">{"//"}</span>
                        <span className="text-amber-100/85">{w.reason}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Main View Content */}
              {activeTab === "themes" ? (
                <ThemeGalleryTab
                  onThemeApplied={(theme) =>
                    showNotice(`Theme switched to ${theme.name}.`)
                  }
                />
              ) : loading && !analysis ? (
                <div className="sft-panel bg-bt-border">
                  <div className="bg-bt-surface flex flex-col items-center justify-center py-24 px-6 gap-3">
                    <Loader2 className="h-7 w-7 animate-spin text-bt-red" />
                    <p className="font-sans text-xs text-bt-muted font-medium">
                      Analyzing Steam Family libraries...
                    </p>
                  </div>
                </div>
              ) : (
                analysis && (
                  <>
                    {activeTab === "board" && (
                      <>
                        {lockedSlots.length > 0 && activeLockedSlots(lockedSlots).length > 0 && (
                          <div className="mb-4 border border-amber-500/40 bg-amber-500/[0.06] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex flex-wrap items-center gap-2">
                              <Lock className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                              <span className="font-condensed font-bold uppercase tracking-wider text-amber-300">
                                {activeLockedSlots(lockedSlots).length} Locked{" "}
                                {activeLockedSlots(lockedSlots).length === 1
                                  ? "Seat"
                                  : "Seats"}
                              </span>
                              <span className="text-bt-muted">
                                ({members.length + activeLockedSlots(lockedSlots).length}/
                                {MAX_FAMILY_SEATS} occupied) ·{" "}
                                {activeLockedSlots(lockedSlots)
                                  .map(
                                    (s) =>
                                      `${s.formerName} unlocks ${s.unlocksAt} (${daysUntilUnlock(s.unlocksAt)}d left)`
                                  )
                                  .join(" · ")}
                              </span>
                            </div>
                            {isOwner && (
                              <button
                                type="button"
                                onClick={() => setEditorOpen(true)}
                                className="font-mono text-[10px] uppercase tracking-wider text-amber-300 hover:text-white underline cursor-pointer max-lg:min-h-11 max-lg:inline-flex max-lg:min-h-11 max-lg:items-center"
                              >
                                Manage seats
                              </button>
                            )}
                          </div>
                        )}
                      <ContributionBoard analysis={analysis} />
                      </>
                    )}
                    {activeTab === "overlap" && (
                      <OverlapAndCatalog
                        key={`${activeSavedFamily?.slug ?? "preview"}-${region}-${includeExcluded}`}
                        analysis={analysis}
                      />
                    )}
                    {activeTab === "simulator" && (
                      <SwapSimulator
                        activeLibraries={activeLibraries}
                        waitlistLibraries={waitlistLibraries}
                        region={region}
                        includeExcluded={includeExcluded}
                      />
                    )}
                    {activeTab === "history" && (
                      <MonthlyHistory
                        slug={activeSavedFamily?.slug}
                        analysis={analysis}
                        snapshots={snapshots}
                        hasDatabase={hasDatabase}
                        onSaveSnapshot={
                          activeSavedFamily && isOwner
                            ? handleSaveSnapshot
                            : undefined
                        }
                        onOpenSaveModal={
                          !activeSavedFamily
                            ? () => setSaveModalOpen(true)
                            : undefined
                        }
                      />
                    )}
                    {activeTab === "checker" && (
                      <GameCheckerCard
                        activeLibraries={activeLibraries}
                        waitlistLibraries={waitlistLibraries}
                        region={region}
                        fairness={analysis.fairness}
                        currentUserName={steamUser?.personaName}
                        currentUserSteamId64={steamUser?.steamId64}
                        familySlug={activeSavedFamily?.slug}
                        familyRole={activeSavedFamily?.userRole}
                      />
                    )}
                    {activeTab === "leaderboard" && (
                      <FamilyLeaderboard
                        analysis={analysis}
                        activeLibraries={activeLibraries}
                        waitlistLibraries={waitlistLibraries}
                        region={region}
                        includeExcluded={includeExcluded}
                      />
                    )}
                  </>
                )
              )}

              {/* Community & project links, spread under the main stage */}
              <CommunityLinksCard />
            </section>
          </div>
        )}
      </main>

      <SiteFooter />

      {/* Phone bottom tab bar: the four most used sections + More */}
      {showDashboard && (
        <nav
          aria-label="Dashboard sections"
          className="lg:hidden fixed inset-x-0 bottom-0 z-40 border-t border-bt-border bg-bt-bg/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
        >
          <div className="grid h-[62px] grid-cols-5">
            {PHONE_TAB_IDS.map((id) => {
              const item = NAV_ITEMS.find((n) => n.id === id) ?? NAV_ITEMS[0];
              const Icon = id === "checker" ? ShoppingCart : item.icon;
              const isActive = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  data-mobile-tab={id}
                  onClick={() => goToTab(id)}
                  aria-current={isActive ? "page" : undefined}
                  aria-label={item.label}
                  className={`cursor-pointer max-lg:min-h-11 relative flex flex-col items-center justify-center gap-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-bt-red ${
                    isActive ? "text-white" : "text-bt-muted"
                  }`}
                >
                  {isActive && (
                    <span aria-hidden="true" className="absolute inset-x-3 top-0 h-[3px] bg-bt-red" />
                  )}
                  <Icon className={`h-5 w-5 ${isActive ? "text-bt-red" : ""}`} />
                  <span className="font-condensed text-[13px] font-bold uppercase leading-none tracking-wider">
                    {item.short}
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              data-mobile-more
              onClick={() => setPhoneSheet("more")}
              aria-haspopup="dialog"
              aria-label="More sections and family tools"
              className={`cursor-pointer max-lg:min-h-11 relative flex flex-col items-center justify-center gap-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-bt-red ${
                moreTabActive ? "text-white" : "text-bt-muted"
              }`}
            >
              {moreTabActive && (
                <span aria-hidden="true" className="absolute inset-x-3 top-0 h-[3px] bg-bt-red" />
              )}
              <MoreHorizontal className={`h-5 w-5 ${moreTabActive ? "text-bt-red" : ""}`} />
              <span className="font-condensed text-[13px] font-bold uppercase leading-none tracking-wider">
                {moreTabActive ? activeNav.short : "More"}
              </span>
            </button>
          </div>
        </nav>
      )}

      {isPhone && phoneSheet === "more" && (
        <PhoneSheet title="More" onClose={closePhoneSheet}>
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-2">
              {NAV_ITEMS.filter((item) => !PHONE_TAB_IDS.includes(item.id)).map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-sheet-tab={item.id}
                    onClick={() => goToTab(item.id)}
                    aria-current={isActive ? "page" : undefined}
                    className={`cursor-pointer flex min-h-12 items-center gap-3 border px-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red ${
                      isActive
                        ? "border-bt-red bg-bt-elevated text-white"
                        : "border-bt-border bg-bt-bg/60 text-bt-muted"
                    }`}
                  >
                    <Icon className={`h-5 w-5 shrink-0 ${isActive ? "text-bt-red" : ""}`} />
                    <span className="flex-1 font-condensed text-base font-bold uppercase tracking-wider">
                      {item.label}
                    </span>
                    {item.id === "history" && snapshots.length > 0 && (
                      <span className="border border-bt-border bg-bt-bg px-1.5 py-0.5 font-sans text-xs text-white">
                        {snapshots.length}
                      </span>
                    )}
                    <ChevronRight className="h-4 w-4 shrink-0 text-bt-dim" />
                  </button>
                );
              })}
            </div>
            <div className="space-y-1">
              <p className="font-sans text-xs font-medium text-bt-muted">Your family</p>
              <div className="space-y-4">{renderFamilyRail(closePhoneSheet)}</div>
            </div>
          </div>
        </PhoneSheet>
      )}

      {isPhone && phoneSheet === "region" && (
        <PhoneSheet title="Pricing region" onClose={closePhoneSheet}>
          <div role="radiogroup" aria-label="Pricing region" className="grid grid-cols-1 gap-2">
            {(Object.keys(STEAM_REGIONS) as SteamRegion[]).map((code) => {
              const info = STEAM_REGIONS[code];
              const selected = code === region;
              return (
                <button
                  key={code}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => {
                    if (!selected) handleRegionChange(code);
                    closePhoneSheet();
                  }}
                  className={`cursor-pointer flex min-h-12 items-center gap-3 border px-3.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red ${
                    selected
                      ? "border-bt-red bg-bt-red/15 text-white"
                      : "border-bt-border bg-bt-bg/60 text-bt-muted"
                  }`}
                >
                  <span className="w-12 shrink-0 font-mono text-sm font-medium text-white">
                    {info.symbol} {info.currency}
                  </span>
                  <span className="flex-1 font-sans text-sm">{info.label}</span>
                  {selected && <Check className="h-4 w-4 shrink-0 text-bt-red" />}
                </button>
              );
            })}
          </div>
        </PhoneSheet>
      )}

      {isPhone && phoneSheet === "menu" && (
        <PhoneSheet title="Menu" onClose={closePhoneSheet}>
          <div className="space-y-6">
            <section className="space-y-2" aria-label="Account">
              {steamUser ? (
                <>
                  <div className="flex items-center gap-3 border border-bt-border bg-bt-bg/60 p-3">
                    {steamUser.avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={steamUser.avatarUrl}
                        alt=""
                        width={40}
                        height={40}
                        className="h-10 w-10 shrink-0 object-cover border border-bt-border"
                      />
                    ) : (
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center border border-bt-border bg-bt-bg font-sans text-sm text-bt-muted">
                        {(steamUser.personaName || "ST").slice(0, 2).toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-sans text-base font-semibold text-white">
                        {steamUser.personaName}
                      </div>
                      <div className="font-sans text-xs text-bt-muted">Signed in with Steam</div>
                    </div>
                  </div>
                  {canUseDiscordAuth &&
                    (discordLink ? (
                      <div className="flex min-h-12 items-center gap-3 border border-bt-border bg-bt-bg/60 pl-3">
                        <DiscordMark className="h-5 w-5 shrink-0 text-[#5865F2]" />
                        <span className="min-w-0 flex-1 truncate font-sans text-sm text-[#AAB4FF]">
                          {discordLink.discordUsername
                            ? `Linked to @${discordLink.discordUsername}`
                            : "Discord linked"}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            void handleDiscordUnlink();
                          }}
                          disabled={unlinkingDiscord}
                          className="cursor-pointer inline-flex min-h-12 items-center gap-1.5 border-l border-bt-border px-3.5 font-sans text-sm text-bt-muted disabled:opacity-50"
                        >
                          {unlinkingDiscord ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Unlink className="h-4 w-4" />
                          )}
                          Unlink
                        </button>
                      </div>
                    ) : (
                      <a
                        href="/api/auth/discord"
                        data-keep-white="true"
                        className="flex min-h-12 items-center justify-center gap-2 bg-[#5865F2] px-3.5 font-condensed text-sm font-bold uppercase tracking-wider text-white"
                      >
                        <DiscordMark className="h-5 w-5 shrink-0" />
                        Link Discord
                      </a>
                    ))}
                  <button
                    type="button"
                    onClick={() => {
                      void handleSteamSignOut();
                      closePhoneSheet();
                    }}
                    disabled={signingOut}
                    className="cursor-pointer flex w-full min-h-12 items-center justify-center gap-2 border border-bt-border bg-bt-bg/60 px-3.5 font-condensed text-sm font-bold uppercase tracking-wider text-bt-muted disabled:opacity-50"
                  >
                    {signingOut ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <LogOut className="h-4 w-4" />
                    )}
                    Sign out
                  </button>
                </>
              ) : hasApiKey ? (
                <>
                  <a
                    href="/api/auth/steam"
                    onClick={(e) => {
                      void handleDiscordSteamSignIn(e);
                    }}
                    className="flex min-h-12 items-center justify-center gap-2 border border-bt-border bg-bt-elevated px-3.5 font-condensed text-base font-bold uppercase tracking-wider text-white"
                  >
                    <LogIn className="h-5 w-5 text-bt-red" />
                    Sign in with Steam
                  </a>
                  {canUseDiscordAuth && (
                    <a
                      href="/api/auth/discord"
                      data-keep-white="true"
                      className="flex min-h-12 items-center justify-center gap-2 bg-[#5865F2] px-3.5 font-condensed text-base font-bold uppercase tracking-wider text-white"
                    >
                      <DiscordMark className="h-5 w-5 shrink-0" />
                      Sign in with Discord
                    </a>
                  )}
                  <p className="font-sans text-xs text-bt-muted">
                    Signing in saves your family so everyone sees the same board.
                  </p>
                </>
              ) : null}
            </section>

            <section className="grid grid-cols-1 gap-2" aria-label="Shortcuts">
              <Link
                href={
                  activeSavedFamily
                    ? `/wrapped?mode=family&slug=${encodeURIComponent(activeSavedFamily.slug)}`
                    : "/wrapped"
                }
                className="flex min-h-12 items-center gap-3 border border-amber-500/50 bg-bt-bg/60 px-3.5 font-condensed text-base font-bold uppercase tracking-wider text-white"
              >
                <Sparkles className="h-5 w-5 text-amber-400" />
                <span className="flex-1">2026 Wrapped</span>
                <ChevronRight className="h-4 w-4 text-bt-dim" />
              </Link>
              {hasActiveRoster && !showStartScreen && (
                <button
                  type="button"
                  onClick={() => setPhoneSheet("region")}
                  className="cursor-pointer flex min-h-12 items-center gap-3 border border-bt-border bg-bt-bg/60 px-3.5 text-left"
                >
                  <Globe className="h-5 w-5 text-bt-red" />
                  <span className="flex-1 font-condensed text-base font-bold uppercase tracking-wider text-white">
                    Pricing region
                  </span>
                  <span className="font-sans text-sm text-bt-muted">{activeRegion.currency}</span>
                  <ChevronRight className="h-4 w-4 text-bt-dim" />
                </button>
              )}
            </section>

            <section className="space-y-2" aria-label="Theme">
              <div className="flex items-center justify-between gap-2">
                <p className="inline-flex items-center gap-1.5 font-sans text-xs font-medium text-bt-muted">
                  <Palette className="h-3.5 w-3.5 text-bt-red" /> Theme
                </p>
                {showDashboard && (
                  <button
                    type="button"
                    onClick={() => goToTab("themes")}
                    className="cursor-pointer inline-flex min-h-11 items-center gap-1 font-sans text-sm text-bt-red"
                  >
                    Themes studio <ChevronRight className="h-4 w-4" />
                  </button>
                )}
              </div>
              <ThemeSwatchList />
            </section>
          </div>
        </PhoneSheet>
      )}

      <MemberEditorModal
        key={`${editorOpen}-${members.length}-${waitlist.length}-${lockedSlots.length}`}
        isOpen={editorOpen}
        onClose={() => setEditorOpen(false)}
        members={members}
        waitlist={waitlist}
        lockedSlots={lockedSlots}
        hasApiKey={hasApiKey}
        steamUser={steamUser}
        onSave={handleSaveMembers}
        requireJoinDates={Boolean(activeSavedFamily && isOwner)}
      />

      <SaveFamilyModal
        key={`save-${saveModalOpen}`}
        isOpen={saveModalOpen}
        onClose={() => setSaveModalOpen(false)}
        region={region}
        members={members}
        waitlist={waitlist}
        analysis={analysis}
        steamUser={steamUser}
        canUseDiscordAuth={canUseDiscordAuth}
        onSteamSignIn={
          isDiscordActivity
            ? (e) => {
                void handleDiscordSteamSignIn(e);
              }
            : undefined
        }
        onSaved={(fam: AccountSavedFamily) => {
          isPreviewModeRef.current = false;
          setIsPreviewMode(false);
          setActiveSavedFamily(fam);
          setMyActiveFamily(fam);
          setSnapshots(fam.snapshots ?? []);
          setSaveModalOpen(false);
          showNotice(`Saved "${fam.name}" to your Steam account.`);
        }}
      />
    </div>
  );
}
