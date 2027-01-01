"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { SignedInMark } from "@/components/universal/SignedInMark";
import { Strip, TitleFight } from "@/components/universal/TitleFight";
import { FAMILIES_OPEN_DAY } from "@/lib/family-page";
import {
  ordinal,
  sortBoard,
  type BoardEntry,
  type BoardKind,
  type BoardMetric,
  type LeaderboardsPayload,
} from "@/lib/universal-board";

const FOCUS =
  "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-bt-red";
const QUIET = `inline-flex min-h-11 cursor-pointer items-center font-condensed text-lg font-bold text-white underline decoration-bt-red decoration-2 underline-offset-4 transition-colors hover:text-bt-red disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS}`;

const METRICS: Array<{ key: BoardMetric; label: string }> = [
  { key: "value", label: "Worth the most" },
  { key: "games", label: "Most games" },
  { key: "hours", label: "Most hours" },
];

const BOARDS: Array<{ kind: BoardKind; label: string; href: string }> = [
  { kind: "player", label: "Players", href: "/leaderboards" },
  { kind: "family", label: "Families", href: "/leaderboards/families" },
];

const FIRST_ROWS = 50;

/** Where the visitor stands, and the switch to stay off the board. */
function MySpot({
  data,
  kind,
  metric,
  onHide,
  busy,
}: {
  data: LeaderboardsPayload;
  kind: BoardKind;
  metric: BoardMetric;
  onHide: (hidden: boolean, familyId?: string) => void;
  busy: boolean;
}) {
  const board = kind === "player" ? data.players : data.families;
  const mine = board.entries.filter((e) => e.mine);
  if (!data.me.signedIn) {
    return (
      <p className="flex flex-wrap items-center gap-x-5 font-sans text-lg text-bt-muted">
        Sign in to see where you stand.
        <a
          href={`/api/auth/steam?returnTo=${encodeURIComponent(kind === "player" ? "/leaderboards" : "/leaderboards/families")}`}
          className={QUIET}
        >
          Sign in with Steam
        </a>
      </p>
    );
  }
  const place = (e: BoardEntry) => `${ordinal(e.rank[metric])} of ${board.total.toLocaleString("en-US")}`;
  return (
    <div className="space-y-1 font-sans text-lg text-white">
      {kind === "player" ? (
        <p className="flex flex-wrap items-center gap-x-5">
          {data.me.hidden
            ? "You're hidden from this board."
            : mine[0]
              ? `You're ${place(mine[0])}.`
              : "You're not counted yet. Save your family and you'll be in the next weekly count."}
          {(data.me.hidden || mine[0]) && (
            <button type="button" disabled={busy} onClick={() => onHide(!data.me.hidden)} className={QUIET}>
              {data.me.hidden ? "Show me again" : "Hide me"}
            </button>
          )}
          <Link href="/titles" className={QUIET}>
            {mine[0]?.title ? "Change your title" : "Pick a title"}
          </Link>
        </p>
      ) : (
        <>
          {mine.map((e) => (
            <p key={e.key}>
              {e.name} is {place(e)}.
            </p>
          ))}
          {data.me.families.map((f) => (
            <p key={f.id} className="flex flex-wrap items-center gap-x-5">
              {f.hidden && `${f.name} is hidden from this board.`}
              <button type="button" disabled={busy} onClick={() => onHide(!f.hidden, f.id)} className={QUIET}>
                {f.hidden ? `Show ${f.name} again` : `Hide ${f.name}`}
              </button>
            </p>
          ))}
          {mine.length === 0 && data.me.families.length === 0 && (
            <p>You have no family here yet. Save one and it will be in the next weekly count.</p>
          )}
        </>
      )}
    </div>
  );
}

