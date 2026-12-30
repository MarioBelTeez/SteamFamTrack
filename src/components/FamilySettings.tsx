"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { FAMILIES_OPEN_DAY } from "@/lib/family-page";

const FOCUS =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red";
const BUTTON = `inline-flex min-h-11 cursor-pointer items-center justify-center border-2 border-bt-ink px-4 font-condensed text-lg font-bold text-white transition-colors hover:border-bt-red hover:text-bt-red disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS}`;

interface Visibility {
  state: "open" | "soon" | "private";
  offBoard: boolean;
  url: string;
}

function visibilityText({ state, offBoard }: Visibility, isOwner: boolean): string {
  if (offBoard) return "Private, because the family is hidden from the leaderboards.";
  if (state === "open") return "Anyone can open your family from the leaderboards and see its members and games.";
  if (state === "private") return "Private. Only the people in it can see it.";
  return `From ${FAMILIES_OPEN_DAY} anyone can open your family from the leaderboards and see its members and games.${
    isOwner ? " You can keep it private." : " The owner can keep it private."
  }`;
}

/** The family's name, and who can see its page. The owner can change both. */
export function FamilySettings({
  slug,
  name,
  isOwner,
  onRenamed,
}: {
  slug: string;
  name: string;
  isOwner: boolean;
  onRenamed: (name: string, slug: string) => void;
}) {
  const [draft, setDraft] = useState(name);
  const [visibility, setVisibility] = useState<Visibility | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/families/${encodeURIComponent(slug)}/visibility`, { signal: controller.signal })
      .then(async (res) => {
        if (res.ok) setVisibility((await res.json()) as Visibility);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [slug]);

  const send = async (path: string, method: string, body: object): Promise<Record<string, unknown> | null> => {
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch(`/api/families/${encodeURIComponent(slug)}${path}`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (res.ok) return data;
      setMessage(typeof data.error === "string" ? data.error : "That didn't save. Try again.");
    } catch {
      setMessage("That didn't save. Try again.");
    } finally {
      setBusy(false);
    }
    return null;
  };

  const next = draft.trim();
  const rename = async (e: FormEvent) => {
    e.preventDefault();
    if (!next || next === name) return;
    const saved = await send("", "PUT", { name: next });
    if (saved) {
      onRenamed(next, String(saved.slug ?? slug));
      setMessage("Name saved.");
    }
  };

  const setPage = async (page: "open" | "private") => {
    const data = await send("/visibility", "PATCH", { page });
    if (data) setVisibility((v) => v && { ...v, state: data.state as Visibility["state"] });
  };

  return (
    <div className="space-y-6">
      {isOwner && (
        <form onSubmit={rename}>
          <label htmlFor="family-name" className="block font-condensed text-xl font-bold text-white">
            Family name
          </label>
          <div className="mt-2 flex gap-2">
            <input
              id="family-name"
              value={draft}
              maxLength={60}
              onChange={(e) => setDraft(e.target.value)}
              className="min-h-11 min-w-0 flex-1 border-2 border-bt-border bg-bt-bg px-3 font-sans text-base text-white focus:border-bt-red focus:outline-none"
            />
            <button type="submit" disabled={busy || !next || next === name} className={BUTTON}>
              Rename
            </button>
          </div>
        </form>
      )}
      {visibility && (
        <div>
          <p className="font-condensed text-xl font-bold text-white">Who can see your family</p>
          <p className="mt-1 font-sans text-base text-bt-muted">{visibilityText(visibility, isOwner)}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {isOwner && !visibility.offBoard && (
              <>
                {visibility.state !== "open" && (
                  <button type="button" disabled={busy} onClick={() => setPage("open")} className={BUTTON}>
                    Open it now
                  </button>
                )}
                {visibility.state !== "private" && (
                  <button type="button" disabled={busy} onClick={() => setPage("private")} className={BUTTON}>
                    Keep it private
                  </button>
                )}
              </>
            )}
            <Link href={visibility.url} className={`${BUTTON} border-transparent underline decoration-bt-red underline-offset-4`}>
              See the page
            </Link>
          </div>
        </div>
      )}
      <p role="status" className="font-sans text-base text-white empty:hidden">
        {message}
      </p>
    </div>
  );
}
