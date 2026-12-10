"use client";

import { useEffect, useState } from "react";
import { Check, ShieldCheck } from "lucide-react";
import { InviteLinkControls } from "@/components/lfg/InviteLinkControls";

interface InviteState {
  token: string;
  members: Array<{ steamId64: string | null; name: string; confirmed: boolean }>;
}

/** Owner-only roster hint: who has confirmed through the invite link. Tracking is unaffected. */
export function MemberConfirmationsCard({ slug, rosterKey }: { slug: string; rosterKey: string }) {
  const [state, setState] = useState<InviteState | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/families/${encodeURIComponent(slug)}/invite`, { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (cancelled) return;
        if (!res.ok || typeof data?.token !== "string") return setFailed(true);
        setFailed(false);
        setState(data as InviteState);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [slug, rosterKey]);

  if (failed || !state) return null;
  const pendingCount = state.members.filter((m) => !m.confirmed).length;

  return (
    <div className="p5-frame bg-bt-border">
      <div className="bg-bt-surface p-4 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-bt-red" />
          <span className="font-condensed text-sm font-bold uppercase tracking-[0.18em] text-white">
            Member confirmations
          </span>
        </div>
        <ul className="space-y-1.5 text-xs">
          {state.members.map((m, i) => (
            <li key={`${m.steamId64 ?? "none"}-${i}`}>
              <div className="flex items-center gap-2 text-white">
                {m.confirmed && <Check className="h-3.5 w-3.5 text-emerald-400" />}
                <span>{m.name}</span>
              </div>
              {!m.confirmed && (
                <div className="text-bt-dim">Not confirmed yet. Needed only for LFG.</div>
              )}
            </li>
          ))}
        </ul>
        {pendingCount > 0 && (
          <>
            <p className="text-xs text-bt-muted">
              Send the invite link to each pending member. They sign in with Steam and confirm.
            </p>
            <InviteLinkControls
              slug={slug}
              token={state.token}
              onRotated={(token) => setState((prev) => (prev ? { ...prev, token } : prev))}
            />
          </>
        )}
      </div>
    </div>
  );
}
