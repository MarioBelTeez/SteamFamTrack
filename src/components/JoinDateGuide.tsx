"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, HelpCircle } from "lucide-react";

// Wording follows Steam's own labels. If Steam renames a menu, update the steps here.
const STEPS = [
  "Open Steam (the app or store.steampowered.com) and sign in.",
  "Click your account name, top right, then Account details.",
  "Open Family Management, then History.",
  // Steam's one-year lock counts from the first join; leaving and rejoining does not reset it.
  "Find the line \"(name) joined the family.\" for each member and copy that date into the Join Date column. If someone joined more than once, use the first one.",
];

/** Collapsed-by-default help panel: where to find Steam Family join dates. */
export function JoinDateGuide() {
  const [open, setOpen] = useState(false);
  return (
    <div className="border border-bt-border bg-bt-bg/60">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="cursor-pointer max-lg:min-h-11 flex w-full items-center justify-between gap-2 px-3 py-2 text-left"
      >
        <span className="flex items-center gap-2 font-condensed text-xs font-bold uppercase tracking-[0.18em] text-white">
          <HelpCircle className="h-3.5 w-3.5 text-bt-red" />
          Where do I find join dates?
        </span>
        {open ? (
          <ChevronUp className="h-3.5 w-3.5 text-bt-muted" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5 text-bt-muted" />
        )}
      </button>
      {open && (
        <ol className="space-y-1 px-3 pb-3 text-xs text-bt-muted">
          {STEPS.map((step, i) => (
            <li key={i}>
              {i + 1}. {step}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
