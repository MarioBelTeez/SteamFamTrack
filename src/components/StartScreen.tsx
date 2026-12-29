"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { ArrowRight, Sparkles } from "lucide-react";
import { SteamFamilyFaq } from "@/components/SteamFamilyFaq";
import { SAMPLE_FAMILY, barTone, type BarTone } from "@/lib/sample-family";
import { DISCORD_BOT_INSTALL_URL } from "@/lib/community-links";
import { homeStatItems, type HomeStats, type LfgTeaser } from "@/lib/home-stats";
import { countryName } from "@/lib/lfg";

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
  const slackerShare = Math.round((SAMPLE_FAMILY[count - 1].games / totalGames) * 100);
  return (
    <div
      className="relative max-w-xl lg:max-w-2xl w-full mx-auto lg:mx-0 lg:justify-self-end mt-6 lg:my-0"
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
                  <div className="relative" style={{ width: `${style.avatar}%` }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={avatar}
                      alt=""
                      width={184}
                      height={184}
                      loading="lazy"
                      className="block aspect-square w-full h-auto border-2 border-[#0B1320] object-cover"
                    />
                    {i === count - 1 ? <TargetLock /> : null}
                  </div>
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
          Sample: the Abou Ali family. Paste yours, no sign-in needed.
        </p>
      </div>
      </div>
      <Sticker
        className="-left-2 -top-5 sm:-left-4 -rotate-[7deg]"
        tone="bg-[#E8B923] text-[#1A1204]"
        delay={1300}
      >
        <span className="text-lg sm:text-xl">MVP carries {mvpShare}%</span>
      </Sticker>
      <Sticker
        className="-right-2 -top-5 sm:-right-4 rotate-[7deg]"
        tone="bg-[#E0283F] text-[#FFFFFF]"
        delay={1500}
      >
        <span className="text-lg sm:text-xl">Slacker carries {slackerShare}%</span>
      </Sticker>
    </div>
  );
}

// Same target-lock crosshair as the dashboard's "Up next to buy" avatar,
// in white so it reads on the red slacker bar.
function TargetLock() {
  const corner = "pointer-events-none absolute h-2 w-2 sm:h-2.5 sm:w-2.5 border-white";
  return (
    <>
      <span className={`${corner} -top-1 -left-1 border-t-2 border-l-2`} />
      <span className={`${corner} -top-1 -right-1 border-t-2 border-r-2`} />
      <span className={`${corner} -bottom-1 -left-1 border-b-2 border-l-2`} />
      <span className={`${corner} -bottom-1 -right-1 border-b-2 border-r-2`} />
      <svg
        viewBox="0 0 112 112"
        className="sft-pop-lock pointer-events-none absolute inset-0 h-full w-full text-white drop-shadow-[0_0_3px_rgba(11,19,32,0.9)]"
        fill="none"
      >
        <circle cx="56" cy="56" r="38" stroke="currentColor" strokeWidth="3" strokeDasharray="10 7" opacity="0.95" />
        <circle cx="56" cy="56" r="12" stroke="currentColor" strokeWidth="3" />
        <line x1="56" y1="4" x2="56" y2="26" stroke="currentColor" strokeWidth="3.5" />
        <line x1="56" y1="86" x2="56" y2="108" stroke="currentColor" strokeWidth="3.5" />
        <line x1="4" y1="56" x2="26" y2="56" stroke="currentColor" strokeWidth="3.5" />
        <line x1="86" y1="56" x2="108" y2="56" stroke="currentColor" strokeWidth="3.5" />
      </svg>
    </>
  );
}

function Sticker({
  className,
  tone,
  delay,
  children,
}: {
  className: string;
  tone: string;
  delay: number;
  children: ReactNode;
}) {
  return (
    <div className={`pointer-events-none absolute z-10 ${className}`}>
      <div
        className={`sft-stamp px-3 pt-1.5 pb-1 font-display uppercase leading-none tracking-wide shadow-[5px_5px_0_#0B1320] ${tone}`}
        style={{ animationDelay: `${delay}ms` }}
      >
        {children}
      </div>
    </div>
  );
}

