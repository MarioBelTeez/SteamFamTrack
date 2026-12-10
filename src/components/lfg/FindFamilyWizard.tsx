"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Home,
  Loader2,
  LogIn,
  MailWarning,
  Pause,
  Play,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import { CountryPicker } from "@/components/lfg/CountryPicker";
import { PrivacyGuide } from "@/components/lfg/PrivacyGuide";
import { DiscordMark } from "@/components/DiscordMark";
import { DISCORD_SERVER_URL } from "@/lib/community-links";
import { countryName, type LfgSeeking, type LfgVisibility } from "@/lib/lfg";
import { authErrorMessage } from "@/lib/start-screen";
import type { LfgProfileRow } from "@/lib/lfg-store";

interface CheckResponse {
  signedIn: boolean;
  visibility: LfgVisibility | null;
  countryHint: string | null;
  discord: { linked: boolean; username: string | null; belteezMember: boolean | null };
  inFamily: boolean;
  familyRole: "owner" | "member" | null;
  profile: LfgProfileRow | null;
  unconfirmedFamilies?: Array<{ familyId: string; familyName: string }>;
}

type Step = "country" | "profile" | "seeking" | "discord";
const STEPS: Step[] = ["country", "profile", "seeking", "discord"];
const STORAGE_KEY = "sft_lfg_wizard";
const RETURN_TO = "/lfg";
const POLL_MS = 3_000;
const POLL_LIMIT_MS = 120_000;

const SEEKING_OPTIONS: Array<{ value: LfgSeeking; title: string; detail: string }> = [
  { value: "join_family", title: "Join an existing family", detail: "Get matched with families that have an open seat." },
  { value: "start_family", title: "Team up to start one", detail: "Get matched with other solo players to create a family together." },
  { value: "either", title: "Either works", detail: "Show me both." },
];

interface SavedWizard {
  step: Step;
  country: string | null;
  seeking: LfgSeeking | null;
}

async function fetchCheck(): Promise<CheckResponse> {
  const res = await fetch("/api/lfg/check", { cache: "no-store" });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error ?? "Couldn't load your LFG status.");
  return data as CheckResponse;
}

function loadSaved(): SavedWizard | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as SavedWizard) : null;
  } catch {
    return null;
  }
}

const primaryBtn =
  "p5-btn cursor-pointer inline-flex items-center justify-center gap-2 bg-bt-red px-6 py-3 font-condensed text-base font-bold uppercase tracking-wider text-white hover:bg-bt-red-hover transition-colors disabled:opacity-40 disabled:cursor-not-allowed";
const secondaryBtn =
  "cursor-pointer inline-flex items-center gap-2 border border-bt-border bg-bt-elevated px-4 py-2 font-condensed text-sm font-bold uppercase tracking-wider text-white hover:border-bt-red transition-colors disabled:opacity-40";

