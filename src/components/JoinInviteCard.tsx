"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Check, Home, Loader2, LogIn } from "lucide-react";

interface InviteInfo {
  family: { name: string };
  signedIn: boolean;
  onRoster: boolean;
  confirmed: boolean;
}

type State =
  | { kind: "loading" }
  | { kind: "invalid" }
  | { kind: "error"; message: string }
  | { kind: "ready"; info: InviteInfo }
  | { kind: "done"; familyName: string };

const INVALID_LINK = "This invite link is no longer valid. Ask the family owner for a new one.";
const NOT_ON_ROSTER = "This Steam account isn't on that family's roster.";

const primaryBtn =
  "p5-btn cursor-pointer inline-flex items-center justify-center gap-2 bg-bt-red px-6 py-3 font-condensed text-base font-bold uppercase tracking-wider text-white hover:bg-bt-red-hover transition-colors disabled:opacity-40 disabled:cursor-not-allowed";
const secondaryBtn =
  "cursor-pointer inline-flex items-center gap-2 border border-bt-border bg-bt-elevated px-4 py-2 font-condensed text-sm font-bold uppercase tracking-wider text-white hover:border-bt-red transition-colors disabled:opacity-40";

export function JoinInviteCard({ token }: { token: string }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const apiPath = `/api/invites/${encodeURIComponent(token)}`;
  const returnTo = `/join/${encodeURIComponent(token)}`;

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    try {
      const res = await fetch(apiPath, { cache: "no-store" });
      if (res.status === 404) return setState({ kind: "invalid" });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body) {
        return setState({ kind: "error", message: body?.error ?? "Could not load this invite. Try again." });
      }
      setState({ kind: "ready", info: body as InviteInfo });
    } catch {
      setState({ kind: "error", message: "Could not load this invite. Try again." });
    }
  }, [apiPath]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch on mount
    void load();
  }, [load]);

  async function confirm() {
    setBusy(true);
    setActionError(null);
    try {
      const res = await fetch(apiPath, { method: "POST", cache: "no-store" });
      const body = await res.json().catch(() => null);
      if (res.status === 404) return setState({ kind: "invalid" });
      if (!res.ok) {
        setActionError(body?.error ?? "Could not confirm right now. Try again.");
        return;
      }
      setState({ kind: "done", familyName: body?.familyName ?? "" });
    } catch {
      setActionError("Could not confirm right now. Try again.");
    } finally {
      setBusy(false);
    }
  }

  let content: React.ReactNode;
  if (state.kind === "loading") {
    content = (
      <div className="flex items-center gap-2 text-sm text-bt-muted">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading invite...
      </div>
    );
  } else if (state.kind === "invalid") {
    content = <Frame title="Link not valid" lead={INVALID_LINK}><HomeLink /></Frame>;
  } else if (state.kind === "error") {
    content = (
      <Frame title="Something went wrong" lead={state.message}>
        <button type="button" className={secondaryBtn} onClick={() => void load()}>
          Try again
        </button>
      </Frame>
    );
  } else if (state.kind === "done") {
    content = (
      <Frame title="You're confirmed" lead={`You are confirmed as a member of "${state.familyName}".`}>
        <HomeLink />
      </Frame>
    );
  } else {
    const { info } = state;
    const lead = `Someone added you to the Steam Family "${info.family.name}" on SteamFT. Confirm that this is you and that you are in this family.`;
    if (!info.signedIn) {
      content = (
        <Frame title="Confirm your spot" lead={lead}>
          <a href={`/api/auth/steam?returnTo=${encodeURIComponent(returnTo)}`} className={primaryBtn}>
            <LogIn className="h-5 w-5" /> Sign in with Steam
          </a>
        </Frame>
      );
    } else if (info.confirmed) {
      content = (
        <Frame title="You're confirmed" lead={`You are already confirmed as a member of "${info.family.name}".`}>
          <HomeLink />
        </Frame>
      );
    } else if (!info.onRoster) {
      content = <Frame title="Confirm your spot" lead={NOT_ON_ROSTER}><HomeLink /></Frame>;
    } else {
      content = (
        <Frame title="Confirm your spot" lead={lead}>
          <button type="button" className={primaryBtn} disabled={busy} onClick={() => void confirm()}>
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Check className="h-5 w-5" />}
            Yes, I&apos;m in this family
          </button>
          {actionError && <p className="text-sm text-bt-red">{actionError}</p>}
        </Frame>
      );
    }
  }

  return <div className="mx-auto max-w-xl py-16">{content}</div>;
}

function Frame({ title, lead, children }: { title: string; lead: string; children: React.ReactNode }) {
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <h1 className="font-display text-4xl sm:text-5xl leading-none tracking-wider uppercase text-white">{title}</h1>
        <p className="text-sm text-bt-muted leading-relaxed">{lead}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </div>
  );
}

function HomeLink() {
  return (
    <Link href="/" className={secondaryBtn}>
      <Home className="h-4 w-4" /> Back to home
    </Link>
  );
}
