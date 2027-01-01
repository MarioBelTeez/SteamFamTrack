"use client";

import { useCallback, useEffect, useState } from "react";
import {
  NO_SITE_STATS,
  TITLE_GROUPS,
  readPlayStats,
  readTitles,
  type Title,
  type TitlesPayload,
} from "@/lib/titles";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-bt-red";
const QUIET = `inline-flex min-h-11 cursor-pointer items-center font-condensed text-lg font-bold underline decoration-bt-red decoration-2 underline-offset-4 transition-colors hover:text-bt-red disabled:opacity-50 ${FOCUS}`;
const SLANT = "[clip-path:polygon(0_0,100%_0,calc(100%_-_6px)_100%,0_100%)]";

type State = TitlesPayload | "loading" | "visitor" | "failed";

/** What a visitor sees: every title, all still locked. */
const ALL_LOCKED = readTitles(readPlayStats({ games: [] }), NO_SITE_STATS);

const number = (n: number) => n.toLocaleString("en-US");

/** The title they wear, over the game they play most. */
function Worn({ data, busy, onTakeOff }: { data: TitlesPayload; busy: boolean; onTakeOff: () => void }) {
  const worn = data.titles.find((t) => t.id === data.worn);
  const any = data.titles.some((t) => t.unlocked);
  return (
    <section className="-mx-4 sm:-mx-6 lg:-mx-8">
      <div className="relative flex min-h-[24rem] items-end overflow-hidden bg-[#1a1418] [clip-path:polygon(0_0,100%_0,100%_calc(100%_-_28px),0_100%)] lg:min-h-[34rem]">
        {data.art && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={data.art} alt="" className="absolute inset-0 h-full w-full object-cover" />
        )}
        <span className="absolute inset-0 bg-[linear-gradient(0deg,#08060af2_10%,#08060a33_75%)]" />
        <div className="relative w-full px-4 pb-14 pt-24 text-[#fff] [text-shadow:0_2px_0_#000] sm:px-6 lg:px-8 lg:pb-16">
          <p className="flex items-center gap-3 font-condensed text-2xl font-bold lg:text-3xl">
            {data.avatarUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={data.avatarUrl} alt="" className="h-12 w-12 lg:h-16 lg:w-16" />
            )}
            <span className="min-w-0 truncate">{data.name}</span>
          </p>
          <h1
            className={`mt-5 w-fit max-w-full origin-bottom-left -rotate-2 text-balance break-words font-display text-[clamp(3rem,9vw,9rem)] leading-[0.88] ${
              worn ? "bg-[var(--bt-red)] px-4 pb-1 pt-3 [text-shadow:none] lg:px-7 lg:pt-5" : ""
            }`}
          >
            {worn ? worn.name : any ? "Pick your title" : "No titles yet"}
          </h1>
          <p className="mt-6 flex flex-wrap items-center gap-x-6 font-sans text-lg">
            {worn
              ? "This shows next to your name on the leaderboard and on Discord."
              : "The one you pick shows next to your name on the leaderboard and on Discord."}
            {worn && (
              <button type="button" disabled={busy} onClick={onTakeOff} className={QUIET}>
                Take it off
              </button>
            )}
          </p>
        </div>
      </div>
    </section>
  );
}

