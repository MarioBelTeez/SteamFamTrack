"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, Clock, Library, Scale } from "lucide-react";
import { SteamFamilyFaq } from "@/components/SteamFamilyFaq";

type Mood = "happy" | "ok" | "meh" | "sleep";

// A made-up family, same joke as the link preview: the last bar.
const CREW: { name: string; games: number; mood: Mood }[] = [
  { name: "Mario", games: 142, mood: "happy" },
  { name: "Smoky", games: 118, mood: "ok" },
  { name: "Noor", games: 96, mood: "ok" },
  { name: "Leo", games: 71, mood: "meh" },
  { name: "Mia", games: 54, mood: "meh" },
  { name: "Kevin", games: 0, mood: "sleep" },
];

const SLACKER_RED = "#FF2D4A";
const GOLD = "#FFC83D";
const FACE_INK = "#0B1320";
const BAR_MAX_PX = 200;

const FACE_PATHS: Record<Mood, ReactNode> = {
  happy: <path d="M17 26q4-6 8 0M35 26q4-6 8 0M18 37q12 13 24 0" />,
  ok: <path d="M21 24v2M39 24v2M20 39q10 7 20 0" />,
  meh: <path d="M21 24v2M39 24v2M21 40h18" />,
  sleep: (
    <>
      <path d="M15 27h11M34 27h11" />
      <circle cx="30" cy="42" r="4" />
    </>
  ),
};

function Face({
  mood,
  color,
  className,
}: {
  mood: Mood;
  color: string;
  className?: string;
}) {
  return (
    <svg viewBox="0 0 60 60" className={className} fill="none">
      <circle cx="30" cy="30" r="28" fill={color} />
      <g
        stroke={FACE_INK}
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {FACE_PATHS[mood]}
      </g>
    </svg>
  );
}

function Crown({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 48" className={className}>
      <path
        d="M6 40 2 8l18 14L32 2l12 20 18-14-4 32z"
        fill={GOLD}
        stroke={GOLD}
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <rect x="6" y="42" width="52" height="6" rx="3" fill={GOLD} />
    </svg>
  );
}

