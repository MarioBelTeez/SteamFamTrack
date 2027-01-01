"use client";

import { confirmAction } from "@/components/ConfirmDialog";
import { Fragment, type MouseEvent, useCallback, useEffect, useRef, useState } from "react";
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
import { FamilySetup } from "@/components/setup/FamilySetup";
import { RegionSelect } from "@/components/RegionSelect";
import { LoadingScreen } from "@/components/LoadingScreen";
import { SaveFamilyModal } from "@/components/SaveFamilyModal";
import { SiteFooter } from "@/components/SiteFooter";
import { StartScreen } from "@/components/StartScreen";
import {
  FAMILY_NAME_STORAGE_KEY,
  HAS_FAMILY_STORAGE_KEY,
  START_HOLD_ATTR,
  authErrorMessage,
  responseHasSavedFamily,
  shouldShowStartScreen,
} from "@/lib/start-screen";
import {
  forgetUnsavedFamily,
  keepUnsavedFamily,
  readUnsavedFamily,
} from "@/lib/unsaved-family";
import { SeatListingCard } from "@/components/lfg/SeatListingCard";
import { MemberConfirmationsCard } from "@/components/MemberConfirmationsCard";
import { FamilySettings } from "@/components/FamilySettings";
import { InboxBell } from "@/components/InboxBell";
import { UnconfirmedSeatsNotice } from "@/components/UnconfirmedSeatsNotice";
import { SwapSimulator } from "@/components/SwapSimulator";
import { PhoneSheet } from "@/components/PhoneSheet";
import { ProfilePanel } from "@/components/ProfilePanel";
import { SideDrawer } from "@/components/SideDrawer";
import { useIsPhone } from "@/components/useIsPhone";
import {
  ThemeGalleryTab,
  syncThemeAcrossApp,
} from "@/components/ThemePicker";
import { forgetLastVisit, readLastVisit, sameNumbers, saveLastVisit, type LastVisit } from "@/lib/last-visit";
import { soloStats } from "@/lib/solo-stats";
import { isValidThemeId, type ThemeId } from "@/lib/themes";
import {
  NAV_GROUPS,
  TAB_LABELS,
  groupOfTab,
  pathForTab,
  slugFromPath,
  tabFromPath,
  type NavGroup,
  type NavGroupId,
  type TabId,
} from "@/lib/dashboard-nav";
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
  Calendar,
  ChevronRight,
  Eye,
  Grid3X3,
  Loader2,
  LogIn,
  Menu,
  MoreHorizontal,
  Palette,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShoppingCart,
  Trash2,
  Trophy,
  Users,
  Check,
  Globe,
  SlidersHorizontal,
} from "lucide-react";

const TAB_ICONS: Record<TabId, typeof BarChart3> = {
  board: BarChart3,
  history: Calendar,
  overlap: Grid3X3,
  checker: ShoppingCart,
  leaderboard: Trophy,
  simulator: ArrowRightLeft,
  themes: Palette,
};

const GROUP_ICONS: Record<NavGroupId, typeof BarChart3> = {
  family: BarChart3,
  games: Grid3X3,
  buy: ShoppingCart,
  ranking: Trophy,
  more: MoreHorizontal,
};

/** Everything leans up to the right, neighbours by different amounts. */
const GROUP_TILTS: Record<NavGroupId, string> = {
  family: "-rotate-4",
  games: "-rotate-1",
  buy: "-rotate-3",
  ranking: "-rotate-6",
  more: "-rotate-2",
};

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
  /** The prices for the country the visitor is in. */
  suggestedRegion?: SteamRegion | null;
  preferredTheme?: ThemeId | null;
  activeFamily?: AccountSavedFamily | null;
  waitlistedIn?: AccountSavedFamily[];
}

interface FamilyDashboardProps {
  initialFamily?: AccountSavedFamily;
  /** The page this address opens on. */
  initialTab?: TabId;
  initialHasApiKey?: boolean;
  initialHasDatabase?: boolean;
}

/** Changes with every release (see next.config). */
const BUILD = process.env.NEXT_PUBLIC_BUILD ?? "local";

/** Keeps what is on screen when the fresh answer says the same, so nothing redraws. */
const keepSame =
  <T,>(next: T) =>
  (shown: T): T =>
    JSON.stringify(shown) === JSON.stringify(next) ? shown : next;