/** Every title they have. Pressing one puts it on. */
function Unlocked({
  data,
  busy,
  onWear,
}: {
  data: TitlesPayload;
  busy: boolean;
  onWear: (id: string) => void;
}) {
  const mine = data.titles.filter((t) => t.unlocked);
  // On the first visit all of them are new, so the mark would say nothing.
  const fresh = new Set(data.fresh.length < mine.length ? data.fresh : []);
  return (
    <section aria-labelledby="yours" className="mt-10">
      <h2 id="yours" className="font-condensed text-2xl font-bold text-white lg:text-3xl">
        {mine.length === 0
          ? "You haven't unlocked any yet"
          : `You unlocked ${mine.length} of ${data.titles.length}`}
      </h2>
      <ul className="mt-5 flex flex-wrap gap-x-10 gap-y-6 lg:gap-x-16 lg:gap-y-8">
        {mine.map((t) => {
          const on = t.id === data.worn;
          return (
            <li key={t.id} className="max-w-full">
              <button
                type="button"
                aria-pressed={on}
                disabled={busy}
                onClick={() => onWear(t.id)}
                className={`group block max-w-full cursor-pointer text-left disabled:cursor-wait ${FOCUS}`}
              >
                <span
                  className={`block w-fit max-w-full origin-left -rotate-2 break-words font-display text-5xl leading-[0.9] transition-colors lg:text-7xl ${
                    on ? "bg-bt-red px-3 pb-0.5 pt-2 text-bt-on-accent" : "text-white group-hover:text-bt-red"
                  }`}
                >
                  {t.name}
                </span>
                <span className="mt-2 block font-sans text-base text-bt-muted">
                  {fresh.has(t.id) && <strong className="text-white">New. </strong>}
                  {t.how}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** One title still to get, with how far they are when it is counted. */
function Locked({ title }: { title: Title }) {
  return (
    <li className="break-inside-avoid pb-6">
      <p className="font-display text-3xl leading-none text-white lg:text-4xl">{title.name}</p>
      <p className="mt-1.5 font-sans text-base text-bt-muted">{title.how}</p>
      {title.need > 1 && title.have > 0 && (
        <div className="mt-2 flex items-center gap-3">
          <span aria-hidden="true" className={`h-3 flex-1 bg-bt-elevated ${SLANT}`}>
            <span
              className={`block h-full bg-bt-red ${SLANT}`}
              style={{ width: `max(8px, ${(title.have / title.need) * 100}%)` }}
            />
          </span>
          <span className="shrink-0 font-condensed text-lg font-bold tabular-nums text-white">
            {title.percent
              ? `${title.have}% of ${title.need}%`
              : `${number(title.have)} of ${number(title.need)}`}
          </span>
        </div>
      )}
    </li>
  );
}

const progress = (t: Title) => (t.need > 1 ? t.have / t.need : 0);

function StillLocked({ titles }: { titles: readonly Title[] }) {
  return (
    <div className="mt-14 space-y-10">
      <h2 className="-mb-4 origin-left -rotate-2 font-display text-5xl leading-none text-white lg:text-7xl">
        Still to unlock
      </h2>
      {TITLE_GROUPS.map((group) => {
        const list = titles
          .filter((t) => t.group === group.id && !t.unlocked)
          .sort((a, b) => progress(b) - progress(a));
        return list.length === 0 ? null : (
          <section key={group.id} aria-labelledby={`locked-${group.id}`}>
            <h3
              id={`locked-${group.id}`}
              className="border-b-4 border-bt-red pb-2 font-condensed text-2xl font-bold text-white lg:text-3xl"
            >
              {group.name}
            </h3>
            <ul className="mt-6 gap-x-14 sm:columns-2 xl:columns-3">
              {list.map((t) => (
                <Locked key={t.id} title={t} />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/** Your titles: wear one, and see how to get the rest. */
export function TitleWall() {
  const [state, setState] = useState<State>("loading");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await fetch("/api/me/titles", { signal });
      const body = res.ok ? ((await res.json()) as TitlesPayload) : null;
      if (!signal?.aborted) setState(body ?? (res.status === 401 ? "visitor" : "failed"));
    } catch {
      if (!signal?.aborted) setState("failed");
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- set only after the answer
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const wear = async (id: string | null) => {
    setBusy(true);
    setProblem("");
    try {
      const res = await fetch("/api/me/titles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: id }),
      });
      if (!res.ok) throw new Error();
      setState((s) => (typeof s === "string" ? s : { ...s, worn: id }));
    } catch {
      setProblem("That didn't save. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (state === "loading") {
    return (
      <p role="status" className="py-16 font-sans text-lg text-bt-muted">
        Counting your library
      </p>
    );
  }

  if (typeof state === "string") {
    return (
      <div className="pb-20 pt-12">
        <h1 className="origin-left -rotate-2 text-balance font-display text-[clamp(3.5rem,10vw,10rem)] leading-[0.88] text-white">
          What kind of player are you?
        </h1>
        <div className="mt-8 max-w-[65ch] font-sans text-lg text-white">
          {state === "visitor" ? (
            <>
              <p>
                Your Steam library decides which titles you get. Wear one next to your name on the
                leaderboard and on Discord.
              </p>
              <a
                href={`/api/auth/steam?returnTo=${encodeURIComponent("/titles")}`}
                className={`mt-6 inline-flex min-h-14 items-center bg-bt-red px-7 font-condensed text-2xl font-bold text-bt-on-accent transition-opacity hover:opacity-90 ${FOCUS}`}
              >
                Sign in with Steam
              </a>
            </>
          ) : (
            <p role="alert">
              Your titles didn&apos;t load.{" "}
              <button
                type="button"
                onClick={() => {
                  setState("loading");
                  void load();
                }}
                className={QUIET}
              >
                Try again
              </button>
            </p>
          )}
        </div>
        <StillLocked titles={ALL_LOCKED} />
      </div>
    );
  }

  return (
    <div className="pb-20">
      <Worn data={state} busy={busy} onTakeOff={() => void wear(null)} />
      <p role="status" className="mt-4 font-sans text-lg text-white">
        {problem}
      </p>
      {!state.libraryShown && (
        <p className="border-l-4 border-bt-red bg-bt-surface px-6 py-5 font-sans text-lg text-white">
          Your game details are private on Steam, so most titles can&apos;t unlock. Set them to public in
          your Steam privacy settings, then open this page again.
        </p>
      )}
      <Unlocked data={state} busy={busy} onWear={(id) => void wear(id)} />
      <StillLocked titles={state.titles} />
    </div>
  );
}
