"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { SteamFamilyFaq } from "@/components/SteamFamilyFaq";
import { SAMPLE_FAMILY, barTone, type BarTone } from "@/lib/sample-family";

// Every bar gets room for its avatar (a share of the column width) plus the
// count line, then grows by its game count on top of that, so avatars never
// spill out of short bars on wide screens.
const BAR_EXTRA_MAX_PX = 140;
const BAR_BASE_REM = 2.75;

const TONES: Record<
  BarTone,
  { bar: string; ink: string; name: string; avatar: number }
> = {
  mvp: { bar: "#E8B923", ink: "#1A1204", name: "#F5C518", avatar: 78 },
  mid: {
    bar: "rgb(var(--bt-accent-rgb))",
    ink: "#FFFFFF",
    name: "#A9C1DC",
    avatar: 78,
  },
  slack: { bar: "#E0283F", ink: "#FFFFFF", name: "#FF5A6E", avatar: 70 },
};

function SlackerChart() {
  const max = SAMPLE_FAMILY[0].games;
  const count = SAMPLE_FAMILY.length;
  const totalGames = SAMPLE_FAMILY.reduce((sum, { games }) => sum + games, 0);
  const mvpShare = Math.round((SAMPLE_FAMILY[0].games / totalGames) * 100);
  return (
    <div
      className="relative max-w-xl lg:max-w-2xl w-full mx-auto lg:mx-0 lg:justify-self-end mt-12 mb-10 sm:mt-6 lg:my-0"
      aria-hidden="true"
    >
      <div className="p5-frame bg-bt-border rotate-1">
      <div className="bg-bt-surface px-4 sm:px-6 pt-5 pb-4">
        <div className="font-condensed text-base sm:text-lg font-bold uppercase tracking-[0.15em] text-white text-center">
          Games added to the family
        </div>
        <div className="mx-auto mt-2 h-1 w-full bg-[#25486E]" />
        <div className="mt-8 grid grid-cols-6 items-end gap-1.5 sm:gap-2.5">
          {SAMPLE_FAMILY.map(({ name, games, avatar }, i) => {
            const tone = barTone(i, count);
            const style = TONES[tone];
            const label =
              tone === "mvp" ? "MVP" : i === count - 1 ? "bro..." : null;
            const extra = Math.round((games / max) * BAR_EXTRA_MAX_PX);
            const height = `calc(${style.avatar}cqw + ${BAR_BASE_REM}rem + ${extra}px)`;
            return (
              <div
                key={name}
                className="flex flex-col items-center min-w-0 [container-type:inline-size]"
              >
                {label ? (
                  <span
                    className="sft-pop mb-1 font-condensed text-base sm:text-xl font-bold whitespace-nowrap"
                    style={{
                      color: style.name,
                      animationDelay: tone === "mvp" ? "700ms" : "1100ms",
                    }}
                  >
                    {label}
                  </span>
                ) : null}
                <div
                  className="sft-bar-grow flex w-full flex-col items-center justify-between gap-1 pt-1 pb-2 font-condensed text-sm sm:text-lg font-bold"
                  style={{
                    height,
                    color: style.ink,
                    background: style.bar,
                    animationDelay: `${i * 90}ms`,
                  }}
                >
                  <span>{games}</span>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={avatar}
                    alt=""
                    width={184}
                    height={184}
                    loading="lazy"
                    className="block aspect-square border-2 border-[#0B1320] object-cover"
                    style={{ width: `${style.avatar}%`, height: "auto" }}
                  />
                </div>
                <div
                  className={`mt-1.5 max-w-full truncate font-condensed text-xs sm:text-sm ${
                    tone === "mid" ? "" : "font-bold"
                  }`}
                  style={{ color: style.name }}
                >
                  {name}
                </div>
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-center text-[11px] text-bt-dim">
          Sample: the Abou Ali family. Yours is one sign-in away.
        </p>
      </div>
      </div>
      <Sticker
        className="-left-2 -top-12 sm:-left-7 sm:-top-8 -rotate-[7deg]"
        tone="bg-bt-red text-white"
        delay={1300}
        sub="shared by 6 people"
      >
        <span className="text-2xl sm:text-4xl">{totalGames} games</span>
      </Sticker>
      <Sticker
        className="right-3 -top-8 sm:-top-5 sm:right-8 rotate-[8deg]"
        tone="bg-[#E8B923] text-[#1A1204]"
        delay={1450}
      >
        <span className="text-lg sm:text-xl">MVP carries {mvpShare}%</span>
      </Sticker>
      <Sticker
        className="-right-1 -bottom-9 sm:-right-6 sm:-bottom-10 rotate-[4deg]"
        tone="bg-white text-[#0B1320]"
        delay={1600}
        sub="Rocker6600's lock ends"
      >
        <span className="text-xl sm:text-3xl">Seat free in 23 days</span>
      </Sticker>
    </div>
  );
}

function Sticker({
  className,
  tone,
  delay,
  sub,
  children,
}: {
  className: string;
  tone: string;
  delay: number;
  sub?: string;
  children: ReactNode;
}) {
  return (
    <div className={`pointer-events-none absolute z-10 ${className}`}>
      <div
        className={`sft-stamp px-3 pt-1.5 pb-1 font-display uppercase leading-none tracking-wide shadow-[5px_5px_0_#0B1320] ${tone}`}
        style={{ animationDelay: `${delay}ms` }}
      >
        {children}
        {sub ? (
          <span className="block font-condensed text-[10px] sm:text-xs font-bold tracking-widest opacity-90 mt-0.5">
            {sub}
          </span>
        ) : null}
      </div>
    </div>
  );
}

const BAND_ONE = ["Shared library", "Who owns what", "Who's carrying", "Real store prices"];
const BAND_TWO = ["Seats lock for a year", "Know when they open", "Find a family", "Free"];

function BandRow({ items }: { items: string[] }) {
  const run = [...items, ...items, ...items];
  return (
    <>
      {[0, 1].map((copy) => (
        <div key={copy} className="flex shrink-0 items-center">
          {run.map((item, i) => (
            <span key={`${copy}-${i}`} className="flex items-center">
              <span className="px-5 whitespace-nowrap">{item}</span>
              <span className="inline-block h-2 w-2 rotate-45 bg-current opacity-70" />
            </span>
          ))}
        </div>
      ))}
    </>
  );
}

function CrossingBands() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none select-none relative left-1/2 w-screen -translate-x-1/2 h-36 sm:h-44 my-4"
    >
      <div className="absolute -inset-x-[5%] top-6 sm:top-7 z-10 -rotate-2 overflow-hidden bg-bt-red text-white shadow-[0_6px_0_#0B1320]">
        <div className="sft-marquee py-1.5 font-display text-2xl sm:text-4xl uppercase tracking-wide">
          <BandRow items={BAND_ONE} />
        </div>
      </div>
      <div className="absolute -inset-x-[5%] top-[5.25rem] sm:top-[6.25rem] -rotate-1 overflow-hidden bg-white text-[#0B1320]">
        <div className="sft-marquee sft-marquee-reverse py-1.5 font-display text-2xl sm:text-4xl uppercase tracking-wide">
          <BandRow items={BAND_TWO} />
        </div>
      </div>
    </div>
  );
}

const FEATURES = [
  {
    title: "See who's carrying",
    detail:
      "Every member's share of the family library, valued at real store prices.",
  },
  {
    title: "Find who owns what",
    detail: "One searchable list of every game your family can share.",
  },
  {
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

      <CrossingBands />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {FEATURES.map(({ title, detail }, i) => (
          <div
            key={title}
            className="relative overflow-hidden border border-bt-border bg-bt-surface/85 p-5 space-y-2"
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-3 -top-3 font-display text-[110px] leading-none text-transparent -rotate-6"
              style={{ WebkitTextStroke: "2px rgb(var(--bt-accent-rgb) / 0.35)" }}
            >
              {String(i + 1).padStart(2, "0")}
            </span>
            <h2
              className="relative inline-block -rotate-[1.5deg] font-display text-2xl sm:text-3xl uppercase tracking-wide text-white"
              style={{ textShadow: "3px 3px 0 var(--bt-red)" }}
            >
              {title}
            </h2>
            <p className="relative max-w-[85%] text-sm text-bt-muted leading-relaxed">
              {detail}
            </p>
          </div>
        ))}
      </div>

      <SteamFamilyFaq />
    </section>
  );
}