export function FindFamilyWizard() {
  const [check, setCheck] = useState<CheckResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<Step>("country");
  const [country, setCountry] = useState<string | null>(null);
  const [seeking, setSeeking] = useState<LfgSeeking | null>(null);
  const [profile, setProfile] = useState<LfgProfileRow | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [pollTimedOut, setPollTimedOut] = useState(false);
  const restored = useRef(false);

  const applyCheck = useCallback((data: CheckResponse) => {
    setError(null);
    setCheck(data);
    setProfile(data.profile);
  }, []);

  const loadCheck = useCallback(async (): Promise<CheckResponse | null> => {
    try {
      const data = await fetchCheck();
      applyCheck(data);
      return data;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load your LFG status.");
      return null;
    } finally {
      setChecking(false);
      setLoading(false);
    }
  }, [applyCheck]);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams(window.location.search);
    const authMessage = authErrorMessage(params.get("authError"));
    if (params.has("authError") || params.has("discordLinked")) {
      window.history.replaceState(null, "", RETURN_TO);
    }
    fetchCheck()
      .then((data) => {
        if (cancelled) return;
        applyCheck(data);
        if (authMessage) setError(authMessage);
        if (restored.current) return;
        restored.current = true;
        const saved = loadSaved();
        setCountry(saved?.country ?? data.countryHint);
        setSeeking(saved?.seeking ?? null);
        if (saved?.step) setStep(saved.step);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Couldn't load your LFG status.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [applyCheck]);

  const recheck = useCallback(() => {
    setChecking(true);
    setError(null);
    void loadCheck();
  }, [loadCheck]);

  const [declining, setDeclining] = useState<string | null>(null);
  const declineFamily = async (familyId: string) => {
    setDeclining(familyId);
    setError(null);
    try {
      const res = await fetch("/api/me/memberships/decline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ familyId }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(data?.error ?? "Couldn't remove you from that family. Try again.");
        return;
      }
      await loadCheck();
    } finally {
      setDeclining(null);
    }
  };

  useEffect(() => {
    if (!restored.current) return;
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ step, country, seeking }));
    } catch {
      // sessionStorage can be unavailable (private mode); the wizard still works without it.
    }
  }, [step, country, seeking]);

  // Wait for the bot's welcome DM after joining the pool.
  const waitingForDm = Boolean(profile && !profile.welcomeDmAt && profile.status === "active");
  useEffect(() => {
    if (!waitingForDm) return;
    const started = Date.now();
    const timer = setInterval(async () => {
      if (Date.now() - started > POLL_LIMIT_MS) {
        clearInterval(timer);
        setPollTimedOut(true);
        return;
      }
      try {
        const res = await fetch("/api/lfg/profile", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { profile: LfgProfileRow | null };
        if (data.profile && (data.profile.welcomeDmAt || data.profile.status !== "active")) {
          setProfile(data.profile);
        }
      } catch {
        // Keep polling; a transient error shouldn't end the wait.
      }
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [waitingForDm]);

  const goBack = () => {
    const i = STEPS.indexOf(step);
    if (i > 0) setStep(STEPS[i - 1]);
  };

  const joinPool = async () => {
    if (!country || !seeking) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/lfg/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ country, seeking }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data?.code === "not_public") {
          await loadCheck();
          setStep("profile");
        } else if (data?.code === "not_in_guild" || data?.code === "discord_not_linked") {
          await loadCheck();
        }
        setError(data?.error ?? "Couldn't join the pool. Try again.");
        return;
      }
      setPollTimedOut(false);
      setProfile(data.profile as LfgProfileRow);
      try {
        sessionStorage.removeItem(STORAGE_KEY);
      } catch {
        // ignore
      }
    } catch {
      setError("Couldn't join the pool. Try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const updateProfile = async (action: "pause" | "resume" | "retry_dm") => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/lfg/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error ?? "Couldn't update your profile.");
        return;
      }
      setPollTimedOut(false);
      setProfile(data.profile as LfgProfileRow);
    } finally {
      setSubmitting(false);
    }
  };

  const leavePool = async () => {
    if (!window.confirm("Leave the LFG pool? Your LFG profile and open matches will be deleted.")) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/lfg/profile", { method: "DELETE" });
      if (res.ok) {
        setProfile(null);
        setStep("country");
      } else {
        setError("Couldn't leave the pool. Try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  let body: React.ReactNode;
  let stepIndex = -1;

  if (loading) {
    body = (
      <div className="flex items-center gap-2 text-sm text-bt-muted">
        <Loader2 className="h-4 w-4 animate-spin" /> Checking your account...
      </div>
    );
  } else if (!check) {
    body = (
      <button type="button" className={secondaryBtn} onClick={recheck}>
        Try again
      </button>
    );
  } else if (!check.signedIn) {
    body = (
      <StepFrame title="Sign in with Steam" lead="We use your Steam account to see which games you own and which ones you want.">
        <a href={`/api/auth/steam?returnTo=${encodeURIComponent(RETURN_TO)}`} className={primaryBtn}>
          <LogIn className="h-5 w-5" /> Sign in with Steam
        </a>
      </StepFrame>
    );
  } else if (profile) {
    body = (
      <DoneStep
        profile={profile}
        pollTimedOut={pollTimedOut}
        busy={submitting}
        onPause={() => void updateProfile("pause")}
        onResume={() => void updateProfile("resume")}
        onRetryDm={() => void updateProfile("retry_dm")}
        onLeave={() => void leavePool()}
      />
    );
  } else if (check.inFamily) {
    body = (
      check.familyRole === "owner" ? (
        <StepFrame
          title="You already own a Steam Family"
          lead="LFG is for players looking for a family. Got free seats? Open your dashboard and use List your open seats so players in your country can find you."
        >
          <Link href="/" className={primaryBtn}>
            List your open seats <ArrowRight className="h-5 w-5" />
          </Link>
        </StepFrame>
      ) : (
        <StepFrame
          title="You're already in a Steam Family"
          lead="LFG is for players looking for a family. Your family's owner can list any free seats from their dashboard."
        >
          <Link href="/" className={secondaryBtn}>
            Back to SteamFT
          </Link>
        </StepFrame>
      )
    );
  } else {
    stepIndex = STEPS.indexOf(step);
    if (step === "country") {
      body = (
        <StepFrame
          title="Which country is your Steam store set to?"
          lead="Steam only lets you share games with people in the same country, so we only match you with them."
        >
          <CountryPicker value={country} onChange={setCountry} />
          <button type="button" className={primaryBtn} disabled={!country} onClick={() => setStep("profile")}>
            Confirm {country ? countryName(country) : ""} <ArrowRight className="h-5 w-5" />
          </button>
        </StepFrame>
      );
    } else if (step === "profile") {
      const visibility = check.visibility;
      body = (
        <StepFrame title="Profile check" lead="Your Steam profile must be fully public to be matched.">
          {visibility && (
            <PrivacyGuide visibility={visibility} checking={checking} onRecheck={recheck} />
          )}
          <button
            type="button"
            className={primaryBtn}
            disabled={!visibility?.allPublic}
            onClick={() => setStep("seeking")}
          >
            Next <ArrowRight className="h-5 w-5" />
          </button>
        </StepFrame>
      );
    } else if (step === "seeking") {
      body = (
        <StepFrame title="What are you after?" lead="You can change this later.">
          <div className="grid gap-2">
            {SEEKING_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setSeeking(opt.value)}
                className={`cursor-pointer text-left border px-4 py-3 transition-colors ${
                  seeking === opt.value ? "border-bt-red bg-bt-red/10" : "border-bt-border bg-bt-elevated hover:border-bt-red"
                }`}
              >
                <div className="font-condensed text-base font-bold uppercase tracking-wider text-white">{opt.title}</div>
                <div className="text-sm text-bt-muted">{opt.detail}</div>
              </button>
            ))}
          </div>
          <button type="button" className={primaryBtn} disabled={!seeking} onClick={() => setStep("discord")}>
            Next <ArrowRight className="h-5 w-5" />
          </button>
        </StepFrame>
      );
    } else {
      body = (
        <DiscordStep
          check={check}
          busy={submitting}
          onJoin={() => void joinPool()}
        />
      );
    }
  }

  return (
    <div className="mx-auto w-full max-w-xl space-y-6 py-8">
      {stepIndex >= 0 && (
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={goBack}
            disabled={stepIndex === 0}
            className="cursor-pointer inline-flex items-center gap-1 text-sm text-bt-muted hover:text-white disabled:invisible"
          >
            <ArrowLeft className="h-4 w-4" /> Back
          </button>
          <div className="flex gap-1.5" aria-label={`Step ${stepIndex + 1} of ${STEPS.length}`}>
            {STEPS.map((s, i) => (
              <span key={s} className={`h-1.5 w-8 ${i <= stepIndex ? "bg-bt-red" : "bg-bt-border"}`} />
            ))}
          </div>
        </div>
      )}
      {error && (
        <div role="alert" className="border border-bt-red/60 bg-bt-red/10 px-4 py-3 text-sm text-white">
          {error}
        </div>
      )}
      {check?.signedIn &&
        (check.unconfirmedFamilies ?? []).map((f) => (
          <div key={f.familyId} className="flex flex-wrap items-center justify-between gap-3 border border-amber-400/50 bg-amber-400/10 px-4 py-3 text-sm text-white">
            <span>Someone added you to &quot;{f.familyName}&quot;. Not your family?</span>
            <button
              type="button"
              className={secondaryBtn}
              disabled={declining !== null}
              onClick={() => void declineFamily(f.familyId)}
            >
              {declining === f.familyId && <Loader2 className="h-4 w-4 animate-spin" />}
              Remove me from it
            </button>
          </div>
        ))}
      {body}
    </div>
  );
}

