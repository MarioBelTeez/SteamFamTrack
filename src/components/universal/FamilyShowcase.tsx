"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Emblem } from "@/components/Emblem";
import { FairShareWall } from "@/components/FairShareWall";
import { ShelfItem } from "@/components/games/GameShelves";
import { FAMILIES_OPEN_DAY, familyPagePath, type FamilyPagePayload } from "@/lib/family-page";

const FOCUS =
  "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-bt-red";
const QUIET = `inline-flex min-h-11 cursor-pointer items-center font-condensed text-lg font-bold text-white underline decoration-bt-red decoration-2 underline-offset-4 transition-colors hover:text-bt-red ${FOCUS}`;
/** Games shown at first, and added by each "Show more". */
const PART = 60;

const money = (value: number) =>
  value >= 100 || Number.isInteger(value)
    ? `$${Math.round(value).toLocaleString("en-US")}`
    : `$${value.toFixed(2)}`;

const gapText = (delta: number) =>
  Math.abs(delta) < 0.005 ? "Even" : `${money(Math.abs(delta))} ${delta < 0 ? "short" : "over"}`;

function Library({ page }: { page: FamilyPagePayload }) {
  const [search, setSearch] = useState("");
  const [parts, setParts] = useState(1);
  const faces = useMemo(() => new Map(page.members.map((m) => [m.id, m.avatarUrl])), [page.members]);
  const games = useMemo(
    () =>
      page.games.map((g) => ({
        cover: g.cover,
        game: {
          appid: g.appid,
          name: g.name,
          headerImage: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${g.appid}/header.jpg`,
          entry: {
            ownerIds: g.owners.map(String),
            ownerNames: g.owners.map((i) => page.members[i]?.name ?? ""),
          },
        },
      })),
    [page]
  );
  const wanted = search.trim().toLowerCase();
  const found = wanted ? games.filter((g) => g.game.name.toLowerCase().includes(wanted)) : games;
  return (
    <section aria-labelledby="library" className="mt-16 max-lg:mt-12">
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4 border-b-4 border-bt-red pb-4">
        <h2
          id="library"
          className="min-w-0 origin-bottom-left -rotate-1 font-display text-[clamp(2.75rem,5vw,5.5rem)] leading-[0.9] text-white"
        >
          {page.gameCount.toLocaleString("en-US")} games worth {money(page.worth)}
        </h2>
        <input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setParts(1);
          }}
          aria-label="Find a game in this library"
          placeholder="Find a game"
          className="min-h-12 w-full border-2 border-bt-border bg-bt-surface px-4 font-sans text-lg text-white placeholder:text-bt-muted focus:border-bt-red focus:outline-none sm:w-80"
        />
      </div>
      {found.length === 0 ? (
        <p className="mt-8 font-sans text-lg text-white">Nobody here has a game with that name.</p>
      ) : (
        <ul className="mt-8 flex flex-wrap gap-x-3 gap-y-7 max-lg:gap-x-2">
          {found.slice(0, parts * PART).map(({ game, cover }) => (
            <ShelfItem key={game.appid} game={game} label={game.name} cover={cover} faces={faces} />
          ))}
        </ul>
      )}
      {parts * PART < found.length && (
        <button
          type="button"
          onClick={() => setParts((n) => n + 1)}
          className={`mt-10 inline-flex min-h-12 cursor-pointer items-center border-2 border-bt-ink px-6 font-condensed text-xl font-bold text-white transition-colors hover:border-bt-red hover:text-bt-red ${FOCUS}`}
        >
          Show more
        </button>
      )}
      <p className="mt-8 font-sans text-base text-bt-muted">
        Adult-only games and ones that left the Steam store aren&apos;t listed.
      </p>
    </section>
  );
}

/** A family as visitors see it: who is in it, who carries it, and what they can play. */
export function FamilyShowcase({ slug }: { slug: string }) {
  const [page, setPage] = useState<FamilyPagePayload | "private" | "failed" | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const res = await fetch(`/api/leaderboards/families/${encodeURIComponent(slug)}`, { signal });
        const body = res.ok ? ((await res.json()) as FamilyPagePayload) : null;
        if (signal?.aborted) return;
        // A link from before a rename: show today's.
        if (body && body.slug !== slug) window.history.replaceState(null, "", familyPagePath(body.slug));
        setPage(body ?? (res.status === 404 ? "private" : "failed"));
      } catch {
        if (!signal?.aborted) setPage("failed");
      }
    },
    [slug]
  );

  useEffect(() => {
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- set only after the answer
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const family = page !== null && typeof page === "object" ? page : null;
  const wall = useMemo(
    () =>
      family && {
        members: family.members.map((m) => ({
          memberId: m.id,
          name: m.name,
          avatarUrl: m.avatarUrl,
          totalRawValue: m.value,
          sharePercent: m.sharePercent,
        })),
        fairness: new Map(
          family.members.map((m) => [m.id, { deltaFromAverageValue: m.delta, isUpNext: m.buysNext }])
        ),
      },
    [family]
  );

  return (
    <div className="pb-20 pt-5 max-lg:pt-3">
      <Link href="/leaderboards/families" className={QUIET}>
        All families
      </Link>

      {page === null && (
        <p role="status" className="mt-8 font-sans text-lg text-bt-muted">
          Loading the family. The first time can take a few seconds.
        </p>
      )}
      {page === "private" && (
        <>
          <h1 className="mt-8 origin-left -rotate-2 font-display text-[clamp(3rem,7vw,8rem)] leading-[0.88] text-white">
            This family is private
          </h1>
          <p className="mt-8 max-w-[60ch] font-sans text-lg text-bt-muted">
            Only the people in it can open this page. If that&apos;s you, sign in with Steam first.
          </p>
        </>
      )}
      {page === "failed" && (
        <div className="mt-8 border-l-4 border-bt-red bg-bt-surface px-6 py-5 font-sans text-lg text-white">
          <h1>The family didn&apos;t load.</h1>
          <button
            type="button"
            onClick={() => {
              setPage(null);
              void load();
            }}
            className={QUIET}
          >
            Try again
          </button>
        </div>
      )}

      {family && wall && (
        <>
          <div className="mb-9 mt-8 flex items-center gap-4 max-lg:mb-7 max-lg:mt-5 lg:gap-7">
            {family.emblem && (
              <Emblem emblem={family.emblem} className="h-32 w-auto shrink-0 lg:h-[clamp(11rem,16vw,17rem)]" />
            )}
            <h1 className="min-w-0 origin-left -rotate-2 text-balance break-words font-display text-[clamp(3rem,7vw,8rem)] leading-[0.88] text-white">
              {family.name}
            </h1>
          </div>
          {family.mine && family.state !== "open" && (
            <p className="mb-8 max-w-[70ch] border-l-4 border-bt-red bg-bt-surface px-6 py-4 font-sans text-lg text-white">
              {family.state === "soon"
                ? `Only your family can see this page until ${FAMILIES_OPEN_DAY}. After that anyone can.`
                : "Only your family can see this page."}{" "}
              The owner can change that in Manage family.
            </p>
          )}
          {family.members.length === 0 ? (
            <p className="font-sans text-lg text-white">Nobody in this family shows their games.</p>
          ) : (
            <>
              <FairShareWall
                members={wall.members}
                fairness={wall.fairness}
                average={family.average}
                onSelect={(id) => {
                  const url = family.members.find((m) => m.id === id)?.profileUrl;
                  if (url) window.open(url, "_blank", "noopener,noreferrer");
                }}
                shortMoney={money}
                gapText={gapText}
              />
              <p className="mt-3 font-sans text-base text-bt-muted">
                In US store prices. Click someone to open their Steam profile.
              </p>
              <Library page={family} />
            </>
          )}
        </>
      )}
    </div>
  );
}
