"use client";

import { Check, ExternalLink, Loader2, RefreshCw, X } from "lucide-react";
import type { LfgVisibility } from "@/lib/lfg";

type RowKey = "profile" | "gameDetails" | "wishlist";

const ROWS: Array<{ key: RowKey; label: string }> = [
  { key: "profile", label: "Profile" },
  { key: "gameDetails", label: "Game details" },
  { key: "wishlist", label: "Wishlist" },
];

function failText(key: RowKey, memberName: string | undefined): string {
  const whose = memberName ? `${memberName}'s` : "Your";
  if (key === "profile") return `${whose} profile is private.`;
  if (key === "gameDetails") return `${whose} game list is private.`;
  return `${whose} wishlist is private or empty. Steam shows a wishlist only when Game details is Public, and it needs at least one game.`;
}

export function PrivacyGuide({
  visibility,
  onRecheck,
  checking,
  memberName,
}: {
  visibility: LfgVisibility;
  onRecheck: () => void;
  checking: boolean;
  /** Set when the check is about another family member, not the signed-in person. */
  memberName?: string;
}) {
  return (
    <div className="space-y-4">
      {memberName && (
        <div className="font-condensed text-xs font-bold uppercase tracking-[0.18em] text-white">
          {memberName}&apos;s Steam settings
        </div>
      )}
      <ul className="space-y-2">
        {ROWS.map((row) => {
          const ok = visibility[row.key];
          return (
            <li
              key={row.key}
              className={`flex items-start gap-3 border px-3 py-2.5 ${
                ok ? "border-emerald-500/40 bg-emerald-950/30" : "border-bt-red/50 bg-bt-red/10"
              }`}
            >
              {ok ? (
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              ) : (
                <X className="mt-0.5 h-4 w-4 shrink-0 text-bt-red" />
              )}
              <div>
                <div className="font-condensed text-sm font-bold uppercase tracking-wider text-white">
                  {row.label}: {ok ? "Public" : "Not public"}
                </div>
                {!ok && <p className="text-xs text-bt-muted">{failText(row.key, memberName)}</p>}
              </div>
            </li>
          );
        })}
      </ul>

      {!visibility.allPublic && (
        <div className="border border-bt-border bg-bt-elevated p-4 space-y-2 text-sm text-bt-muted">
          <div className="font-condensed text-xs font-bold uppercase tracking-[0.18em] text-white">
            {memberName ? `Send ${memberName} these steps` : "How to fix it on Steam"}
          </div>
          <ol className="list-decimal space-y-1 pl-5">
            <li>Open your Steam profile and click Edit Profile.</li>
            <li>Go to Privacy Settings.</li>
            <li>Set My profile to Public.</li>
            <li>Set Game details to Public, and untick &quot;Always keep my total playtime private&quot; if you like.</li>
            <li>Make sure your wishlist has at least one game on it.</li>
          </ol>
          <a
            href="https://steamcommunity.com/my/edit/settings"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-bt-red hover:underline"
          >
            Open Steam privacy settings <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      )}

      <button
        type="button"
        onClick={onRecheck}
        disabled={checking}
        className="cursor-pointer max-lg:min-h-11 inline-flex items-center gap-2 border border-bt-border bg-bt-elevated px-4 py-2 font-condensed text-sm font-bold uppercase tracking-wider text-white hover:border-bt-red transition-colors disabled:opacity-50"
      >
        {checking ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
        Re-check
      </button>
    </div>
  );
}
