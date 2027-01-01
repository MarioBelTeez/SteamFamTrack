"use client";

import type { MouseEvent, ReactNode } from "react";
import Link from "next/link";
import { Award, ChevronRight, Loader2, LogIn, LogOut, Sparkles, Unlink } from "lucide-react";
import { DiscordMark } from "@/components/DiscordMark";
import type { SteamSessionUser } from "@/components/FamilyLaunchpad";
import { ThemeSwatchList } from "@/components/ThemePicker";
import type { SoloStats } from "@/lib/solo-stats";
import type { DiscordAccountLinkInfo } from "@/lib/steam-auth";

const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red";
const row = `flex min-h-12 w-full items-center gap-3 border-b border-bt-border text-left font-condensed text-lg font-bold text-white transition-colors hover:text-bt-red ${focus}`;

function ordinal(n: number): string {
  return `${n}${["st", "nd", "rd"][n - 1] ?? "th"}`;
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-bt-border py-2.5">
      <dt className="shrink-0 text-bt-muted">{label}</dt>
      <dd className="min-w-0 text-right font-semibold tabular-nums text-white">{children}</dd>
    </div>
  );
}

function SoloStatsBlock({
  stats,
  formatValue,
}: {
  stats: SoloStats;
  formatValue: (value: number) => string;
}) {
  const share = Math.min(100, Math.max(0, stats.sharePercent));
  return (
    <section aria-label="Your stats">
      <p className="font-display text-[64px] leading-[0.9] text-white">
        {stats.sharePercent.toFixed(1)}%
      </p>
      <p className="mt-1 text-base text-bt-muted">
        of the family&apos;s library value is yours, {ordinal(stats.rank)} of {stats.familySize}.
      </p>
      <div className="relative mt-4 h-3 bg-bt-elevated" aria-hidden="true">
        <span className="absolute inset-y-0 left-0 bg-bt-red" style={{ width: `${share}%` }} />
        <span
          className="absolute -inset-y-1 w-[3px] bg-bt-ink"
          style={{ left: `${stats.equalSharePercent}%` }}
        />
      </div>
      <p className="mt-2.5 text-base text-bt-muted">
        The line is an equal share, {stats.equalSharePercent.toFixed(1)}%.
        {stats.isUpNext && (
          <span className="font-semibold text-white"> You&apos;re up next to buy.</span>
        )}
      </p>
      <dl className="mt-4 text-base">
        <Fact label="Library value">{formatValue(stats.value)}</Fact>
        <Fact label="Games">{stats.games.toLocaleString("en")}</Fact>
        <Fact label="Only you own">{stats.onlyYours.toLocaleString("en")}</Fact>
        {stats.hours !== null && (
          <Fact label="Time played">{stats.hours.toLocaleString("en")} hours</Fact>
        )}
        {stats.mostPlayed && (
          <Fact label="Most played">
            {stats.mostPlayed.name}, {stats.mostPlayed.hours.toLocaleString("en")} h
          </Fact>
        )}
        {stats.neverPlayed !== null && (
          <Fact label="Never played">{stats.neverPlayed.toLocaleString("en")}</Fact>
        )}
      </dl>
      {stats.hours === null && (
        <p className="mt-3 text-base text-bt-muted">
          Steam is hiding your playtime. Set Game details to Public in Steam to see it here.
        </p>
      )}
    </section>
  );
}

interface ProfilePanelProps {
  user: SteamSessionUser | null;
  stats: SoloStats | null;
  /** True while the family's numbers are still loading. */
  statsLoading: boolean;
  formatValue: (value: number) => string;
  canSignIn: boolean;
  onSteamSignIn: (e: MouseEvent<HTMLAnchorElement>) => void;
  signingOut: boolean;
  onSignOut: () => void;
  canUseDiscord: boolean;
  discordLink: DiscordAccountLinkInfo | null;
  unlinkingDiscord: boolean;
  onUnlinkDiscord: () => void;
  /** Where the sign-in pages send the visitor back to. */
  returnTo: string;
  wrappedHref: string;
  /** Called when a link leaves the dashboard. */
  onLeave: () => void;
  onOpenThemes?: () => void;
  /** Extra rows, e.g. the region picker on phones. */
  children?: ReactNode;
}