function StepFrame({ title, lead, children }: { title: string; lead: string; children: React.ReactNode }) {
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <h1 className="font-display text-4xl sm:text-5xl leading-none tracking-wider uppercase text-white">{title}</h1>
        <p className="text-sm text-bt-muted leading-relaxed">{lead}</p>
      </div>
      {children}
    </div>
  );
}

function DiscordStep({ check, busy, onJoin }: { check: CheckResponse; busy: boolean; onJoin: () => void }) {
  const discordHref = `/api/auth/discord?returnTo=${encodeURIComponent(RETURN_TO)}`;
  const { linked, username, belteezMember } = check.discord;
  return (
    <StepFrame
      title="Connect Discord"
      lead="Matches arrive as DMs from the SteamFT bot. Nobody sees your username until you both accept."
    >
      <ul className="space-y-2">
        <li className="flex items-center justify-between gap-3 border border-bt-border bg-bt-elevated px-4 py-3">
          <span className="flex items-center gap-2 text-sm text-white">
            {linked ? <Check className="h-4 w-4 text-emerald-400" /> : <DiscordMark className="h-4 w-4" />}
            {linked ? `Discord linked${username ? ` (@${username})` : ""}` : "Link your Discord account"}
          </span>
          {!linked && (
            <a href={discordHref} className={secondaryBtn}>
              Link Discord
            </a>
          )}
        </li>
        {linked && (
          <li className="flex flex-wrap items-center justify-between gap-3 border border-bt-border bg-bt-elevated px-4 py-3">
            <span className="flex items-center gap-2 text-sm text-white">
              {belteezMember === true ? <Check className="h-4 w-4 text-emerald-400" /> : <Users className="h-4 w-4 text-bt-red" />}
              {belteezMember === true ? "You're in the BelTeez Studio server" : "Join the BelTeez Studio Discord server"}
            </span>
            {belteezMember !== true && (
              <span className="flex gap-2">
                <a href={DISCORD_SERVER_URL} target="_blank" rel="noopener noreferrer" className={secondaryBtn}>
                  Join server
                </a>
                <a href={discordHref} className={secondaryBtn}>
                  Re-check
                </a>
              </span>
            )}
          </li>
        )}
      </ul>
      {linked && belteezMember !== true && (
        <p className="text-xs text-bt-dim">
          The bot can only DM people who share a server with it. After joining, click Re-check.
        </p>
      )}
      <button type="button" className={primaryBtn} disabled={!linked || belteezMember !== true || busy} onClick={onJoin}>
        {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : null} Join the pool
      </button>
    </StepFrame>
  );
}

