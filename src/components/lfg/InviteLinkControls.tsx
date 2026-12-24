"use client";

import { confirmAction } from "@/components/ConfirmDialog";
import { useState } from "react";
import { Check, Copy, Loader2, RefreshCw } from "lucide-react";

const btn =
  "cursor-pointer inline-flex items-center gap-1.5 border border-bt-border bg-bt-elevated px-3 py-1.5 font-condensed text-xs font-bold uppercase tracking-wider text-white hover:border-bt-red transition-colors disabled:opacity-40";

/** Copy and rotate buttons for a family's secret invite link (owner only). */
export function InviteLinkControls({
  slug,
  token,
  onRotated,
}: {
  slug: string;
  token: string;
  onRotated: (token: string) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const copy = async () => {
    setError(null);
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/join/${token}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Couldn't copy. Try again.");
    }
  };

  const rotate = async () => {
    const ok = await confirmAction({
      title: "Make a new invite link?",
      body: "The old one stops working.",
      confirmLabel: "New link",
    });
    if (!ok) return;
    setRotating(true);
    setError(null);
    try {
      const res = await fetch(`/api/families/${encodeURIComponent(slug)}/invite`, {
        method: "POST",
        cache: "no-store",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || typeof data?.token !== "string") {
        setError(data?.error ?? "Couldn't make a new link. Try again.");
        return;
      }
      onRotated(data.token);
    } finally {
      setRotating(false);
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btn} onClick={() => void copy()}>
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? "Copied" : "Copy invite link"}
        </button>
        <button type="button" className={btn} disabled={rotating} onClick={() => void rotate()}>
          {rotating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          New link
        </button>
      </div>
      {error && <p className="text-xs text-bt-red">{error}</p>}
    </div>
  );
}
