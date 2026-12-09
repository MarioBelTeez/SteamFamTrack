"use client";

import Link from "next/link";
import { ArrowRight, Clock, Library, Scale } from "lucide-react";
import { SteamFamilyFaq } from "@/components/SteamFamilyFaq";

const SAMPLE_CARRY = [
  { name: "Mario", share: 42 },
  { name: "Sara", share: 26 },
  { name: "Kevin", share: 5 },
];

const FEATURES = [
  {
    icon: Scale,
    title: "See who's carrying",
    detail: "Every member's share of the family library, valued at real store prices.",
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
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-16 items-center min-w-0 min-h-[min(640px,calc(100svh-180px))] py-6">
        <div className="space-y-7">
          <h1 className="font-display text-5xl sm:text-7xl leading-[0.92] tracking-wider uppercase text-white break-words">
            GOT A STEAM FAMILY YET?
          </h1>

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
            <p className="text-sm text-bt-muted">Free. Sign in with Steam or Discord.</p>
          ) : (
            <p className="text-sm text-bt-muted">
              Free. Sign in with{" "}
              <a href="/api/auth/steam?returnTo=%2F" className="text-white underline-offset-2 hover:underline">
                Steam
              </a>{" "}
              or{" "}
              <a href="/api/auth/discord?returnTo=%2F" className="text-white underline-offset-2 hover:underline">
                Discord
              </a>
              .
            </p>
          )}
        </div>

        <div className="p5-frame bg-bt-border max-w-md w-full lg:justify-self-end" aria-hidden="true">
          <div className="bg-bt-surface p-6 space-y-4">
            <div className="font-condensed text-sm font-bold uppercase tracking-[0.2em] text-bt-muted">
              WHO&apos;S CARRYING?
            </div>
            {SAMPLE_CARRY.map((row, i) => (
              <div key={row.name} className="flex items-center gap-3">
                <span className="w-14 shrink-0 text-sm text-white">{row.name}</span>
                <div className="h-4 flex-1 bg-bt-elevated">
                  <div
                    className={i === 0 ? "h-full bg-bt-red" : "h-full bg-bt-dim"}
                    style={{ width: `${(row.share / SAMPLE_CARRY[0].share) * 100}%` }}
                  />
                </div>
                <span className="w-10 shrink-0 text-right font-mono text-sm text-white">
                  {row.share}%
                </span>
              </div>
            ))}
            <p className="text-xs text-bt-dim">Sample family</p>
          </div>
        </div>
      </div>

      <div className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-3">
        {FEATURES.map(({ icon: Icon, title, detail }) => (
          <div key={title} className="border border-bt-border bg-bt-surface/85 p-5 space-y-2">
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