function DoneStep({
  profile,
  pollTimedOut,
  busy,
  onPause,
  onResume,
  onRetryDm,
  onLeave,
}: {
  profile: LfgProfileRow;
  pollTimedOut: boolean;
  busy: boolean;
  onPause: () => void;
  onResume: () => void;
  onRetryDm: () => void;
  onLeave: () => void;
}) {
  const blocked = profile.status === "dm_blocked";
  const paused = profile.status === "paused";
  const welcomed = Boolean(profile.welcomeDmAt);

  return (
    <StepFrame
      title={paused ? "You're paused" : "You're in the pool"}
      lead={
        paused
          ? "You won't get new match cards until you resume."
          : "Matching opens soon. When someone in your country is a good fit, the SteamFT bot DMs you a match card."
      }
    >
      {blocked ? (
        <div className="border border-bt-red/60 bg-bt-red/10 p-4 space-y-3 text-sm text-white">
          <div className="flex items-center gap-2 font-semibold">
            <MailWarning className="h-4 w-4 text-bt-red" /> The bot couldn&apos;t DM you
          </div>
          <p className="text-bt-muted">
            In Discord, right-click the BelTeez Studio server, open Privacy Settings, and turn on Direct Messages. Then retry.
          </p>
          <button type="button" className={secondaryBtn} disabled={busy} onClick={onRetryDm}>
            Retry DM
          </button>
        </div>
      ) : !paused ? (
        <div className="flex items-center gap-2 border border-bt-border bg-bt-elevated px-4 py-3 text-sm text-white">
          {welcomed ? (
            <>
              <Check className="h-4 w-4 text-emerald-400" /> Welcome DM delivered. You&apos;re all set.
            </>
          ) : pollTimedOut ? (
            <>
              <MailWarning className="h-4 w-4 text-bt-red" /> No DM yet. It can take a minute; check Discord later.
            </>
          ) : (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Check your Discord DMs...
            </>
          )}
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {paused ? (
          <button type="button" className={secondaryBtn} disabled={busy} onClick={onResume}>
            <Play className="h-4 w-4" /> Resume
          </button>
        ) : (
          <button type="button" className={secondaryBtn} disabled={busy} onClick={onPause}>
            <Pause className="h-4 w-4" /> Pause
          </button>
        )}
        <button type="button" className={secondaryBtn} disabled={busy} onClick={onLeave}>
          <Trash2 className="h-4 w-4" /> Leave the pool
        </button>
      </div>

      <div className="border-t border-bt-border pt-5 space-y-3">
        <div className="font-condensed text-xs font-bold uppercase tracking-[0.2em] text-bt-muted">
          While you wait
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <a
            href={DISCORD_SERVER_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex items-center gap-3 border border-bt-border bg-bt-elevated p-3 hover:border-bt-red transition-colors"
          >
            <DiscordMark className="h-5 w-5 shrink-0 text-[#5865F2]" />
            <span className="min-w-0">
              <span className="block font-condensed text-sm font-bold uppercase tracking-wider text-white">
                Hang out in BelTeez Studio
              </span>
              <span className="block text-xs text-bt-muted">Match news and the #lfg channel land here.</span>
            </span>
          </a>
          <Link
            href="/wrapped"
            className="group flex items-center gap-3 border border-bt-border bg-bt-elevated p-3 hover:border-bt-red transition-colors"
          >
            <Sparkles className="h-5 w-5 shrink-0 text-bt-red" />
            <span className="min-w-0">
              <span className="block font-condensed text-sm font-bold uppercase tracking-wider text-white">
                Peek at Family Wrapped
              </span>
              <span className="block text-xs text-bt-muted">What a Steam Family&apos;s year looks like, in one card.</span>
            </span>
          </Link>
        </div>
        <Link href="/" className={primaryBtn}>
          <Home className="h-4 w-4" /> Back to home
        </Link>
      </div>
    </StepFrame>
  );
}