/** The visitor's own corner: who they are, their numbers, Discord, theme and sign out. */
export function ProfilePanel({
  user,
  stats,
  statsLoading,
  formatValue,
  canSignIn,
  onSteamSignIn,
  signingOut,
  onSignOut,
  canUseDiscord,
  discordLink,
  unlinkingDiscord,
  onUnlinkDiscord,
  returnTo,
  wrappedHref,
  onLeave,
  onOpenThemes,
  children,
}: ProfilePanelProps) {
  const back = `?returnTo=${encodeURIComponent(returnTo)}`;
  const discordButton = (label: string) => (
    <a
      href={`/api/auth/discord${back}`}
      data-keep-white="true"
      className={`flex min-h-12 items-center justify-center gap-2.5 bg-[#4752C4] px-4 font-condensed text-lg font-bold text-white transition-colors hover:bg-[#3C45A5] ${focus}`}
    >
      <DiscordMark className="h-5 w-5 shrink-0" />
      {label}
    </a>
  );

  return (
    <div className="space-y-7 font-sans">
      {user ? (
        <div className="flex items-center gap-4 pr-10">
          {user.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={user.avatarUrl}
              alt=""
              width={64}
              height={64}
              className="h-16 w-16 shrink-0 object-cover"
            />
          ) : (
            <span className="flex h-16 w-16 shrink-0 items-center justify-center bg-bt-elevated font-display text-2xl text-white">
              {(user.personaName || "ST").slice(0, 2).toUpperCase()}
            </span>
          )}
          <p className="min-w-0 -rotate-2 break-words font-display text-4xl leading-none text-white line-clamp-2">
            {user.personaName}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="-rotate-2 pr-10 font-display text-4xl leading-none text-white">
            Your profile
          </p>
          <p className="text-base text-bt-muted">
            Sign in to save your family and see your own stats here.
          </p>
          {canSignIn && (
            <a
              href={`/api/auth/steam${back}`}
              onClick={onSteamSignIn}
              className={`flex min-h-12 items-center justify-center gap-2.5 bg-bt-red px-4 font-condensed text-lg font-bold text-bt-on-accent transition-colors hover:bg-bt-red-hover ${focus}`}
            >
              <LogIn className="h-5 w-5" />
              Sign in with Steam
            </a>
          )}
          {canSignIn && canUseDiscord && discordButton("Sign in with Discord")}
        </div>
      )}

      {stats ? (
        <SoloStatsBlock stats={stats} formatValue={formatValue} />
      ) : (
        user && (
          <p className="text-base text-bt-muted">
            {statsLoading
              ? "Loading your stats."
              : "Your stats show up here once you have a seat in the family you're looking at."}
          </p>
        )
      )}

      {user && canUseDiscord && (
        <section aria-label="Discord">
          {discordLink ? (
            <div className="flex min-h-12 items-center gap-3 bg-bt-elevated pl-4">
              <DiscordMark className="h-5 w-5 shrink-0 text-[#5865F2]" />
              <span className="min-w-0 flex-1 truncate text-base text-white">
                {discordLink.discordUsername
                  ? `Linked to @${discordLink.discordUsername}`
                  : "Discord linked"}
              </span>
              <button
                type="button"
                onClick={onUnlinkDiscord}
                disabled={unlinkingDiscord}
                className={`inline-flex min-h-12 cursor-pointer items-center gap-1.5 px-4 text-base text-bt-muted hover:text-white disabled:opacity-50 ${focus}`}
              >
                {unlinkingDiscord ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Unlink className="h-4 w-4" />
                )}
                Unlink
              </button>
            </div>
          ) : (
            discordButton("Link Discord")
          )}
        </section>
      )}

      <section aria-label="More" className="border-t border-bt-border">
        <Link href={wrappedHref} onClick={onLeave} className={row}>
          <Sparkles className="h-5 w-5 shrink-0 text-bt-muted" />
          2026 Wrapped
        </Link>
        <Link href="/titles" onClick={onLeave} className={row}>
          <Award className="h-5 w-5 shrink-0 text-bt-muted" />
          Titles
        </Link>
        {children}
        <details className="group border-b border-bt-border">
          <summary
            className={`flex min-h-12 cursor-pointer list-none items-center gap-3 font-condensed text-lg font-bold text-white hover:text-bt-red [&::-webkit-details-marker]:hidden ${focus}`}
          >
            <ChevronRight className="h-5 w-5 shrink-0 text-bt-muted transition-transform group-open:rotate-90" />
            Theme
          </summary>
          <div className="space-y-3 pb-4">
            <ThemeSwatchList />
            {onOpenThemes && (
              <button
                type="button"
                onClick={onOpenThemes}
                className={`min-h-11 cursor-pointer text-base text-white underline underline-offset-4 hover:text-bt-red ${focus}`}
              >
                See all themes
              </button>
            )}
          </div>
        </details>
        {user && (
          <button
            type="button"
            onClick={onSignOut}
            disabled={signingOut}
            className={`${row} cursor-pointer disabled:opacity-50`}
          >
            {signingOut ? (
              <Loader2 className="h-5 w-5 shrink-0 animate-spin text-bt-muted" />
            ) : (
              <LogOut className="h-5 w-5 shrink-0 text-bt-muted" />
            )}
            Sign out
          </button>
        )}
      </section>
    </div>
  );
}
