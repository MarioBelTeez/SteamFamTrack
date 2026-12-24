"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle } from "lucide-react";

export interface ConfirmOptions {
  title: string;
  body?: string;
  /** Names the action ("Clear cart"), so the buttons make sense on their own. */
  confirmLabel: string;
  cancelLabel?: string;
}

interface Pending extends ConfirmOptions {
  resolve: (ok: boolean) => void;
}

let openDialog: ((pending: Pending) => void) | null = null;

/**
 * Asks before something that is hard to undo. In-app rather than window.confirm, which a
 * sandboxed iframe (the Discord Activity) can block without showing anything.
 */
export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    if (openDialog) openDialog({ ...options, resolve });
    else resolve(window.confirm([options.title, options.body].filter(Boolean).join("\n\n")));
  });
}

/** Mounted once in the root layout; draws whatever confirmAction asks. */
export function ConfirmHost() {
  const [pending, setPending] = useState<Pending | null>(null);
  const pendingRef = useRef<Pending | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  function answer(ok: boolean) {
    pendingRef.current?.resolve(ok);
    pendingRef.current = null;
    setPending(null);
  }

  useEffect(() => {
    openDialog = (next) => {
      // A second question replaces the first, which counts as "no".
      pendingRef.current?.resolve(false);
      pendingRef.current = next;
      setPending(next);
    };
    return () => {
      openDialog = null;
      pendingRef.current?.resolve(false);
      pendingRef.current = null;
    };
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!pending || !dialog) return;
    if (!dialog.open) dialog.showModal();
    // Escape closes this question only, not the sheet or editor underneath, which listen
    // on document/window. A native listener here runs before theirs.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") e.stopPropagation();
    };
    dialog.addEventListener("keydown", onKey);
    return () => dialog.removeEventListener("keydown", onKey);
  }, [pending]);

  if (!pending) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="sft-confirm-title"
      aria-describedby={pending.body ? "sft-confirm-body" : undefined}
      onCancel={(e) => {
        e.preventDefault();
        answer(false);
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) answer(false);
      }}
      className="m-auto w-[min(26rem,calc(100vw-2rem))] border border-bt-border border-t-2 border-t-bt-red bg-bt-surface p-0 text-white shadow-[0_18px_60px_rgba(0,0,0,0.75)] backdrop:bg-black/70"
    >
      <div className="space-y-4 p-5">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-1 h-5 w-5 shrink-0 text-bt-red" aria-hidden="true" />
          <div className="min-w-0 space-y-1.5">
            <h2 id="sft-confirm-title" className="font-display text-2xl leading-none tracking-wide text-white">
              {pending.title}
            </h2>
            {pending.body && (
              <p id="sft-confirm-body" className="text-sm leading-relaxed text-bt-muted">
                {pending.body}
              </p>
            )}
          </div>
        </div>
        <div className="flex justify-end gap-2 max-sm:grid max-sm:grid-cols-2">
          <button
            type="button"
            autoFocus
            onClick={() => answer(false)}
            className="min-h-11 cursor-pointer border border-bt-border px-4 py-2 font-condensed text-sm font-bold uppercase tracking-wider text-bt-muted transition-colors hover:border-bt-muted hover:text-white focus-visible:outline-2 focus-visible:outline-bt-red"
          >
            {pending.cancelLabel ?? "Cancel"}
          </button>
          <button
            type="button"
            onClick={() => answer(true)}
            className="min-h-11 cursor-pointer bg-bt-red px-4 py-2 font-condensed text-sm font-bold uppercase tracking-wider text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            {pending.confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
