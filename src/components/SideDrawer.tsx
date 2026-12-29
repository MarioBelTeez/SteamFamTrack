"use client";

import { type ReactNode, useLayoutEffect, useRef } from "react";
import { X } from "lucide-react";

/**
 * The computer counterpart of PhoneSheet: a panel along the right edge. It is a native
 * modal dialog, so Escape, the focus trap and giving focus back are the browser's job.
 * Render it only while open.
 */
export function SideDrawer({
  label,
  onClose,
  children,
}: {
  label: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement | null>(null);

  // A layout effect, so it closes while still on the page and focus goes back to the opener.
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = previous;
      dialog?.close();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="sft-drawer fixed inset-y-0 left-auto right-0 m-0 h-dvh max-h-none w-[420px] max-w-[92vw] border-0 border-l-2 border-bt-red bg-bt-surface p-0 text-white"
    >
      <div className="relative h-full overflow-y-auto overscroll-contain px-7 py-6">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-3 top-3 z-10 inline-flex h-11 w-11 cursor-pointer items-center justify-center text-bt-muted hover:text-white focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-bt-red"
        >
          <X className="h-5 w-5" />
        </button>
        {children}
      </div>
    </dialog>
  );
}
