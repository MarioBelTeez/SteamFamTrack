"use client";

import { memo, useEffect, useMemo, useState } from "react";
import { MemberFace } from "@/components/FairShareWall";
import type { StoreFacts, Studio } from "@/lib/collections";
import { activityImageUrl, isDiscordActivityEnvironment } from "@/lib/discord-activity";
import type { CatalogEntry, GameInfo } from "@/lib/types";

const CHUNK = 100;

/** Studio, series and cover of every game. Null while loading; "failed" when Steam is away. */
export function useStoreFacts(
  appids: readonly number[],
  enabled: boolean
): Map<number, StoreFacts> | "failed" | null {
  // Sorted, so the same family always asks for the same lists and the server can reuse answers.
  const key = useMemo(() => [...appids].sort((a, b) => a - b).join(","), [appids]);
  const [state, setState] = useState<{
    key: string;
    facts: Map<number, StoreFacts> | "failed";
  } | null>(null);

  useEffect(() => {
    if (!enabled || !key) return;
    const controller = new AbortController();
    const ids = key.split(",");
    const chunks = Array.from({ length: Math.ceil(ids.length / CHUNK) }, (_, i) =>
      ids.slice(i * CHUNK, (i + 1) * CHUNK)
    );
    void Promise.all(
      chunks.map(async (chunk) => {
        try {
          const res = await fetch(`/api/steam/collections?ids=${chunk.join(",")}`, {
            signal: controller.signal,
          });
          return res.ok ? (((await res.json()) as { games?: StoreFacts[] }).games ?? []) : [];
        } catch {
          return [];
        }
      })
    ).then((parts) => {
      if (controller.signal.aborted) return;
      const all = parts.flat();
      setState({
        key,
        facts: all.length > 0 ? new Map(all.map((f) => [f.appid, f])) : "failed",
      });
    });
    return () => controller.abort();
  }, [enabled, key]);

  return state?.key === key ? state.facts : null;
}

/** A game with its owners along, so the grouping can carry both. */
export type ShelfGame = GameInfo & { entry: CatalogEntry };

/** A game's box. Falls back to the wide store picture when Steam has no box for it. */
export function GameCover({
  headerImage,
  cover,
  className = "",
}: {
  headerImage: string;
  cover: string;
  className?: string;
}) {
  const [inActivity] = useState(isDiscordActivityEnvironment);
  const [failed, setFailed] = useState(!cover);
  const src = failed ? headerImage : cover;
  return (
    <span
      className={`block aspect-[2/3] overflow-hidden bg-bt-elevated ${className}`}
    >
      {src && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={activityImageUrl(src, inActivity)}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      )}
    </span>
  );
}

/** What one box on a shelf needs to know about its game. */
interface ShelfItemGame extends Pick<GameInfo, "appid" | "name" | "headerImage"> {
  entry: Pick<CatalogEntry, "ownerIds" | "ownerNames">;
}

export const ShelfItem = memo(function ShelfItem({
  game,
  label,
  cover,
  faces,
}: {
  game: ShelfItemGame;
  label: string;
  cover: string;
  faces: Map<string, string>;
}) {
  const { ownerIds, ownerNames } = game.entry;
  return (
    <li className="w-[6.6rem] min-w-0 lg:w-40 2xl:w-44">
      <a
        href={`https://store.steampowered.com/app/${game.appid}`}
        target="_blank"
        rel="noopener noreferrer"
        title={`Open ${game.name} on Steam`}
        className="group block focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red"
      >
        <GameCover
          key={cover}
          headerImage={game.headerImage}
          cover={cover}
          className="w-full transition-[translate,box-shadow] duration-200 group-hover:-translate-x-1 group-hover:-translate-y-1 group-hover:shadow-[8px_8px_0_var(--bt-red)]"
        />
        <span className="sr-only">{game.name}</span>
        <span
          aria-hidden="true"
          className="mt-2 line-clamp-2 break-words font-condensed text-lg font-bold leading-tight text-white"
        >
          {label}
        </span>
      </a>
      <p className="mt-1.5 flex flex-wrap gap-1" title={ownerNames.join(", ")}>
        <span className="sr-only">Owned by {ownerNames.join(", ")}</span>
        {ownerIds.map((id, i) => (
          <MemberFace
            key={id}
            name={ownerNames[i] ?? ""}
            avatarUrl={faces.get(id) ?? ""}
            className="h-7 w-7 text-sm"
          />
        ))}
      </p>
    </li>
  );
});

/** A studio's games on a shelf: each series under its own tag, then the ones that stand alone. */
export function GameShelves({
  studios,
  facts,
  faces,
  formatTotal,
}: {
  studios: Studio<ShelfGame>[];
  facts: Map<number, StoreFacts>;
  faces: Map<string, string>;
  formatTotal: (value: number) => string;
}) {
  // Two small studios in a row share a line. One without a partner gets the line to itself, so
  // the order never changes and no gap is left.
  const half = new Set<number>();
  const small = (s: Studio<ShelfGame> | undefined) =>
    Boolean(s?.name) && (s?.series.reduce((n, x) => n + x.games.length, 0) ?? 0) <= 3;
  for (let i = 0; i < studios.length - 1; i += 1) {
    if (small(studios[i]) && small(studios[i + 1])) {
      half.add(i).add(i + 1);
      i += 1;
    }
  }

  return (
    <div className="grid grid-cols-1 gap-x-14 gap-y-16 pt-4 xl:grid-cols-2 max-lg:gap-y-14">
      {studios.map((studio, i) => {
        const games = studio.series.flatMap((s) => s.games);
        const worth = games.reduce((sum, g) => sum + g.game.rawPrice, 0);
        const hasTags = studio.series.some((s) => s.name);
        const title = studio.name ?? "One game each";
        const wide = !half.has(i);
        return (
          <section key={title} aria-label={title} className={`min-w-0 ${wide ? "xl:col-span-2" : ""}`}>
            <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2 border-b-4 border-bt-red pb-3">
              <h4 className={`min-w-0 origin-bottom-left -rotate-1 break-words font-display leading-[0.9] text-white ${
                  wide ? "text-[clamp(2.75rem,4.6vw,5.5rem)]" : "text-[clamp(2.75rem,3.2vw,4rem)]"
                }`}>
                {title}
              </h4>
              <p className="font-sans text-lg tabular-nums text-bt-muted">
                {games.length} {games.length === 1 ? "game" : "games"}, {formatTotal(worth)}
              </p>
            </div>
            <div className="mt-6 flex flex-wrap items-start gap-x-10 gap-y-9 max-lg:gap-x-2 max-lg:gap-y-7">
              {studio.series.map((s) => (
                <div
                  key={s.games[0].game.appid}
                  className={s.name ? "min-w-0 max-lg:w-full" : hasTags ? "lg:pt-12" : undefined}
                >
                  {s.name && (
                    <h5 className="mb-3 inline-flex min-h-9 max-w-full items-center bg-bt-elevated px-5 py-1 font-condensed text-xl font-bold leading-tight text-white [clip-path:polygon(10px_0,100%_0,calc(100%_-_10px)_100%,0_100%)]">
                      {s.name}
                    </h5>
                  )}
                  <ul className="flex flex-wrap gap-x-3 gap-y-6 max-lg:gap-x-2">
                    {s.games.map(({ game, label }) => (
                      <ShelfItem
                        key={game.appid}
                        game={game}
                        label={label}
                        cover={facts.get(game.appid)?.cover ?? ""}
                        faces={faces}
                      />
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