function SlackerChart() {
  const max = CREW[0].games;
  return (
    <div
      className="p5-frame bg-bt-border max-w-xl lg:max-w-2xl w-full lg:justify-self-end rotate-1"
      aria-hidden="true"
    >
      <div className="bg-bt-surface px-4 sm:px-6 pt-5 pb-4">
        <div className="font-condensed text-base sm:text-lg font-bold uppercase tracking-[0.15em] text-white text-center">
          Games added to the family
        </div>
        <div className="mx-auto mt-2 h-1 w-full rounded-full bg-[#25486E]" />
        <div className="mt-4 grid grid-cols-6 items-end gap-1.5 sm:gap-2.5">
          {CREW.map(({ name, games, mood }, i) => {
            const top = i === 0;
            const slacker = mood === "sleep";
            const height = slacker ? 8 : Math.round((games / max) * BAR_MAX_PX);
            return (
              <div
                key={name}
                className="relative flex flex-col items-center min-w-0"
              >
                {slacker ? (
                  <span
                    className="sft-pop absolute -top-7 font-condensed text-xl font-bold whitespace-nowrap"
                    style={{ color: SLACKER_RED, animationDelay: "1100ms" }}
                  >
                    bro...
                  </span>
                ) : null}
                {top ? <Crown className="mb-0.5 w-7 sm:w-9 lg:w-11" /> : null}
                <Face
                  mood={mood}
                  color={slacker ? SLACKER_RED : top ? GOLD : "#D6E6F7"}
                  className={`mb-1.5 w-8 sm:w-10 lg:w-12 ${slacker ? "-rotate-[18deg]" : ""}`}
                />
                <div
                  className="sft-bar-grow flex w-full justify-center rounded-lg pt-1.5 font-condensed text-sm sm:text-lg font-bold"
                  style={{
                    height,
                    color: FACE_INK,
                    background: slacker
                      ? SLACKER_RED
                      : "linear-gradient(180deg, #4FBBFF 0%, #1B6FB8 100%)",
                    animationDelay: `${i * 90}ms`,
                  }}
                >
                  {slacker || height < 28 ? "" : games}
                </div>
                <div
                  className={`mt-1.5 max-w-full truncate font-condensed text-xs sm:text-sm ${
                    slacker ? "font-bold" : "text-[#A9C1DC]"
                  }`}
                  style={slacker ? { color: SLACKER_RED } : undefined}
                >
                  {name}
                </div>
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-center text-[11px] text-bt-dim">
          Sample family. Yours is one sign-in away.
        </p>
      </div>
    </div>
  );
}

const FEATURES = [
  {
    icon: Scale,
    title: "See who's carrying",
    detail:
      "Every member's share of the family library, valued at real store prices.",
  },
  {
    icon: Library,
    title: "Find who owns what",
    detail: "One searchable list of every game your family can share.",
  },
  {
    icon: Clock,
    title: "Know when seats free up",
    detail: "Steam locks a seat for a year. See exactly when each one opens.",
  },
];

const TRACK_SIGN_IN_HREF = `/api/auth/steam?returnTo=${encodeURIComponent("/?start=track")}`;

export function StartScreen({
  signedIn,
  onTrack,
}: {
  signedIn: boolean;
  onTrack: () => void;
}) {
  const trackClass =
    "p5-btn group cursor-pointer flex items-center justify-between gap-3 border border-bt-border bg-bt-elevated px-6 py-4 font-display text-2xl sm:text-3xl tracking-wider uppercase text-white hover:border-bt-red transition-colors";
  const trackLabel = (
    <>
      <span>YES, LET&apos;S TRACK IT</span>
      <ArrowRight className="h-6 w-6 shrink-0 text-bt-red transition-transform group-hover:translate-x-1" />
    </>
  );
  return (
    <section className="w-full">
      <div className="relative isolate">
        <div
          className="pointer-events-none absolute -inset-x-6 -inset-y-4 -z-10"
          style={{
            background:
              "radial-gradient(ellipse 55% 60% at 78% 62%, rgb(var(--bt-accent-rgb) / 0.16), transparent 70%)",
          }}
        />
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] gap-10 lg:gap-12 items-center min-w-0 py-8 lg:py-12">
          <div className="space-y-7">
            <h1
              className="font-display uppercase leading-[0.88] tracking-wide text-white -rotate-3 origin-bottom-left pt-2"
              style={{ textShadow: "5px 5px 0 rgb(var(--bt-accent-rgb))" }}
            >
              <span className="block text-5xl sm:text-6xl lg:text-7xl">Got a Steam</span>
              <span className="block text-7xl sm:text-8xl lg:text-9xl">Family yet?</span>
            </h1>

            <div className="inline-block -rotate-2 bg-bt-red px-4 py-1.5 font-condensed text-lg sm:text-2xl font-bold uppercase tracking-wide text-white">
              Find one. Or find out who&apos;s slacking.
            </div>

            <div className="flex flex-col gap-3 max-w-md">
              <Link
                href="/lfg"
                className="p5-btn group flex items-center justify-between gap-3 bg-bt-red px-6 py-4 font-display text-2xl sm:text-3xl tracking-wider uppercase text-white hover:bg-bt-red-hover transition-colors"
              >
                <span>NOT YET, FIND ME ONE</span>
                <ArrowRight className="h-6 w-6 shrink-0 transition-transform group-hover:translate-x-1" />
              </Link>
              {signedIn ? (
                <button type="button" onClick={onTrack} className={trackClass}>
                  {trackLabel}
                </button>
              ) : (
                <a href={TRACK_SIGN_IN_HREF} className={trackClass}>
                  {trackLabel}
                </a>
              )}
            </div>

            {signedIn ? (
              <p className="text-sm text-bt-muted">
                Free. Sign in with Steam or Discord.
              </p>
            ) : (
              <p className="text-sm text-bt-muted">
                Free. Sign in with{" "}
                <a
                  href="/api/auth/steam?returnTo=%2F"
                  className="text-white underline-offset-2 hover:underline"
                >
                  Steam
                </a>{" "}
                or{" "}
                <a
                  href="/api/auth/discord?returnTo=%2F"
                  className="text-white underline-offset-2 hover:underline"
                >
                  Discord
                </a>
                .
              </p>
            )}
          </div>

          <SlackerChart />
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-3">
        {FEATURES.map(({ icon: Icon, title, detail }) => (
          <div
            key={title}
            className="border border-bt-border bg-bt-surface/85 p-5 space-y-2"
          >
            <div className="flex items-center gap-2">
              <Icon className="h-4 w-4 text-bt-red" />
              <h2 className="font-condensed text-base font-bold uppercase tracking-wider text-white">
                {title}
              </h2>
            </div>
            <p className="text-sm text-bt-muted leading-relaxed">{detail}</p>
          </div>
        ))}
      </div>

      <SteamFamilyFaq />
    </section>
  );
}
