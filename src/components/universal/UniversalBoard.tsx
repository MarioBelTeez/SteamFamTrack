"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { MemberFace } from "@/components/FairShareWall";
import {
  boardNumber,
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

const METRICS: Array<{ key: BoardMetric; label: string; unit: string }> = [
  { key: "value", label: "Worth the most", unit: "" },
  { key: "games", label: "Most games", unit: "games" },
  { key: "hours", label: "Most hours", unit: "hours" },
];

const BOARDS: Array<{ kind: BoardKind; label: string; href: string }> = [
  { kind: "player", label: "Players", href: "/leaderboards" },
  { kind: "family", label: "Families", href: "/leaderboards/families" },
];

const FIRST_ROWS = 50;

function Climb({ places }: { places: number | null }) {
  if (places === null) return <span>New</span>;
  if (places === 0) return null;
  return <span>{places > 0 ? `Up ${places}` : `Down ${-places}`}</span>;
}

function Score({ entry, metric, className }: { entry: BoardEntry; metric: BoardMetric; className: string }) {
  const unit = METRICS.find((m) => m.key === metric)?.unit;
  return (
    <span className="flex flex-wrap items-baseline gap-x-2">
      <span className={`font-display leading-[0.9] tabular-nums ${className}`}>
        {boardNumber(entry[metric], metric)}
      </span>
      {unit && <span className="font-condensed text-lg font-bold">{unit}</span>}
    </span>
  );
}

/** The top three. Taller means higher; on a phone they stack, the first one biggest. */
function Podium({ top, metric, kind }: { top: BoardEntry[]; metric: BoardMetric; kind: BoardKind }) {
  const faces = kind === "player";
  const heights = faces
    ? ["lg:min-h-[30rem]", "lg:min-h-[24rem]", "lg:min-h-[20rem]"]
    : ["lg:min-h-[26rem]", "lg:min-h-[21rem]", "lg:min-h-[17rem]"];
  const order = ["lg:order-2", "lg:order-1", "lg:order-3"];
  return (
    <ol className="grid items-end gap-3 lg:grid-cols-[1fr_1.25fr_1fr] lg:gap-4">
      {top.map((entry, i) => {
        const first = i === 0;
        return (
          <li
            key={entry.key}
            className={`flex min-w-0 lg:flex-col ${order[i]} ${heights[i]} ${
              first ? "bg-bt-red text-bt-on-accent max-lg:min-h-40" : "bg-bt-elevated text-white max-lg:min-h-28"
            }`}
          >
            {faces && (
              <span
                className={`relative shrink-0 overflow-hidden lg:min-h-0 lg:w-full lg:flex-1 ${
                  first ? "max-lg:w-36" : "max-lg:w-28"
                }`}
              >
                <MemberFace
                  name={entry.name}
                  avatarUrl={entry.avatarUrl}
                  className="absolute inset-0 h-full w-full bg-bt-dim text-6xl"
                />
              </span>
            )}
            <div className={`flex min-w-0 flex-1 items-center gap-4 p-4 lg:p-6 ${
                faces ? "lg:flex-none lg:items-end lg:gap-5" : "lg:flex-col lg:items-start lg:justify-between"
              }`}
            >
              <span
                className={`font-display leading-[0.8] tabular-nums ${
                  first
                    ? `text-7xl ${faces ? "lg:text-[9rem]" : "lg:text-[14rem]"}`
                    : `text-5xl text-bt-muted ${faces ? "lg:text-8xl" : i === 1 ? "lg:text-[10rem]" : "lg:text-[7rem]"}`
                }`}
              >
                {entry.rank[metric]}
              </span>
              <span className={`min-w-0 ${faces ? "flex-1" : "max-lg:flex-1 lg:w-full"}`}>
                <span
                  className={`block break-words font-display leading-[0.95] ${
                    first ? "text-4xl lg:text-6xl" : "text-3xl lg:text-4xl"
                  }`}
                >
                  {entry.name}
                </span>
                <span className="mt-1.5 block">
                  <Score entry={entry} metric={metric} className={first ? "text-4xl lg:text-5xl" : "text-3xl"} />
                </span>
                <span className="mt-1 flex gap-x-3 font-condensed text-lg font-bold">
                  {entry.mine && <span>{kind === "player" ? "You" : "Your family"}</span>}
                  <Climb places={entry.climbed[metric]} />
                </span>
              </span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function Row({ entry, metric, kind }: { entry: BoardEntry; metric: BoardMetric; kind: BoardKind }) {
  return (
    <li
      className={`flex min-h-16 items-center gap-4 border-b border-bt-border py-2 pr-1 max-sm:gap-3 ${
        entry.mine ? "bg-bt-elevated shadow-[inset_4px_0_0_var(--bt-red)]" : ""
      }`}
    >
      <span className="w-14 shrink-0 text-right font-display text-3xl leading-none tabular-nums text-bt-muted max-sm:w-9 max-sm:text-2xl">
        {entry.rank[metric]}
      </span>
      {kind === "player" && (
        <MemberFace name={entry.name} avatarUrl={entry.avatarUrl} className="h-11 w-11 text-lg" />
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-condensed text-xl font-bold leading-tight text-white">
          {entry.name}
        </span>
        <span className="flex gap-x-3 font-sans text-base leading-tight text-bt-muted">
          {entry.mine && <span className="text-white">{kind === "player" ? "You" : "Your family"}</span>}
          <Climb places={entry.climbed[metric]} />
        </span>
      </span>
      <span className="shrink-0 font-condensed text-xl font-bold tabular-nums text-white">
        {boardNumber(entry[metric], metric)}
      </span>
    </li>
  );
}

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
  const rest = sorted.slice(3);
  const people = kind === "player" ? "players" : "families";

  return (
    <div className="pb-20 pt-10 max-lg:pt-6">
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

      <h1 className="mt-10 origin-left -rotate-2 text-balance break-words font-display text-[clamp(3rem,7vw,8rem)] leading-[0.88] text-white max-lg:mt-7">
        {sorted[0] ? `${sorted[0].name} is on top` : `The top ${people} on SteamFT`}
      </h1>

      <div className="mt-8 flex flex-wrap items-end justify-between gap-x-10 gap-y-4 max-lg:mt-5">
        <div className="min-w-0">
          {loaded?.ready && (
            <MySpot data={loaded} kind={kind} metric={metric} onHide={hide} busy={busy} />
          )}
          <p role="status" className="font-sans text-lg text-white">
            {problem}
          </p>
        </div>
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

      <div className="mt-8 max-lg:mt-5">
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
            <Podium top={sorted.slice(0, 3)} metric={metric} kind={kind} />
            {rest.length > 0 && (
              <ol className="mt-8 xl:columns-2 xl:gap-14 max-lg:mt-5 [&>li]:break-inside-avoid">
                {(showAll ? rest : rest.slice(0, FIRST_ROWS)).map((entry) => (
                  <Row key={entry.key} entry={entry} metric={metric} kind={kind} />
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
              counted in US store prices, so it doesn&apos;t matter which store you buy from.
              {kind === "family" && " Games two people own count once."}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
