"use client";

import { useEffect, useRef, useState } from "react";
import { Bell, Loader2 } from "lucide-react";
import type { InboxItemView } from "@/lib/inbox";

const btn =
  "cursor-pointer inline-flex items-center gap-2 border border-bt-border bg-bt-elevated px-3 py-1.5 font-condensed text-xs font-bold uppercase tracking-wider text-white hover:border-bt-red transition-colors disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red";

/**
 * The inbox bell: one small header element with an unread badge and a panel of
 * open prompts. Today the only prompt is "an owner put you on a waitlist", with a
 * one-click way out. Items are loaded once on mount; opening the panel marks them seen.
 */
export function InboxBell({
  className = "",
  onChanged,
}: {
  className?: string;
  onChanged?: () => void;
}) {
  const [items, setItems] = useState<InboxItemView[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/me/inbox", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !Array.isArray(data?.items)) return;
        setItems(data.items as InboxItemView[]);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onPointer = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointer);
    };
  }, [open]);

  const unread = items.filter((i) => i.state === "new").length;

  const toggle = () => {
    const next = !open;
    setOpen(next);
    setError(null);
    if (next && unread > 0) {
      fetch("/api/me/inbox/seen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      })
        .then((res) => {
          if (res.ok) {
            setItems((prev) =>
              prev.map((i) => (i.state === "new" ? { ...i, state: "seen" } : i))
            );
          }
        })
        .catch(() => {});
    }
  };

  const leave = async (familyId: string) => {
    setBusy(familyId);
    setError(null);
    const failMsg = "Couldn't remove you from that waitlist. Try again.";
    try {
      const res = await fetch("/api/me/waitlist/leave", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ familyId }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(data?.error ?? failMsg);
        return;
      }
      // Only the waitlist item for that family goes; a replacement notice from the same family stays.
      setItems((prev) => prev.filter((i) => !(i.type === "waitlist_added" && i.family.id === familyId)));
      onChanged?.();
    } catch {
      setError(failMsg);
    } finally {
      setBusy(null);
    }
  };

  const dismiss = async (id: string) => {
    setBusy(id);
    setError(null);
    const failMsg = "Couldn't dismiss that. Try again.";
    try {
      const res = await fetch("/api/me/inbox/dismiss", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(data?.error ?? failMsg);
        return;
      }
      setItems((prev) => prev.filter((i) => i.id !== id));
    } catch {
      setError(failMsg);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div ref={rootRef} className={`sm:relative inline-flex ${className}`}>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={unread > 0 ? `Inbox, ${unread} unread` : "Inbox"}
        title="Inbox"
        className="cursor-pointer relative inline-flex items-center text-bt-muted hover:text-bt-red transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red"
      >
        <Bell className="h-4 w-4" />
        {unread > 0 && (
          <span className="absolute -right-2 -top-2 min-w-4 bg-bt-red px-1 text-center font-mono text-[10px] font-bold leading-4 text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Inbox"
          className="absolute inset-x-4 top-full z-40 space-y-3 border border-bt-border bg-bt-surface p-3 text-sm text-white shadow-lg sm:inset-x-auto sm:right-0 sm:mt-3 sm:w-80"
        >
          {items.length === 0 ? (
            <p className="text-bt-muted">Nothing new.</p>
          ) : (
            items.map((item) => (
              <div key={item.id} className="space-y-2 border-b border-bt-border pb-3 last:border-b-0 last:pb-0">
                {item.type === "replacement_notice" ? (
                  <>
                    <p>
                      The owner of &quot;{item.family.name}&quot; is looking for someone to take your seat.
                    </p>
                    <button
                      type="button"
                      className={btn}
                      disabled={busy !== null}
                      onClick={() => void dismiss(item.id)}
                    >
                      {busy === item.id && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      Dismiss
                    </button>
                  </>
                ) : (
                  <>
                    <p>
                      You were added to the waitlist of &quot;{item.family.name}&quot;.
                    </p>
                    <button
                      type="button"
                      className={btn}
                      disabled={busy !== null}
                      onClick={() => void leave(item.family.id)}
                    >
                      {busy === item.family.id && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      Remove me from it
                    </button>
                  </>
                )}
              </div>
            ))
          )}
          {error && <p className="text-bt-red">{error}</p>}
        </div>
      )}
    </div>
  );
}
