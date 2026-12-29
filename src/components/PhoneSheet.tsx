"use client";

import { type ReactNode, useEffect, useId, useRef } from "react";
import { X } from "lucide-react";

/**
 * A full-width bottom sheet for the phone layout: backdrop tap, Escape and the close
 * button dismiss it, the page behind does not scroll, and the content clears the iOS
 * home indicator. Render it only while open.
 */
export function PhoneSheet({
  title,
  onClose,
  children,
  footer,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Pinned under the scrolling content, e.g. a primary action. */
  footer?: ReactNode;
}) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const opener = document.activeElement;
    panelRef.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end bg-black/70 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="sft-sheet-anim flex max-h-[88dvh] w-full flex-col border-t-2 border-bt-red bg-bt-surface shadow-[0_-18px_60px_rgba(0,0,0,0.6)] outline-none"
      >
        <div className="flex shrink-0 justify-center pt-2" aria-hidden="true">
          <span className="h-1 w-10 bg-bt-border" />
        </div>
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-bt-border px-4 py-1.5">
          <h2
            id={titleId}
            className="font-display text-2xl leading-none tracking-wider uppercase text-white"
          >
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-2 inline-flex h-11 w-11 items-center justify-center text-bt-muted hover:text-white cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-bt-red"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">
          {children}
        </div>
        {footer && (
          <div className="shrink-0 border-t border-bt-border px-4 py-3">{footer}</div>
        )}
        <div className="shrink-0" style={{ height: "env(safe-area-inset-bottom)" }} />
      </div>
    </div>
  );
}
