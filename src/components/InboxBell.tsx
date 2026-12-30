"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, ExternalLink, Loader2 } from "lucide-react";
import { FAMILIES_OPEN_DAY, familyPagePath } from "@/lib/family-page";
import type { InboxItemView } from "@/lib/inbox";
import { countryName } from "@/lib/lfg";

const btn =
  "cursor-pointer inline-flex items-center gap-2 border border-bt-border bg-bt-elevated px-3 py-1.5 max-lg:min-h-11 font-condensed text-xs font-bold uppercase tracking-wider text-white hover:border-bt-red transition-colors disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red";

const primaryBtn =
  "cursor-pointer inline-flex items-center gap-2 bg-bt-red px-3 py-1.5 max-lg:min-h-11 font-condensed text-xs font-bold uppercase tracking-wider text-[#FFFFFF] hover:opacity-90 transition-opacity disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red";

/**
 * The inbox bell: one small header element with an unread badge and a panel of
 * open prompts (waitlists, replacement notices, LFG match offers and reveals).
 * Opening the panel marks unread items seen.
 */
export function InboxBell({
  className = "",
  onChanged,
  phone = false,
}: {
  className?: string;
  onChanged?: () => void;
  /** Phone top bar: a 44px trigger and a panel pinned under the bar that scrolls. */
  phone?: boolean;
}) {
  const [items, setItems] = useState<InboxItemView[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [resumedIds, setResumedIds] = useState<Set<string>>(() => new Set());
  const rootRef = useRef<HTMLDivElement>(null);

  const refreshInbox = useCallback(() => {
    return fetch("/api/me/inbox", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data?.items)) {
          setItems(data.items as InboxItemView[]);
        }
      })
      .catch(() => {});
  }, []);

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
    setNotice(null);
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
    setNotice(null);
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
    setNotice(null);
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

  const keepPrivate = async (item: Extract<InboxItemView, { type: "family_public" }>) => {
    setBusy(`${item.id}:private`);
    setError(null);
    setNotice(null);
    const failMsg = "Couldn't make it private. Try again.";
    try {
      const res = await fetch(`/api/families/${encodeURIComponent(item.family.slug)}/visibility`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ page: "private" }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(data?.error ?? failMsg);
        return;
      }
      setItems((prev) => prev.filter((i) => i.id !== item.id));
      setNotice(`"${item.family.name}" stays private.`);
    } catch {
      setError(failMsg);
    } finally {
      setBusy(null);
    }
  };

  const respondToMatch = async (
    itemId: string,
    matchId: string,
    response: "accept" | "pass"
  ) => {
    setBusy(`${itemId}:${response}`);
    setError(null);
    setNotice(null);
    const failMsg = "Couldn't save your answer. Try again.";
    try {
      const res = await fetch("/api/me/matches/respond", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ matchId, response }),
      });
      if (res.status === 404 || res.status === 409) {
        setItems((prev) => prev.filter((i) => i.id !== itemId));
        setNotice("This match closed.");
        return;
      }
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(data?.error ?? failMsg);
        return;
      }
      const data = await res.json().catch(() => null);
      setItems((prev) => prev.filter((i) => i.id !== itemId));
      if (data?.status === "matched") {
        setNotice("Both accepted! Contact details are ready.");
        await refreshInbox();
      } else if (response === "accept") {
        setNotice("Accepted. Waiting for the other side.");
      } else {
        setNotice("Passed.");
      }
    } catch {
      setError(failMsg);
    } finally {
      setBusy(null);
    }
  };

  const resumeLooking = async (itemId: string) => {
    setBusy(`${itemId}:resume`);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/lfg/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "resume" }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(data?.error ?? "Couldn't resume your LFG profile.");
        return;
      }
      setResumedIds((prev) => new Set(prev).add(itemId));
      setNotice("Your LFG profile is active again.");
    } catch {
      setError("Couldn't resume your LFG profile.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div ref={rootRef} className={`${phone ? "" : "sm:relative "}inline-flex ${className}`}>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={unread > 0 ? `Inbox, ${unread} unread` : "Inbox"}
        title="Inbox"
        className="cursor-pointer relative inline-flex h-11 w-11 items-center justify-center text-bt-muted hover:text-bt-red transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-bt-red"
      >
        <Bell className="h-5 w-5" />
        {unread > 0 && (
          <span className="absolute right-1.5 top-1.5 min-w-4 bg-bt-red px-1 text-center font-sans text-[11px] font-bold leading-4 text-[#FFFFFF]">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Inbox"
          className={
            phone
              ? "fixed inset-x-3 top-[calc(env(safe-area-inset-top)+4.25rem)] z-40 max-h-[70dvh] overflow-y-auto overscroll-contain space-y-3 border border-bt-border bg-bt-surface p-4 text-sm text-white shadow-[0_18px_60px_rgba(0,0,0,0.7)]"
              : "absolute inset-x-4 top-full z-40 space-y-3 border border-bt-border bg-bt-surface p-3 text-sm text-white shadow-lg sm:inset-x-auto sm:right-0 sm:mt-3 sm:w-80"
          }
        >
          {items.length === 0 ? (
            <p className="text-bt-muted">Nothing new.</p>
          ) : (
            items.map((item) => (
              <div key={item.id} className="space-y-2 border-b border-bt-border pb-3 last:border-b-0 last:pb-0">
                {item.type === "replacement_notice" && (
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
                )}

                {item.type === "family_public" && (
                  <>
                    <p className="text-base">
                      {item.family.isOpen ? "Anyone" : `From ${FAMILIES_OPEN_DAY} anyone`} can open &quot;
                      {item.family.name}&quot; from the leaderboards and see its members and games.{" "}
                      {item.family.isOwner
                        ? "You can keep it private."
                        : "The owner can keep it private, and you can hide yourself on the leaderboards."}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Link
                        href={familyPagePath(item.family.slug)}
                        className={btn}
                        onClick={() => setOpen(false)}
                      >
                        See the page
                      </Link>
                      {item.family.isOwner && (
                        <button
                          type="button"
                          className={btn}
                          disabled={busy !== null}
                          onClick={() => void keepPrivate(item)}
                        >
                          {busy === `${item.id}:private` && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                          Keep it private
                        </button>
                      )}
                      <button
                        type="button"
                        className={btn}
                        disabled={busy !== null}
                        onClick={() => void dismiss(item.id)}
                      >
                        {busy === item.id && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        Dismiss
                      </button>
                    </div>
                  </>
                )}

                {item.type === "waitlist_added" && (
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

                {item.type === "match_offer" && (
                  <div className="space-y-2">
                    <p className="font-semibold">
                      {item.match.otherKind === "family"
                        ? (() => {
                            const n = item.match.seats?.length ?? 1;
                            return `A family with ${n} open ${n === 1 ? "seat" : "seats"} in ${countryName(item.match.country)}`;
                          })()
                        : `A player in ${countryName(item.match.country)}`}
                    </p>
                    <div className="space-y-1 text-xs text-bt-muted">
                      <p>
                        You&apos;d unlock {item.match.youGain.count}{" "}
                        {item.match.youGain.count === 1 ? "game" : "games"} on your wishlist
                        {item.match.youGain.examples.length > 0
                          ? `: ${item.match.youGain.examples.slice(0, 5).join(", ")}`
                          : "."}
                      </p>
                      <p>
                        They&apos;d unlock {item.match.theyGain.count}{" "}
                        {item.match.theyGain.count === 1 ? "game" : "games"} on theirs.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        className={primaryBtn}
                        disabled={busy !== null}
                        onClick={() => void respondToMatch(item.id, item.match.id, "accept")}
                      >
                        {busy === `${item.id}:accept` && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        Accept
                      </button>
                      <button
                        type="button"
                        className={btn}
                        disabled={busy !== null}
                        onClick={() => void respondToMatch(item.id, item.match.id, "pass")}
                      >
                        {busy === `${item.id}:pass` && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        Pass
                      </button>
                    </div>
                  </div>
                )}

                {item.type === "match_revealed" && (
                  <div className="space-y-2">
                    <p className="font-semibold">
                      Match confirmed in {countryName(item.match.country)}
                    </p>
                    <div className="space-y-1 text-xs text-bt-muted">
                      <p>
                        Discord:{" "}
                        <span className="font-mono text-white">
                          {item.match.contactDiscord
                            ? `@${item.match.contactDiscord}`
                            : "Discord username not available"}
                        </span>
                      </p>
                      <p>
                        <a
                          href={item.match.steamProfileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-bt-red underline hover:opacity-80"
                        >
                          Steam profile
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2 pt-1">
                      {item.match.canResume && !resumedIds.has(item.id) && (
                        <button
                          type="button"
                          className={primaryBtn}
                          disabled={busy !== null}
                          onClick={() => void resumeLooking(item.id)}
                        >
                          {busy === `${item.id}:resume` && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                          Keep looking
                        </button>
                      )}
                      <button
                        type="button"
                        className={btn}
                        disabled={busy !== null}
                        onClick={() => void dismiss(item.id)}
                      >
                        {busy === item.id && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        Dismiss
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
          {notice && <p className="text-xs text-bt-muted">{notice}</p>}
          {error && <p className="text-xs text-bt-red">{error}</p>}
        </div>
      )}
    </div>
  );
}