/** Reading `localStorage` itself throws when the browser blocks it. */
function browserStore(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** For the next visit's first paint (see buildStartScreenInitScript). */
function rememberFamily(hasFamily: boolean, name?: string) {
  try {
    window.localStorage.setItem(HAS_FAMILY_STORAGE_KEY, hasFamily ? "1" : "0");
    if (name) window.localStorage.setItem(FAMILY_NAME_STORAGE_KEY, name);
    else window.localStorage.removeItem(FAMILY_NAME_STORAGE_KEY);
  } catch {
    // Storage blocked: the start screen just shows straight away next time.
  }
}

/** True once a dashboard has mounted in this page load; the first one always matches its address. */
let dashboardSeen = false;

export function FamilyDashboard({
  initialFamily,
  initialTab = "board",
  initialHasApiKey,
  initialHasDatabase,
}: FamilyDashboardProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TabId>(initialTab);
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
  /** Profile links pasted on the start screen, handed to the setup page. */
  const [startLinks, setStartLinks] = useState("");
  const [meLoaded, setMeLoaded] = useState(false);
  const [discordActivityLoading, setDiscordActivityLoading] = useState(false);
  const isPhone = useIsPhone();
  // "menu" (profile) and "manage" (the family) are side drawers on computers; the rest are phone-only sheets.
  const [phoneSheet, setPhoneSheet] = useState<"menu" | "manage" | "more" | "region" | null>(
    null
  );
  const [discordUnlinked, setDiscordUnlinked] = useState<{
    username: string;
    linkToken: string;
  } | null>(null);

  const manualLaunchRef = useRef(false);
  const isPreviewModeRef = useRef(false);
  /** The family on screen from the last visit, until the account check confirms it. */
  const lastVisitRef = useRef<AccountSavedFamily | null>(null);
  const lastVisitShownRef = useRef(false);
  /** The family whose numbers are on screen, so checking the account again doesn't reload them. */
  const onScreenRef = useRef<SavedFamilyData | null>(null);
  /** The numbers on screen are from the last visit: fine to look at, never to save. */
  const [oldNumbers, setOldNumbers] = useState(false);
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

  // Each page has its own address, so refresh, back and shared links land on the same page.
  // Any family other than the visitor's own carries its /f/<slug> in front.
  const addressSlug =
    activeSavedFamily && (initialFamily || activeSavedFamily.slug !== myActiveFamily?.slug)
      ? activeSavedFamily.slug
      : undefined;
  const leavingRef = useRef(false);

  const showTab = useCallback(
    (tab: TabId, mode: "push" | "replace" = "push") => {
      setActiveTab(tab);
      // The Discord Activity runs in a frame whose address carries its launch details.
      if (isDiscordActivityEnvironment()) return;
      const path = pathForTab(tab, addressSlug);
      if (window.location.pathname !== path) {
        window.history[mode === "push" ? "pushState" : "replaceState"](null, "", path);
      }
      document.title = `${TAB_LABELS[tab]} | SteamFT`;
    },
    [addressSlug]
  );

  /** Follows the address bar; one that names another family needs a fresh load. */
  const followAddress = useCallback((shownSlug: string | undefined) => {
    const tab = tabFromPath(window.location.pathname);
    if (!tab || isDiscordActivityEnvironment()) return;
    if (slugFromPath(window.location.pathname) !== shownSlug) {
      leavingRef.current = true;
      window.location.reload();
      return;
    }
    setActiveTab(tab);
  }, []);

  // Coming back from /lfg or /wrapped can show the page this visit started on, not the one in the address.
  const lastAddressSlugRef = useRef(addressSlug);
  useEffect(() => {
    const returning = dashboardSeen;
    dashboardSeen = true;
    if (returning) queueMicrotask(() => followAddress(lastAddressSlugRef.current));
  }, [followAddress]);

  useEffect(() => {
    const onPopState = () => {
      setPhoneSheet(null);
      followAddress(addressSlug);
      const tab = tabFromPath(window.location.pathname);
      if (tab) document.title = `${TAB_LABELS[tab]} | SteamFT`;
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [addressSlug, followAddress]);

  // Switching, saving or deleting a family changes whose address this is.
  useEffect(() => {
    if (lastAddressSlugRef.current === addressSlug) return;
    lastAddressSlugRef.current = addressSlug;
    if (leavingRef.current || isDiscordActivityEnvironment()) return;
    const { pathname } = window.location;
    if (tabFromPath(pathname) && slugFromPath(pathname) !== addressSlug) {
      window.history.replaceState(null, "", pathForTab(activeTab, addressSlug));
    }
  }, [addressSlug, activeTab]);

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
    forgetUnsavedFamily(browserStore());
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
    if (!isDiscordActivityEnvironment()) {
      window.history.replaceState(null, "", "/");
      document.title = "SteamFT";
    }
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
      const store = browserStore();
      // Someone with a family already has nothing left to save.
      if (d?.activeFamily) forgetUnsavedFamily(store);
      const unsaved =
        initialFamily ||
        d?.activeFamily ||
        isPreviewModeRef.current ||
        manualLaunchRef.current ||
        isDiscordActivityEnvironment() ||
        new URLSearchParams(window.location.search).has("start")
          ? null
          : readUnsavedFamily(store);
      rememberFamily(responseHasSavedFamily(d ?? {}) || Boolean(unsaved), d?.activeFamily?.name);
      if (!d?.activeFamily) forgetLastVisit(browserStore());
      const acctRegion = parseSteamRegion(d?.preferredRegion);
      if (acctRegion) {
        writeStoredRegion(acctRegion);
        setRegion(acctRegion);
      } else if (!initialFamily && !d?.activeFamily && !readStoredRegion()) {
        const local = parseSteamRegion(d?.suggestedRegion);
        if (local) setRegion(local);
      }
      if (isValidThemeId(d?.preferredTheme)) {
        syncThemeAcrossApp(d.preferredTheme);
      }
      if (
        !initialFamily &&
        !isPreviewModeRef.current &&
        !manualLaunchRef.current &&
        (d?.activeFamily || lastVisitRef.current)
      ) {
        const shown = lastVisitRef.current ?? onScreenRef.current;
        const fresh = d?.activeFamily && {
          ...d.activeFamily,
          region: acctRegion ?? d.activeFamily.region,
        };
        if (!fresh) {
          // Signed out, or out of the family, since the last visit.
          setActiveSavedFamily(null);
          setMembers([]);
          setWaitlist([]);
          setLockedSlots([]);
          setSnapshots([]);
          setAnalysis(null);
          setActiveLibraries([]);
          setWaitlistLibraries([]);
          setLoading(false);
        } else if (shown && sameNumbers(shown, fresh)) {
          setActiveSavedFamily(fresh);
          setLockedSlots(activeLockedSlots(fresh.lockedSlots));
          setSnapshots(fresh.snapshots ?? []);
        } else {
          loadSavedFamily(fresh);
        }
      }
      lastVisitRef.current = null;
      if (unsaved) {
        manualLaunchRef.current = true;
        isPreviewModeRef.current = true;
        setIsPreviewMode(true);
        setRegion(parseSteamRegion(unsaved.region) ?? "us");
        setMembers(unsaved.members);
        setWaitlist(unsaved.waitlist);
        setLoading(true);
        if (unsaved.saving && d?.user) setSaveModalOpen(true);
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
      // Another account may come back from Steam.
      forgetLastVisit(browserStore());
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
    const startParams = new URLSearchParams(window.location.search);
    if (startParams.get("start") === "track") {
      // Only there when the start screen's form was sent before the page's script had loaded.
      const links = startParams.get("profile");
      if (links !== null) window.history.replaceState(null, "", "/?start=track");
      queueMicrotask(() => {
        if (links !== null) setStartLinks(links);
        setStartChoice("track");
      });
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
    // Only once: coming back from another page keeps what was on screen.
    const last: LastVisit | null =
      lastVisitShownRef.current ||
      initialFamily || inDiscord || new URLSearchParams(window.location.search).has("start")
        ? null
        : readLastVisit(browserStore(), BUILD);
    if (last) {
      queueMicrotask(() => {
        if (cancelled) return;
        lastVisitShownRef.current = true;
        lastVisitRef.current = last.family;
        setOldNumbers(true);
        setActiveSavedFamily(last.family);
        setMyActiveFamily(last.family);
        setRegion(last.family.region);
        setMembers(last.family.members);
        setWaitlist(last.family.waitlist);
        setLockedSlots(activeLockedSlots(last.family.lockedSlots));
        setSnapshots(last.family.snapshots ?? []);
        setAnalysis(last.analysis);
        setActiveLibraries(last.activeLibraries);
        setWaitlistLibraries(last.waitlistLibraries);
        setLoading(true);
      });
    }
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

    // The head script already asked for returning visitors, before this code had loaded.
    const early = window.__sftMe;
    window.__sftMe = undefined;
    (early ?? fetch("/api/me/families"))
      .then((r) => {
        // A server problem doesn't mean signed out: keep what is on screen.
        if (!r.ok) throw new Error(`Account check failed (${r.status})`);
        return r.json();
      })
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
        document.documentElement.removeAttribute(START_HOLD_ATTR);
        if (cancelled) return;
        setMeLoaded(true);
        if (inDiscord) void syncDiscordActivitySession();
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
        setOldNumbers(false);
        setAnalysis(keepSame<FamilyAnalysis | null>(data.analysis));
        setActiveLibraries(keepSame(data.activeLibraries));
        setWaitlistLibraries(keepSame(data.waitlistLibraries));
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

  useEffect(() => {
    onScreenRef.current =
      activeSavedFamily && analysis ? { ...activeSavedFamily, region, members, waitlist } : null;
  }, [activeSavedFamily, analysis, region, members, waitlist]);

  // The visitor's own family is kept for the next visit.
  useEffect(() => {
    if (
      loading ||
      error ||
      oldNumbers ||
      initialFamily ||
      isDiscordActivity ||
      includeExcluded ||
      !steamUser ||
      !activeSavedFamily ||
      activeSavedFamily.slug !== myActiveFamily?.slug ||
      analysis?.region !== region
    ) {
      return;
    }
    saveLastVisit(browserStore(), BUILD, {
      family: { ...activeSavedFamily, region, members, waitlist, lockedSlots, snapshots },
      analysis,
      activeLibraries,
      waitlistLibraries,
    });
  }, [
    loading,
    error,
    oldNumbers,
    initialFamily,
    isDiscordActivity,
    includeExcluded,
    steamUser,
    activeSavedFamily,
    myActiveFamily,
    analysis,
    region,
    members,
    waitlist,
    lockedSlots,
    snapshots,
    activeLibraries,
    waitlistLibraries,
  ]);

  // A family that isn't saved yet survives a refresh and the trip to Steam to sign in.
  useEffect(() => {
    if (
      !meLoaded ||
      members.length === 0 ||
      initialFamily ||
      activeSavedFamily ||
      myActiveFamily ||
      isDiscordActivity
    ) {
      return;
    }
    keepUnsavedFamily(browserStore(), { region, members, waitlist });
    rememberFamily(true);
  }, [meLoaded, members, waitlist, region, initialFamily, activeSavedFamily, myActiveFamily, isDiscordActivity]);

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
    showTab("board", "replace");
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
      showTab("board");
      window.scrollTo({ top: 0 });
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

  const handleStartTrack = (links: string) => {
    setStartLinks(links);
    setStartChoice("track");
    window.history.replaceState(null, "", "/?start=track");
    window.scrollTo({ top: 0 });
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
      if (!activeSavedFamily) forgetUnsavedFamily(browserStore());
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
    if (!activeSavedFamily || !analysis || oldNumbers || !isOwner) return;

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
      forgetLastVisit(browserStore());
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
      forgetLastVisit(browserStore());
      forgetUnsavedFamily(browserStore());
      rememberFamily(false);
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

  const activeGroup = groupOfTab(activeTab);
  const hasSubNav = activeGroup.tabs.length > 1;
  const activeRegion = STEAM_REGIONS[region];
  const myStats = soloStats(
    analysis,
    activeLibraries,
    steamUser?.steamId64,
    includeExcluded
  );
  // The loaded numbers' own currency: the picked region changes before its prices arrive.
  const valueDecimals = analysis?.region === "jp" ? 0 : 2;
  const formatValue = (value: number) =>
    `${analysis?.currencySymbol ?? ""}${value.toLocaleString("en", {
      minimumFractionDigits: valueDecimals,
      maximumFractionDigits: valueDecimals,
    })}`;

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
  const closePhoneSheet = useCallback(() => setPhoneSheet(null), []);
  const goToTab = (id: TabId) => {
    showTab(id);
    setPhoneSheet(null);
    window.scrollTo({ top: 0 });
  };
  /** Leaves new-tab clicks to the browser; a plain click switches page in place. */
  const onTabLinkClick = (e: MouseEvent<HTMLAnchorElement>, tab: TabId) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    goToTab(tab);
  };
  const groupCurrent = (group: NavGroup) => {
    if (group.id !== activeGroup.id) return undefined;
    return group.tabs.length > 1 ? "true" : "page";
  };
  const moreTabActive = activeGroup.id === "more";

  const statusTag = isDiscordActivity
    ? { Icon: DiscordMark, text: "Discord Activity" }
    : hasActiveRoster && !activeSavedFamily
      ? { Icon: Save, text: "Not saved yet" }
      : activeSavedFamily && !isOwner
        ? {
            Icon: Eye,
            text: activeSavedFamily.userRole === "waitlist" ? "Waitlisted" : "View only",
          }
        : null;
  const toolButton =
    "inline-flex min-h-11 cursor-pointer items-center gap-2 border border-bt-border bg-bt-surface px-3.5 font-condensed text-base font-bold text-white transition-colors hover:border-bt-red disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red";

  const railRow =
    "flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 border-l-4 px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red";

  const profilePanel = (
    <ProfilePanel
      user={steamUser}
      stats={myStats}
      statsLoading={loading}
      formatValue={formatValue}
      canSignIn={hasApiKey}
      onSteamSignIn={(e) => {
        void handleDiscordSteamSignIn(e);
      }}
      signingOut={signingOut}
      onSignOut={() => {
        void handleSteamSignOut();
        closePhoneSheet();
      }}
      canUseDiscord={canUseDiscordAuth}
      discordLink={discordLink}
      unlinkingDiscord={unlinkingDiscord}
      onUnlinkDiscord={() => {
        void handleDiscordUnlink().then(closePhoneSheet);
      }}
      returnTo={pathForTab(activeTab, addressSlug)}
      wrappedHref={
        activeSavedFamily
          ? `/wrapped?mode=family&slug=${encodeURIComponent(activeSavedFamily.slug)}`
          : "/wrapped"
      }
      onLeave={closePhoneSheet}
      onOpenThemes={showDashboard ? () => goToTab("themes") : undefined}
    >
      {isPhone && showDashboard && (
        <button
          type="button"
          onClick={() => setPhoneSheet("region")}
          className="flex min-h-12 w-full cursor-pointer items-center gap-3 border-b border-bt-border text-left font-condensed text-lg font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red"
        >
          <Globe className="h-5 w-5 shrink-0 text-bt-muted" />
          <span className="flex-1">Pricing region</span>
          <span className="font-sans text-base font-normal text-bt-muted">
            {activeRegion.currency}
          </span>
        </button>
      )}
    </ProfilePanel>
  );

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

  /** Seats, families and owner tools: a side drawer on computers, part of the More sheet on phones. */
  const renderFamilyRail = (after: () => void = () => {}) => (
    <>
      <div className="space-y-5">
        <div>
          <p className="font-condensed text-xl font-bold text-white">
            {members.length} of {MAX_FAMILY_SEATS} seats taken
            {activeLockedSlots(lockedSlots).length > 0 &&
              `, ${activeLockedSlots(lockedSlots).length} locked`}
          </p>
          <div aria-hidden="true" className="mt-2 grid grid-cols-6 gap-1">
            {Array.from({ length: MAX_FAMILY_SEATS }, (_, idx) => (
              <span
                key={idx}
                className={`h-3 -skew-x-12 ${idx < members.length ? "bg-bt-red" : "bg-bt-border"}`}
              />
            ))}
          </div>
          <p className="mt-2.5 font-sans text-base text-bt-muted">
            {waitlist.length === 0
              ? "Nobody on the waitlist."
              : `${waitlist.length} on the waitlist.`}
          </p>
        </div>

        <div className="flex items-center justify-between gap-4 border-y border-bt-border py-4">
          <div className="min-w-0">
            <span
              id="include-excluded-label"
              className="block font-condensed text-lg font-bold leading-tight text-white"
            >
              Count games that can&apos;t be shared
            </span>
            {analysis && (
              <span className="mt-0.5 block font-sans text-base text-bt-muted">
                {analysis.excludedGamesCount} in this family
              </span>
            )}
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
            className={`sft-hit relative inline-flex h-7 w-14 shrink-0 cursor-pointer items-center border p-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red ${
              includeExcluded
                ? "border-bt-red bg-bt-red"
                : "border-bt-dim bg-bt-bg hover:border-bt-muted"
            }`}
          >
            <span
              className={`h-[18px] w-[18px] transition-transform ${
                includeExcluded ? "translate-x-7 bg-bt-on-accent" : "translate-x-0 bg-bt-muted"
              }`}
            />
          </button>
        </div>
      </div>

      {steamUser && (myActiveFamily || waitlistedFamilies.length > 0) && (
        <div>
          <p className="mb-2 font-condensed text-xl font-bold text-white">Your families</p>
          <div className="space-y-1">
            {[
              ...(myActiveFamily ? [{ fam: myActiveFamily, status: "Your seat" }] : []),
              ...waitlistedFamilies.map((fam) => ({ fam, status: "Waitlist" })),
            ].map(({ fam, status }) => {
              const isCurrent = !isPreviewMode && activeSavedFamily?.slug === fam.slug;
              return (
                <button
                  key={fam.slug}
                  type="button"
                  onClick={() => {
                    loadSavedFamily(fam);
                    after();
                  }}
                  aria-current={isCurrent ? "page" : undefined}
                  className={`${railRow} ${isCurrent ? "border-bt-red bg-bt-elevated" : "border-transparent hover:border-bt-dim hover:bg-bt-elevated"}`}
                >
                  <span className="min-w-0 truncate font-condensed text-lg font-bold text-white">
                    {fam.name}
                  </span>
                  <span className="shrink-0 font-sans text-base text-bt-muted">{status}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                enterPreviewSandbox();
                after();
              }}
              aria-current={!activeSavedFamily ? "page" : undefined}
              className={`${railRow} ${!activeSavedFamily ? "border-bt-red bg-bt-elevated" : "border-transparent hover:border-bt-dim hover:bg-bt-elevated"}`}
            >
              <span className="font-condensed text-lg font-bold text-white">Try another family</span>
              <span className="shrink-0 font-sans text-base text-bt-muted">Not saved</span>
            </button>
          </div>
        </div>
      )}

      {!activeSavedFamily && (
        <button
          type="button"
          onClick={() => {
            handleResetToLaunchpad();
            after();
          }}
          className={`${toolButton} w-full justify-center`}
        >
          <RotateCcw className="h-4 w-4 text-bt-red" />
          Start new family
        </button>
      )}

      {activeSavedFamily && steamUser && (
        <FamilySettings
          key={activeSavedFamily.id}
          slug={activeSavedFamily.slug}
          name={activeSavedFamily.name}
          isOwner={isOwner}
          onRenamed={(name, newSlug) => {
            const { slug } = activeSavedFamily;
            setActiveSavedFamily((prev) => (prev?.slug === slug ? { ...prev, name, slug: newSlug } : prev));
            setMyActiveFamily((prev) => (prev?.slug === slug ? { ...prev, name, slug: newSlug } : prev));
          }}
        />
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

      {activeSavedFamily && isOwner && (
        <button
          type="button"
          onClick={() => {
            // Close first, or this panel would stay open over the start screen afterwards.
            after();
            void handleDeleteFamily();
          }}
          disabled={deletingFamily}
          className={`${toolButton} w-full justify-center text-bt-muted hover:text-bt-red`}
        >
          {deletingFamily ? (
            <Loader2 className="h-4 w-4 animate-spin text-bt-red" />
          ) : (
            <Trash2 className="h-4 w-4 text-bt-red" />
          )}
          Delete family
        </button>
      )}
    </>
  );

  const leaderboardsLink = (
    <Link
      href="/leaderboards"
      className={`relative inline-flex h-11 rotate-[-3deg] items-center whitespace-nowrap px-3.5 font-condensed text-[21px] font-bold leading-none transition-[color,rotate] duration-200 [text-shadow:2px_2px_0_rgb(var(--bt-accent-rgb)_/_0.4)] hover:rotate-0 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red xl:px-5 ${showDashboard ? "text-bt-muted" : "text-white"}`}
    >
      Leaderboards
    </Link>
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
      <header className="max-lg:hidden sticky top-0 z-30 bg-bt-bg border-b border-bt-border">
        {/* 2px solid crimson razor stripe */}
        <div className="h-[2px] w-full bg-bt-red" />

        <div className="mx-auto flex h-16 w-full max-w-[1720px] items-center gap-5 px-8">
          <Link
            href="/"
            onClick={handleBrandClick}
            aria-label={brandAriaLabel}
            className="flex h-11 min-w-0 max-w-[300px] cursor-pointer items-center gap-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red"
          >
            {renderBrandMark("sft-nav-ring")}
            {/* The start screen has its own <h1>; keep one per page. */}
            <BrandHeading className="truncate font-display text-[26px] leading-none tracking-wide text-white">
              {activeSavedFamily ? activeSavedFamily.name : "STEAMFAMTRACK"}
            </BrandHeading>
          </Link>

          {!showDashboard && <nav aria-label="Site">{leaderboardsLink}</nav>}
          {showDashboard && (
            <nav aria-label="Dashboard sections" className="flex shrink-0 items-center gap-1">
              {NAV_GROUPS.map((group) => {
                const isActive = activeGroup.id === group.id;
                return (
                  <Fragment key={group.id}>
                    {group.id === "more" && leaderboardsLink}
                    <a
                      href={pathForTab(group.tabs[0], addressSlug)}
                      onClick={(e) => onTabLinkClick(e, isActive ? activeTab : group.tabs[0])}
                      aria-current={groupCurrent(group)}
                      className={`group relative inline-flex h-11 items-center whitespace-nowrap px-3.5 font-condensed text-[21px] font-bold leading-none transition-[color,rotate] duration-200 hover:rotate-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red xl:px-5 ${
                        GROUP_TILTS[group.id]
                      } ${isActive ? "text-bt-on-accent" : "text-bt-muted hover:text-white"}`}
                    >
                      {/* The slant is on its own layer so it does not clip the focus outline */}
                      {isActive && (
                        <span
                          aria-hidden="true"
                          className="absolute inset-x-0 inset-y-0.5 drop-shadow-[5px_5px_0_rgb(var(--bt-accent-rgb)_/_0.4)]"
                        >
                          <span className="absolute inset-0 bg-bt-red [clip-path:polygon(12px_0,100%_0,calc(100%_-_12px)_100%,0_100%)]" />
                        </span>
                      )}
                      <span
                        className={`relative ${
                          isActive ? "" : "[text-shadow:2px_2px_0_rgb(var(--bt-accent-rgb)_/_0.4)]"
                        }`}
                      >
                        {group.label}
                      </span>
                    </a>
                  </Fragment>
                );
              })}
            </nav>
          )}

          <div className="ml-auto flex shrink-0 items-center gap-1">
            {steamUser && !isPhone && (
              <InboxBell onChanged={() => window.location.reload()} />
            )}
            {!steamUser && hasApiKey && (
              <a
                href={`/api/auth/steam?returnTo=${encodeURIComponent(pathForTab(activeTab, addressSlug))}`}
                onClick={(e) => {
                  void handleDiscordSteamSignIn(e);
                }}
                className="sft-sign-in inline-flex h-11 items-center gap-2 px-3 font-condensed text-lg font-bold text-white transition-colors hover:text-bt-red focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red"
              >
                <LogIn className="h-4 w-4 shrink-0 text-bt-red" />
                Sign in
              </a>
            )}
            <button
              type="button"
              onClick={() => setPhoneSheet("menu")}
              aria-haspopup="dialog"
              aria-label={steamUser ? "Your profile" : "Profile and settings"}
              className="inline-flex h-11 w-11 cursor-pointer items-center justify-center text-white hover:text-bt-red focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-bt-red"
            >
              {steamUser?.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={steamUser.avatarUrl}
                  alt=""
                  width={36}
                  height={36}
                  className="h-9 w-9 border border-bt-border object-cover hover:border-bt-red"
                />
              ) : steamUser ? (
                <span className="flex h-9 w-9 items-center justify-center bg-bt-elevated font-condensed text-base font-bold">
                  {(steamUser.personaName || "ST").slice(0, 2).toUpperCase()}
                </span>
              ) : (
                <Menu className="h-6 w-6" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Phone top bar: brand, inbox and one menu button. Everything else lives in sheets. */}
      <header className="lg:hidden sticky top-0 z-30 bg-bt-bg border-b border-bt-border pt-[env(safe-area-inset-top)]">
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
                    <Save className="h-3 w-3 shrink-0 text-bt-red" />
                    <span className="truncate">Not saved yet</span>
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

          <Link
            href="/leaderboards"
            aria-label="Leaderboards"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center text-white focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-bt-red"
          >
            <Trophy className="h-6 w-6" />
          </Link>

          {!steamUser && hasApiKey && (
            <a
              href={`/api/auth/steam?returnTo=${encodeURIComponent(pathForTab(activeTab, addressSlug))}`}
              onClick={(e) => {
                void handleDiscordSteamSignIn(e);
              }}
              className="sft-sign-in inline-flex h-11 shrink-0 items-center gap-1.5 border border-bt-border bg-bt-surface px-2.5 font-condensed text-base font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red"
            >
              <LogIn className="h-4 w-4 text-bt-red shrink-0 max-[419px]:hidden" />
              Sign in
            </a>
          )}

          <button
            type="button"
            data-mobile-menu
            onClick={() => setPhoneSheet("menu")}
            aria-label={steamUser ? "Your profile" : "Profile and settings"}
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
                first paint. Returning accounts get the loading screen instead until the account
                check below decides (html[data-sft-start-hold], set by the head script). */}
            {!meLoaded && (
              <div className="sft-start-wait min-h-[60vh] items-center">
                <LoadingScreen />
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
        ) : !hasActiveRoster && startChoice === "track" && !hasSavedFamilies ? (
          <FamilySetup
            initialLinks={startLinks}
            region={region}
            onRegionChange={(nextRegion) => {
              setRegion(nextRegion);
              persistRegionPreference(nextRegion, { syncFamily: false });
            }}
            hasApiKey={hasApiKey}
            steamUser={steamUser}
            onSteamSignIn={
              isDiscordActivity
                ? (e) => {
                    void handleDiscordSteamSignIn(e);
                  }
                : undefined
            }
            loading={loading}
            error={error}
            onLaunch={handleLaunchFamily}
          />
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
          <>
          {/* The pages inside a section; the sections themselves are in the bar */}
          <div className={hasSubNav ? "mb-6 max-lg:mb-3" : "hidden"}>
            {hasSubNav && (
              <nav
                aria-label={`${activeGroup.label} pages`}
                className="flex flex-wrap items-center gap-x-1"
              >
                {activeGroup.tabs.map((tab) => {
                  const isActive = activeTab === tab;
                  return (
                    <a
                      key={tab}
                      href={pathForTab(tab, addressSlug)}
                      onClick={(e) => onTabLinkClick(e, tab)}
                      aria-current={isActive ? "page" : undefined}
                      className={`inline-flex min-h-11 cursor-pointer items-center gap-2 border-b-[3px] px-3 font-condensed text-base font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-bt-red ${
                        isActive
                          ? "border-bt-red text-white"
                          : "border-transparent text-bt-muted hover:text-white"
                      }`}
                    >
                      {TAB_LABELS[tab]}
                      {tab === "history" && snapshots.length > 0 && (
                        <span className="border border-bt-border bg-bt-bg px-1.5 py-0.5 font-sans text-[11px] text-white">
                          {snapshots.length}
                        </span>
                      )}
                    </a>
                  );
                })}
                {activeGroup.id === "more" && (
                  <Link
                    href="/lfg"
                    className="inline-flex min-h-11 items-center gap-1.5 border-b-[3px] border-transparent px-3 font-condensed text-base font-bold text-bt-muted transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-bt-red"
                  >
                    Find a family
                  </Link>
                )}
              </nav>
            )}
          </div>

          <div>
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
                      <span className="text-bt-muted"> {activeRegion.label}</span>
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
                      Members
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
                    Save this family
                  </button>
                )}
              </div>
              {/* Active View Section Header Bar */}
              {/* On wide screens the buttons sit on the same line as the section's pages. */}
              <div
                className={`flex flex-wrap items-center justify-between gap-x-8 gap-y-4 ${
                  hasSubNav ? "ml-auto w-fit xl:-mt-[4.25rem]" : ""
                }`}
              >
                {/* Sections with pages of their own already name this one right above. */}
                <h2
                  className={
                    hasSubNav
                      ? "sr-only"
                      : "min-w-0 font-condensed text-2xl font-bold leading-tight text-bt-muted max-lg:text-xl"
                  }
                >
                  {TAB_LABELS[activeTab]}
                </h2>

                <div className="flex flex-wrap items-center gap-2 max-lg:hidden">
                  {statusTag && (
                    <span className="mr-2 inline-flex items-center gap-1.5 font-sans text-base text-bt-muted">
                      <statusTag.Icon className="h-4 w-4 shrink-0" />
                      {statusTag.text}
                    </span>
                  )}
                  <RegionSelect
                    value={region}
                    onChange={handleRegionChange}
                    ariaLabel="Pricing region"
                    compact
                  />
                  {isOwner && (
                    <button type="button" onClick={() => setEditorOpen(true)} className={toolButton}>
                      <Users className="h-4 w-4 text-bt-red" />
                      Edit members
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setPhoneSheet("manage")}
                    aria-haspopup="dialog"
                    className={toolButton}
                  >
                    <SlidersHorizontal className="h-4 w-4 text-bt-red" />
                    Manage family
                  </button>
                  {!activeSavedFamily && hasDatabase && (
                    <button type="button" onClick={() => setSaveModalOpen(true)} className={toolButton}>
                      <Save className="h-4 w-4 text-bt-red" />
                      Save this family
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={triggerRefresh}
                    disabled={loading}
                    className={toolButton}
                  >
                    <RefreshCw className={`h-4 w-4 text-bt-red ${loading ? "animate-spin" : ""}`} />
                    Refresh
                  </button>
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
                      Edit members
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
                        Edit members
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
                <LoadingScreen
                  name={activeSavedFamily?.name ?? "Your family"}
                  note="Counting everyone's games"
                />
              ) : (
                analysis && (
                  <>
                    {activeTab === "board" && (
                      <>
                        {lockedSlots.length > 0 && activeLockedSlots(lockedSlots).length > 0 && (
                          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-l-4 border-amber-400 bg-bt-surface px-5 py-3">
                            <p className="font-sans text-base text-bt-muted">
                              <strong className="font-semibold text-white">
                                {activeLockedSlots(lockedSlots).length === 1
                                  ? "1 seat is locked."
                                  : `${activeLockedSlots(lockedSlots).length} seats are locked.`}
                              </strong>{" "}
                              {activeLockedSlots(lockedSlots)
                                .map(
                                  (s) =>
                                    `${s.formerName}'s seat opens ${s.unlocksAt}, ${daysUntilUnlock(s.unlocksAt)} days left.`
                                )
                                .join(" ")}
                            </p>
                            {isOwner && (
                              <button
                                type="button"
                                onClick={() => setEditorOpen(true)}
                                className="inline-flex min-h-11 cursor-pointer items-center font-condensed text-lg font-bold text-white underline decoration-bt-red decoration-2 underline-offset-4 hover:text-bt-red focus-visible:outline-2 focus-visible:outline-bt-red"
                              >
                                Edit members
                              </button>
                            )}
                          </div>
                        )}
                      <ContributionBoard
                          analysis={analysis}
                          activeLibraries={activeLibraries}
                          waitlistLibraries={waitlistLibraries}
                          includeExcluded={includeExcluded}
                          buyHref={pathForTab("checker", addressSlug)}
                          onBuyClick={(e) => onTabLinkClick(e, "checker")}
                        />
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
                          activeSavedFamily && isOwner && !oldNumbers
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
          </>
        )}
      </main>

      <SiteFooter />

      {/* Phone bottom tab bar: the same five sections; More opens a sheet */}
      {showDashboard && (
        <nav
          aria-label="Dashboard sections"
          className="lg:hidden fixed inset-x-0 bottom-0 z-40 border-t border-bt-border bg-bt-bg/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
        >
          <div className="grid h-[62px] grid-cols-5">
            {NAV_GROUPS.filter((group) => group.id !== "more").map((group) => {
              const Icon = GROUP_ICONS[group.id];
              const isActive = activeGroup.id === group.id;
              return (
                <button
                  key={group.id}
                  type="button"
                  data-mobile-tab={group.tabs[0]}
                  onClick={() => goToTab(isActive ? activeTab : group.tabs[0])}
                  aria-current={groupCurrent(group)}
                  className={`cursor-pointer max-lg:min-h-11 relative flex flex-col items-center justify-center gap-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-bt-red ${
                    isActive ? "text-white" : "text-bt-muted"
                  }`}
                >
                  {isActive && (
                    <span aria-hidden="true" className="absolute inset-x-3 top-0 h-[3px] bg-bt-red" />
                  )}
                  <Icon className={`h-5 w-5 ${isActive ? "text-bt-red" : ""}`} />
                  <span className="whitespace-nowrap font-condensed text-[13px] font-bold leading-none">
                    {group.label}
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
              aria-current={moreTabActive ? "true" : undefined}
              className={`cursor-pointer max-lg:min-h-11 relative flex flex-col items-center justify-center gap-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-bt-red ${
                moreTabActive ? "text-white" : "text-bt-muted"
              }`}
            >
              {moreTabActive && (
                <span aria-hidden="true" className="absolute inset-x-3 top-0 h-[3px] bg-bt-red" />
              )}
              <MoreHorizontal className={`h-5 w-5 ${moreTabActive ? "text-bt-red" : ""}`} />
              <span className="font-condensed text-[13px] font-bold leading-none">
                More
              </span>
            </button>
          </div>
        </nav>
      )}

      {isPhone && phoneSheet === "more" && (
        <PhoneSheet title="More" onClose={closePhoneSheet}>
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-2">
              {groupOfTab("themes").tabs.map((tab) => {
                const Icon = TAB_ICONS[tab];
                const isActive = activeTab === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    data-sheet-tab={tab}
                    onClick={() => goToTab(tab)}
                    aria-current={isActive ? "page" : undefined}
                    className={`cursor-pointer flex min-h-12 items-center gap-3 border px-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red ${
                      isActive
                        ? "border-bt-red bg-bt-elevated text-white"
                        : "border-bt-border bg-bt-bg/60 text-bt-muted"
                    }`}
                  >
                    <Icon className={`h-5 w-5 shrink-0 ${isActive ? "text-bt-red" : ""}`} />
                    <span className="flex-1 font-condensed text-base font-bold">
                      {TAB_LABELS[tab]}
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-bt-dim" />
                  </button>
                );
              })}
              <Link
                href="/leaderboards"
                onClick={closePhoneSheet}
                className="flex min-h-12 items-center gap-3 border border-bt-border bg-bt-bg/60 px-3.5 text-bt-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red"
              >
                <Trophy className="h-5 w-5 shrink-0" />
                <span className="flex-1 font-condensed text-base font-bold">Leaderboards</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-bt-dim" />
              </Link>
              <Link
                href="/lfg"
                onClick={closePhoneSheet}
                className="flex min-h-12 items-center gap-3 border border-bt-border bg-bt-bg/60 px-3.5 text-bt-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red"
              >
                <Search className="h-5 w-5 shrink-0" />
                <span className="flex-1 font-condensed text-base font-bold">Find a family</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-bt-dim" />
              </Link>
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

      {!isPhone && phoneSheet === "manage" && (
        <SideDrawer label="Manage family" onClose={closePhoneSheet}>
          <h2 className="mb-7 origin-left -rotate-2 pr-10 font-display text-4xl leading-none text-white">
            Manage family
          </h2>
          <div className="space-y-8">{renderFamilyRail(closePhoneSheet)}</div>
        </SideDrawer>
      )}

      {phoneSheet === "menu" &&
        (isPhone ? (
          <PhoneSheet title="Profile" onClose={closePhoneSheet}>
            {profilePanel}
          </PhoneSheet>
        ) : (
          <SideDrawer label="Your profile" onClose={closePhoneSheet}>
            {profilePanel}
          </SideDrawer>
        ))}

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
            : () => keepUnsavedFamily(browserStore(), { region, members, waitlist, saving: true })
        }
        onSaved={(fam: AccountSavedFamily) => {
          forgetUnsavedFamily(browserStore());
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
