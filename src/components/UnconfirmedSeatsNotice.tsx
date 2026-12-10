"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

export interface UnconfirmedFamily {
  familyId: string;
  familyName: string;
}

const btn =
  "cursor-pointer inline-flex items-center gap-2 border border-bt-border bg-bt-elevated px-4 py-2 font-condensed text-sm font-bold uppercase tracking-wider text-white hover:border-bt-red transition-colors disabled:opacity-40";

/**
 * "Is this your family?" for every roster that holds the viewer without their
 * confirmation. Confirming needs the owner's invite link; removing is one click.
 * Pass `families` to render a known list, or omit it to load the signed-in user's own.
 */
export function UnconfirmedSeatsNotice({
  families,
  onChanged,
  className = "",
}: {
  families?: UnconfirmedFamily[];
  onChanged: () => void;
  className?: string;
}) {
  const [loaded, setLoaded] = useState<UnconfirmedFamily[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (families) return;
    let cancelled = false;
    fetch("/api/me/memberships", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && Array.isArray(data?.unconfirmedFamilies)) setLoaded(data.unconfirmedFamilies);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [families]);

  const list = families ?? loaded;
  if (list.length === 0) return null;

  const decline = async (familyId: string) => {
    setBusy(familyId);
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
      if (!families) setLoaded((prev) => prev.filter((f) => f.familyId !== familyId));
      onChanged();
    } catch {
      setError("Couldn't remove you from that family. Try again.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className={`space-y-2 ${className}`}>
      {list.map((f) => (
        <div
          key={f.familyId}
          className="space-y-3 border border-amber-400/50 bg-amber-400/10 px-4 py-3 text-sm text-white"
        >
          <p>
            Your Steam account is on the roster of &quot;{f.familyName}&quot; but you haven&apos;t confirmed it.
          </p>
          <p className="text-bt-muted">
            Your family? Ask the owner for the invite link and confirm. Not your family? Remove yourself.
          </p>
          <button type="button" className={btn} disabled={busy !== null} onClick={() => void decline(f.familyId)}>
            {busy === f.familyId && <Loader2 className="h-4 w-4 animate-spin" />}
            Remove me from it
          </button>
        </div>
      ))}
      {error && <p className="text-sm text-bt-red">{error}</p>}
    </div>
  );
}
