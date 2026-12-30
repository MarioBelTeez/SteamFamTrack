"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { GamePiles } from "@/components/home/GamePiles";
import { WheelTeaser } from "@/components/home/WheelTeaser";
import { SteamFamilyFaq } from "@/components/SteamFamilyFaq";
import { Strip } from "@/components/universal/TitleFight";
import { DISCORD_BOT_INSTALL_URL } from "@/lib/community-links";
import { homeStatItems, type HomeStats, type LfgTeaser } from "@/lib/home-stats";
import { countryName } from "@/lib/lfg";
import { SAMPLE_FAMILY } from "@/lib/sample-family";
import type { LeaderboardsPayload } from "@/lib/universal-board";

const FOCUS =
  "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-bt-red";
const LINK = `inline-flex min-h-11 items-center font-condensed text-2xl font-bold text-white underline decoration-bt-red decoration-[3px] underline-offset-[6px] hover:text-bt-red ${FOCUS}`;
const TITLE =
  "origin-left -rotate-2 text-balance font-display text-[clamp(3.25rem,7vw,8.5rem)] leading-[0.88] text-white";
/** Edge to edge, also on screens wider than the page. */
const BLEED = "mx-[calc(50%_-_50vw)] w-screen";

function useJson<T>(url: string): T | null {
  const [data, setData] = useState<T | null>(null);
  useEffect(() => {
    let alive = true;
    fetch(url)
      .then((res) => (res.ok ? (res.json() as Promise<T>) : null))
      .then((body) => {
        if (alive && body) setData(body);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [url]);
  return data;
}

function Hero({ signedIn, onTrack }: { signedIn: boolean; onTrack: (links: string) => void }) {
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    onTrack(String(new FormData(e.currentTarget).get("profile") ?? ""));
  };
  return (
    <section
      className={`sft-piles relative isolate -mt-6 overflow-hidden bg-[var(--bt-red)] text-[var(--bt-on-accent)] lg:-mt-8 ${BLEED}`}
    >
      <span className="absolute inset-0 -z-10 bg-[#08060a] [clip-path:polygon(0_90%,100%_80%,100%_100%,0_100%)]" />
      <div className="relative z-10 px-4 pt-7 sm:px-6 md:absolute md:right-0 md:top-0 md:pt-[5svh] lg:px-8">
        <h1 className="origin-top-right -rotate-3 font-display text-[clamp(3.9rem,19.5vw,7rem)] leading-[0.86] md:text-right md:text-[min(10vw,17svh)] md:[@media(max-height:760px)]:text-[min(10vw,14.5svh)]">
          <span className="block">Who&apos;s carrying</span>{" "}
          <span className="block">your Steam family?</span>
        </h1>
        {/* A plain form, so it also works before the page's script has loaded. */}
        <form
          action="/"
          onSubmit={submit}
          className="mt-6 flex h-16 -rotate-1 shadow-[7px_7px_0_#08060a] md:ml-auto md:mt-[3.5svh] md:w-[min(42vw,46rem)]"
        >
          <input type="hidden" name="start" value="track" />
          <input
            type="text"
            name="profile"
            aria-label="Your Steam profile link"
            placeholder="Your Steam link"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            className="min-w-0 flex-1 bg-[#f6f2f3] px-4 text-base text-[#08060a] placeholder:text-[#5a4d52] focus:outline-4 focus:-outline-offset-4 focus:outline-[#08060a] md:px-5 md:text-lg"
          />
          <button
            type="submit"
            className="shrink-0 cursor-pointer bg-[#08060a] px-4 font-condensed text-xl font-bold text-[#f6f2f3] transition-colors hover:bg-[#2a2024] focus-visible:outline-4 focus-visible:-outline-offset-8 focus-visible:outline-[#f6f2f3] md:px-7 md:text-2xl"
          >
            Show my family
          </button>
        </form>
        <p className="mt-4 text-base font-semibold md:ml-auto md:max-w-[min(42vw,46rem)] md:text-right xl:text-lg md:[@media(max-height:760px)]:mt-3 md:[@media(max-height:760px)]:text-base">
          Free, nothing to install. These piles are our own family&apos;s real games.
          {!signedIn && (
            <>
              {" "}
              Or sign in with{" "}
              <a href="/api/auth/steam?returnTo=%2F" className="underline underline-offset-4">
                Steam
              </a>{" "}
              or{" "}
              <a href="/api/auth/discord?returnTo=%2F" className="underline underline-offset-4">
                Discord
              </a>
              .
            </>
          )}
        </p>
      </div>
      <div className="px-4 pb-5 max-md:mt-6 sm:px-6 md:absolute md:inset-x-0 md:bottom-0 lg:px-8">
        <GamePiles />
      </div>
    </section>
  );
}

/** Games from the same family, with who really owns them. Numbers are places in SAMPLE_FAMILY. */
const SHELF: { appid: number; name: string; owners: number[] }[] = [
  { appid: 1966720, name: "Lethal Company", owners: [0, 1, 2, 3, 4, 5] },
  { appid: 413150, name: "Stardew Valley", owners: [0, 2] },
  { appid: 1172620, name: "Sea of Thieves", owners: [0, 1, 2, 3] },
  { appid: 1145360, name: "Hades", owners: [1] },
  { appid: 739630, name: "Phasmophobia", owners: [1, 2, 3, 4, 5] },
  { appid: 1245620, name: "ELDEN RING", owners: [0] },
  { appid: 105600, name: "Terraria", owners: [0, 3, 4] },
  { appid: 945360, name: "Among Us", owners: [1, 2, 3] },
];

function Shelf() {
  return (
    <section className="pt-20 lg:pt-28">
      <h2 className={TITLE}>Six libraries, one shelf</h2>
      <p className="mt-6 max-w-[52ch] text-lg text-bt-muted">
        Search every game your family can share and see who owns it. We also show when each locked
        seat opens again, since Steam holds one for a year.
      </p>
      <ul
        className={`mt-9 flex gap-3 overflow-x-auto px-4 pb-3 sm:px-6 lg:px-8 ${BLEED}`}
        tabIndex={0}
        aria-label="Some of our family's games and who owns them"
      >
        {SHELF.map(({ appid, name, owners }) => (
          <li key={appid} className="w-[clamp(8.5rem,14vw,19rem)] shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appid}/library_600x900.jpg`}
              alt={name}
              width={300}
              height={450}
              loading="lazy"
              className="aspect-[2/3] w-full object-cover"
            />
            <span className="mt-2 flex gap-1">
              <span className="sr-only">Owned by</span>
              {owners.map((o) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={o}
                  src={SAMPLE_FAMILY[o].avatar}
                  alt={SAMPLE_FAMILY[o].name}
                  width={36}
                  height={36}
                  loading="lazy"
                  className="aspect-square h-auto w-9 min-w-0 object-cover"
                />
              ))}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The real top three families, once there are enough of them to compare. */
function Rivals() {
  const boards = useJson<LeaderboardsPayload>("/api/leaderboards");
  const top = boards?.ready ? boards.families.entries.slice(0, 3) : [];
  return (
    <section className="pt-20 lg:pt-28">
      <h2 className={TITLE}>Then beat the other families</h2>
      {top.length === 3 && (
        <ol className="mt-9 space-y-2.5">
          {top.map((entry) => (
            <Strip
              key={entry.key}
              entry={entry}
              metric="value"
              width={top[0].value > 0 ? Math.max(40, (entry.value / top[0].value) * 100) : 100}
              mineLabel="yours"
            />
          ))}
        </ol>
      )}
      <div className="mt-6 flex flex-wrap gap-x-10 gap-y-2">
        <Link href="/leaderboards" className={LINK}>
          See the leaderboards
        </Link>
        <Link href="/wrapped" className={LINK}>
          Make your family&apos;s 2026 Wrapped
        </Link>
      </div>
    </section>
  );
}

const SEEKING_LABEL: Record<string, string> = {
  join_family: "wants to join a family",
  start_family: "wants to start a family",
  either: "wants to join or start",
};

function teaserText(t: LfgTeaser): string {
  if (t.kind === "family") {
    const seats = t.openSeats ?? 0;
    return `family with ${seats} open seat${seats === 1 ? "" : "s"}`;
  }
  return SEEKING_LABEL[t.seeking ?? ""] ?? "looking for a family";
}

function FindFamily() {
  const stats = useJson<HomeStats>("/api/stats/home");
  const numbers = homeStatItems(stats, countryName)
    .map(({ value, label }) => `${value.toLocaleString("en-US")} ${label}`)
    .join(", ");
  return (
    <section className="min-w-0">
      <h2 className={TITLE}>No family yet?</h2>
      <p className="mt-6 max-w-[48ch] text-lg text-bt-muted">
        Find people from your country with an open seat, or fill yours.
        {numbers && ` Right now: ${numbers}.`}
      </p>
      <ul className="mt-5">
        {(stats?.lfgTeasers ?? []).map((t, i) => (
          <li key={i} className="border-b-[3px] border-bt-border">
            <Link
              href="/lfg"
              className={`flex min-h-16 items-center justify-between gap-4 font-condensed text-xl font-bold leading-tight text-white hover:text-bt-red lg:text-2xl ${FOCUS}`}
            >
              <span>
                {countryName(t.country)}, {teaserText(t)}
              </span>
              {t.gamesOwned > 0 && (
                <span className="shrink-0 text-bt-muted">
                  {t.gamesOwned.toLocaleString("en-US")} games
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
      <Link href="/lfg" className={`mt-5 ${LINK}`}>
        Find a family
      </Link>
    </section>
  );
}

export function StartScreen({
  signedIn,
  onTrack,
}: {
  signedIn: boolean;
  /** Opens the setup page with whatever was pasted, which may be nothing. */
  onTrack: (links: string) => void;
}) {
  return (
    <div className="w-full font-sans text-base">
      <Hero signedIn={signedIn} onTrack={onTrack} />
      <div className={BLEED}>
        <WheelTeaser />
      </div>
      <Shelf />
      <Rivals />
      <div className="grid items-start gap-x-20 gap-y-16 pt-20 lg:grid-cols-[1.15fr_1fr] lg:pt-28">
        <FindFamily />
        <section className="bg-bt-elevated px-6 pb-10 pt-12 [clip-path:polygon(0_0,100%_22px,100%_100%,0_100%)] lg:px-10 lg:pb-12 lg:pt-16">
          <h2 className="origin-left -rotate-2 text-balance font-display text-[clamp(2.75rem,5vw,6rem)] leading-[0.88] text-white">
            Spin it in your Discord call
          </h2>
          <p className="mt-6 max-w-[42ch] text-lg text-bt-muted">
            Open SteamFT in a voice channel and everyone watches the same wheel land. The bot also
            answers who is ahead, when seats open and who owns a game.
          </p>
          <a
            href={DISCORD_BOT_INSTALL_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-7 inline-flex min-h-14 items-center bg-bt-ink px-9 font-condensed text-2xl font-bold text-bt-bg transition-colors [clip-path:polygon(12px_0,100%_0,calc(100%_-_12px)_100%,0_100%)] hover:bg-[var(--bt-red)] hover:text-[var(--bt-on-accent)] focus-visible:outline-4 focus-visible:-outline-offset-8 focus-visible:outline-bt-red"
          >
            Add to Discord
          </a>
        </section>
      </div>
      <SteamFamilyFaq />
    </div>
  );
}