/** The public board of every player, or of every family, on SteamFT. */
export function UniversalBoard({ kind }: { kind: BoardKind }) {
  const [data, setData] = useState<LeaderboardsPayload | "failed" | null>(null);
  const [metric, setMetric] = useState<BoardMetric>("value");
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await fetch("/api/leaderboards", { signal });
      const body = res.ok ? ((await res.json()) as LeaderboardsPayload) : null;
      if (!signal?.aborted) setData(body?.players && body.families ? body : "failed");
    } catch {
      if (!signal?.aborted) setData("failed");
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- set only after the answer
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const hide = async (hidden: boolean, familyId?: string) => {
    setBusy(true);
    setProblem("");
    try {
      const res = await fetch("/api/leaderboards", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hidden, familyId }),
      });
      if (!res.ok) throw new Error();
      await load();
    } catch {
      setProblem("That didn't save. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const loaded = data !== null && data !== "failed" ? data : null;
  const board = loaded ? (kind === "player" ? loaded.players : loaded.families) : null;
  const sorted = board ? sortBoard(board.entries, metric) : [];
  const rest = sorted.slice(2);
  const people = kind === "player" ? "players" : "families";
  const mineLabel = kind === "player" ? "you" : "your family";
  const longest = rest[0]?.[metric] || 1;

  return (
    <div className="pb-20 pt-5 max-lg:pt-3">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-x-10 gap-y-1 max-lg:mb-3">
        <nav aria-label="Which board" className="-ml-3 flex flex-wrap">
          {BOARDS.map((b) => (
            <Link
              key={b.kind}
              href={b.href}
              aria-current={b.kind === kind ? "page" : undefined}
              className={`inline-flex min-h-12 items-center border-b-4 px-3 font-condensed text-2xl font-bold transition-colors ${FOCUS} ${
                b.kind === kind
                  ? "border-bt-red text-white"
                  : "border-transparent text-bt-muted hover:text-white"
              }`}
            >
              {b.label}
            </Link>
          ))}
        </nav>
        {sorted.length > 0 && (
          <div role="group" aria-label="Rank by" className="-ml-3 flex flex-wrap">
            {METRICS.map((m) => (
              <button
                key={m.key}
                type="button"
                aria-pressed={metric === m.key}
                onClick={() => setMetric(m.key)}
                className={`min-h-11 cursor-pointer border-b-[3px] px-3 font-condensed text-lg font-bold transition-colors ${FOCUS} ${
                  metric === m.key
                    ? "border-bt-red text-white"
                    : "border-transparent text-bt-muted hover:text-white"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {sorted.length > 0 ? (
        <TitleFight top={sorted.slice(0, 2)} metric={metric} mineLabel={mineLabel} />
      ) : (
        <h1 className="mt-10 origin-left -rotate-2 text-balance break-words font-display text-[clamp(3rem,7vw,8rem)] leading-[0.88] text-white max-lg:mt-7">
          The top {people} on SteamFT
        </h1>
      )}

      <div className="mt-6">
        {loaded?.ready && (
          <MySpot data={loaded} kind={kind} metric={metric} onHide={hide} busy={busy} />
        )}
        <p role="status" className="font-sans text-lg text-white">
          {problem}
        </p>
      </div>

      <div className="mt-6">
        {data === null && (
          <p role="status" className="font-sans text-lg text-bt-muted">
            Loading the board
          </p>
        )}
        {data === "failed" && (
          <div className="border-l-4 border-bt-red bg-bt-surface px-6 py-5 font-sans text-lg text-white">
            <p>The board didn&apos;t load.</p>
            <button
              type="button"
              onClick={() => {
                setData(null);
                void load();
              }}
              className={QUIET}
            >
              Try again
            </button>
          </div>
        )}
        {board && sorted.length === 0 && (
          <p className="border-l-4 border-bt-red bg-bt-surface px-6 py-5 font-sans text-lg text-white">
            Nobody is counted yet. The board fills up with the next weekly count.
          </p>
        )}
        {sorted.length > 0 && (
          <>
            {loaded?.moreOpenSoon && (
              <p className="mb-5 font-sans text-lg text-white">
                {kind === "family"
                  ? `You can't open every family yet. More open on ${FAMILIES_OPEN_DAY}, with their members and games.`
                  : `More players show their family from ${FAMILIES_OPEN_DAY}.`}
              </p>
            )}
            {kind === "player" && (
              <p className="mb-5 max-w-[75ch] font-sans text-lg text-white">
                <SignedInMark className="mr-2.5 inline-block h-5 w-auto align-[-0.15em]" />
                has signed in with Steam. Everyone else was added by someone in their family, and
                their family&apos;s name shows once they sign in too.
              </p>
            )}
            {rest.length > 0 && (
              <ol className="space-y-2.5" start={3}>
                {(showAll ? rest : rest.slice(0, FIRST_ROWS)).map((entry) => (
                  <Strip
                    key={entry.key}
                    entry={entry}
                    metric={metric}
                    width={30 + 70 * (entry[metric] / longest)}
                    mineLabel={mineLabel}
                  />
                ))}
              </ol>
            )}
            {rest.length > FIRST_ROWS && !showAll && (
              <button
                type="button"
                onClick={() => setShowAll(true)}
                className={`mt-6 inline-flex min-h-12 cursor-pointer items-center border-2 border-bt-ink px-6 font-condensed text-xl font-bold text-white transition-colors hover:border-bt-red hover:text-bt-red ${FOCUS}`}
              >
                Show more
              </button>
            )}
            <p className="mt-8 max-w-[70ch] font-sans text-base leading-relaxed text-bt-muted">
              {board?.total.toLocaleString("en-US")} {people}, counted once a week. Everyone is
              counted in US store prices, so it doesn&apos;t matter which store you buy from. The
              picture is the game {kind === "player" ? "they have" : "the family has"} played the most.
              {kind === "family" && " Games two people own count once."}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