// The shareable features first: they are what people screenshot and send.
const FEATURES: { title: string; detail: string; href?: string; cta?: string }[] = [
  {
    title: "Spin for who buys next",
    detail:
      "Put sale games in a cart and spin the wheel. Fair mode gives better odds to whoever has added the least.",
  },
  {
    title: "Spin it live in Discord",
    detail:
      "Open SteamFT as a Discord Activity in a voice call and the whole family watches the same wheel land.",
  },
  {
    title: "Family Wrapped 2026",
    detail:
      "Your family's year on one shareable card: who carried, what you played together, money saved on duplicates.",
    href: "/wrapped",
    cta: "Make yours, no login",
  },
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

function useHomeStats(): HomeStats | null {
  const [stats, setStats] = useState<HomeStats | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/api/stats/home")
      .then((res) => (res.ok ? (res.json() as Promise<HomeStats>) : null))
      .then((data) => {
        if (alive && data) setStats(data);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return stats;
}

const formatCount = (n: number) => n.toLocaleString("en-US");

function StatsStrip({ stats }: { stats: HomeStats | null }) {
  const items = homeStatItems(stats, countryName);
  return (
    <div className="min-h-[5.5rem] mt-2 mb-4 flex flex-wrap items-center justify-center gap-x-12 gap-y-4">
      {items.map(({ value, label }, i) => (
        <div
          key={label}
          className={`flex flex-col items-center ${i % 2 ? "rotate-2" : "-rotate-2"}`}
        >
          <span
            className="font-display text-5xl sm:text-6xl leading-none text-white"
            style={{ textShadow: "4px 4px 0 rgb(var(--bt-accent-rgb))" }}
          >
            {formatCount(value)}
          </span>
          <span className="mt-1 font-condensed text-xs sm:text-sm font-bold uppercase tracking-[0.18em] text-bt-muted">
            {label}
          </span>
        </div>
      ))}
    </div>
  );
}

const SEEKING_LABEL: Record<string, string> = {
  join_family: "Wants to join a family",
  start_family: "Wants to start a family",
  either: "Join or start a family",
};

function teaserText(t: LfgTeaser): string {
  if (t.kind === "family") {
    const seats = t.openSeats ?? 0;
    return `Family with ${seats} open seat${seats === 1 ? "" : "s"}`;
  }
  return SEEKING_LABEL[t.seeking ?? ""] ?? "Looking for a family";
}

function LfgTeasers({ teasers }: { teasers: LfgTeaser[] }) {
  if (teasers.length === 0) return null;
  return (
    <div className="max-w-md space-y-2">
      <div className="font-condensed text-xs font-bold uppercase tracking-[0.18em] text-bt-muted">
        Looking for a family right now
      </div>
      {teasers.map((t, i) => (
        <Link
          key={i}
          href="/lfg"
          className="flex items-center gap-3 border border-bt-border bg-bt-surface/85 px-3 py-2 transition-colors hover:border-bt-red focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red"
        >
          <span className="bg-bt-red px-1.5 py-0.5 font-mono text-[11px] font-bold text-white">
            {t.country}
          </span>
          <span className="flex-1 font-condensed text-sm font-bold uppercase tracking-wide text-white">
            {teaserText(t)}
          </span>
          {t.gamesOwned > 0 ? (
            <span className="font-mono text-[11px] text-bt-muted">
              {formatCount(t.gamesOwned)} games
            </span>
          ) : null}
        </Link>
      ))}
    </div>
  );
}

const BOT_COMMANDS = [
  { cmd: "Activity", what: "Spin the buyer wheel live in a voice call" },
  { cmd: "/family board", what: "Your family's contribution leaderboard" },
  { cmd: "/family waitlist", what: "When each seat unlocks" },
  { cmd: "/check game", what: "Sale price, sharing support and who owns it" },
];

function DiscordBotCard() {
  return (
    <div className="mt-6 grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] gap-6 items-center border border-bt-border bg-bt-surface/85 p-6">
      <div className="space-y-4">
        <h2
          className="inline-block -rotate-[1.5deg] font-display text-3xl sm:text-4xl uppercase leading-none tracking-wide text-white"
          style={{ textShadow: "3px 3px 0 #5865F2" }}
        >
          Bring it into Discord
        </h2>
        <p className="max-w-md text-sm text-bt-muted leading-relaxed">
          Spin the wheel together in a voice call, check the leaderboard, seat
          unlock dates and whether a game can be shared without leaving your
          server.
        </p>
        <a
          href={DISCORD_BOT_INSTALL_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="p5-btn group inline-flex items-center gap-3 bg-[#5865F2] px-5 py-3 font-display text-xl tracking-wider uppercase text-white hover:bg-[#4752C4] transition-colors"
          data-keep-white="true"
        >
          Add to Discord
          <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" />
        </a>
      </div>
      <div className="rotate-1 border border-[#3F4147] bg-[#313338] p-4 space-y-2" aria-hidden="true">
        {BOT_COMMANDS.map(({ cmd, what }) => (
          <div key={cmd} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 bg-[#2B2D31] px-3 py-2">
            <span className="font-mono text-sm font-bold text-[#C9CDFB]">{cmd}</span>
            <span className="text-xs text-[#B5BAC1]">{what}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// A plain link so it works before hydration too: a full load of /?start=track
// opens the same guided setup. No sign-in needed: profiles can be pasted, and
// signing in (to pick friends or save) is offered inside the setup.
const TRACK_HREF = "/?start=track";

export function StartScreen({
  signedIn,
  onTrack,
}: {
  signedIn: boolean;
  onTrack: () => void;
}) {
  const stats = useHomeStats();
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
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] gap-10 lg:gap-12 items-center min-w-0 pt-4 pb-8 lg:py-12">
          <div className="space-y-6">
            <p className="font-sans text-sm sm:text-base font-semibold text-bt-red">
              Free Steam Family tracker
            </p>
            <h1
              className="font-display uppercase leading-[0.88] tracking-wide text-white -rotate-3 origin-bottom-left"
              style={{ textShadow: "5px 5px 0 rgb(var(--bt-accent-rgb))" }}
            >
              <span className="block text-5xl sm:text-6xl lg:text-7xl">Who&apos;s carrying your</span>
              <span className="block text-7xl sm:text-8xl lg:text-9xl">Steam Family?</span>
            </h1>

            <div className="inline-block -rotate-2 bg-bt-red px-4 py-1.5 font-condensed text-lg sm:text-2xl font-bold uppercase tracking-wide text-white">
              And who&apos;s slacking.
            </div>

            <p className="max-w-md text-base sm:text-lg leading-relaxed text-bt-muted">
              Paste your family&apos;s Steam profiles. See who added which games,
              what you can all play, when locked seats free up, and spin a wheel
              for who buys next.
            </p>

            <div className="flex max-w-md flex-col items-start gap-5 pt-2">
              {/* The cut is on the inner span, because a cut element clips its own shadow. */}
              <a
                href={TRACK_HREF}
                onClick={(e) => {
                  e.preventDefault();
                  onTrack();
                }}
                className="group block w-full origin-left -rotate-3 drop-shadow-[7px_7px_0_rgb(var(--bt-accent-rgb)/0.45)] transition-[translate,rotate] duration-200 hover:-translate-y-1 hover:-rotate-2 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-bt-red"
              >
                <span className="block bg-bt-red px-7 py-4 font-display text-3xl leading-tight text-bt-on-accent transition-colors [clip-path:polygon(14px_0,100%_0,calc(100%_-_14px)_100%,0_100%)] group-hover:bg-bt-red-hover sm:text-4xl">
                  Track my family
                </span>
              </a>
              <Link
                href="/lfg"
                className="group ml-5 block origin-left -rotate-1 drop-shadow-[5px_5px_0_rgb(var(--bt-accent-rgb)/0.6)] transition-[translate,rotate] duration-200 hover:-translate-y-1 hover:-rotate-2 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-bt-red"
              >
                <span className="block bg-bt-elevated px-7 py-3 font-display text-2xl leading-tight text-white [clip-path:polygon(12px_0,100%_0,calc(100%_-_12px)_100%,0_100%)]">
                  No family yet? Find one
                </span>
              </Link>
            </div>

            <div className="space-y-2">
              {signedIn ? (
                <p className="text-sm text-bt-muted">
                  Free and open source. Nothing to install.
                </p>
              ) : (
                <p className="text-sm text-bt-muted">
                  Free and open source. No sign-up to try; sign in with{" "}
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
                  </a>{" "}
                  only to save your family.
                </p>
              )}
              <Link
                href="/wrapped"
                className="group inline-flex items-center gap-1.5 max-lg:min-h-11 text-sm font-semibold text-white underline-offset-2 hover:underline"
              >
                <Sparkles className="h-4 w-4 text-amber-400" />
                Or make your family&apos;s 2026 Wrapped
                <ArrowRight className="h-4 w-4 text-amber-400 transition-transform group-hover:translate-x-0.5" />
              </Link>
            </div>

            <LfgTeasers teasers={stats?.lfgTeasers ?? []} />
          </div>

          <SlackerChart />
        </div>
      </div>

      <StatsStrip stats={stats} />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {FEATURES.map(({ title, detail, href, cta }) => (
          <div
            key={title}
            className="relative overflow-hidden border border-bt-border bg-bt-surface/85 p-5 space-y-2"
          >
            <h2
              className="relative inline-block -rotate-[1.5deg] font-display text-2xl sm:text-3xl uppercase tracking-wide text-white"
              style={{ textShadow: "3px 3px 0 var(--bt-red)" }}
            >
              {title}
            </h2>
            <p className="relative text-sm text-bt-muted leading-relaxed">
              {detail}
            </p>
            {href && cta ? (
              <Link
                href={href}
                className="relative inline-flex items-center gap-1.5 max-lg:min-h-11 text-sm font-semibold text-white underline-offset-2 hover:underline"
              >
                {cta}
                <ArrowRight className="h-4 w-4 text-bt-red" />
              </Link>
            ) : null}
          </div>
        ))}
      </div>

      <DiscordBotCard />

      <SteamFamilyFaq />
    </section>
  );
}
