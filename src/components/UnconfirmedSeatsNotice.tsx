"use client";

import { useEffect, useState } from "react";
import { Check, Loader2 } from "lucide-react";

export interface UnconfirmedFamily {
  familyId: string;
  familyName: string;
}

const btn =
  "cursor-pointer inline-flex items-center gap-2 border border-bt-border bg-bt-elevated px-4 py-2 font-condensed text-sm font-bold uppercase tracking-wider text-white hover:border-bt-red transition-colors disabled:opacity-40";
const primaryBtn =
  "cursor-pointer inline-flex items-center gap-2 bg-bt-red px-4 py-2 font-condensed text-sm font-bold uppercase tracking-wider text-white hover:bg-bt-red-hover transition-colors disabled:opacity-40";

const DISMISS_PREFIX = "sft_confirm_dismissed:";

function isDismissed(familyId: string): boolean {
  try {
    return window.localStorage.getItem(DISMISS_PREFIX + familyId) === "1";
  } catch {
    return false;
  }
}

/**
 * "Is this your family?" for every roster that holds the viewer without their
 * confirmation. The signed-in account can confirm its own seat or remove itself.
 * Pass `families` to render a known list, or omit it to load the signed-in user's own.
 * `dismissible` adds "Not now", remembered per family in this browser.
 */
export function UnconfirmedSeatsNotice({
  families,
  onChanged,
  className = "",
  dismissible = false,
}: {
  families?: UnconfirmedFamily[];
  onChanged: () => void;
  className?: string;
  dismissible?: boolean;
}) {
  const [loaded, setLoaded] = useState<UnconfirmedFamily[]>([]);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (families) return;
    let cancelled = false;
    fetch("/api/me/memberships", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !Array.isArray(data?.unconfirmedFamilies)) return;
        const list = data.unconfirmedFamilies as UnconfirmedFamily[];
        setLoaded(dismissible ? list.filter((f) => !isDismissed(f.familyId)) : list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [families, dismissible]);

  const list = (families ?? loaded).filter((f) => !hidden.has(f.familyId));
  if (list.length === 0) return null;

  const act = async (familyId: string, action: "confirm" | "decline") => {
    setBusy(`${action}:${familyId}`);
    setError(null);
    const failMsg =
      action === "confirm"
        ? "Couldn't confirm right now. Try again."
        : "Couldn't remove you from that family. Try again.";
    try {
      const res = await fetch(`/api/me/memberships/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ familyId }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(data?.error ?? failMsg);
        return;
      }
      setHidden((prev) => new Set(prev).add(familyId));
      onChanged();
    } catch {
      setError(failMsg);
    } finally {
      setBusy(null);
    }
  };

  const dismiss = (familyId: string) => {
    try {
      window.localStorage.setItem(DISMISS_PREFIX + familyId, "1");
    } catch {
      // Storage blocked: hiding for this visit is still fine.
    }
    setHidden((prev) => new Set(prev).add(familyId));
  };

  return (
    <div className={`space-y-2 ${className}`}>
      {list.map((f) => (
        <div
          key={f.familyId}
          className="space-y-3 border border-amber-400/50 bg-amber-400/10 px-4 py-3 text-sm text-white"
        >
          <p>
            Your Steam account is on the roster of &quot;{f.familyName}&quot;. Is this your family?
          </p>
          <p className="text-bt-muted">
            Confirming lets the family list open seats in LFG. If you are not in it, remove yourself.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={primaryBtn}
              disabled={busy !== null}
              onClick={() => void act(f.familyId, "confirm")}
            >
              {busy === `confirm:${f.familyId}` ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Check className="h-4 w-4" />
              )}
              Yes, this is my family
            </button>
            <button
              type="button"
              className={btn}
              disabled={busy !== null}
              onClick={() => void act(f.familyId, "decline")}
            >
              {busy === `decline:${f.familyId}` && <Loader2 className="h-4 w-4 animate-spin" />}
              Remove me from it
            </button>
            {dismissible && (
              <button
                type="button"
                className="cursor-pointer max-lg:min-h-11 px-2 py-2 text-xs text-bt-muted underline-offset-2 hover:text-white hover:underline"
                onClick={() => dismiss(f.familyId)}
              >
                Not now
              </button>
            )}
          </div>
        </div>
      ))}
      {error && <p className="text-sm text-bt-red">{error}</p>}
    </div>
  );
}
