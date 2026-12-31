"use client";

import { X } from "lucide-react";
import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from "react";
import { confirmAction } from "@/components/ConfirmDialog";
import { Emblem } from "@/components/Emblem";
import {
  cleanTag,
  EMBLEM_COLORS,
  EMBLEM_FRAMES,
  EMBLEM_SHAPES,
  EMBLEM_STYLES,
  EMBLEM_TOPS,
  firstEmblem,
  keepInPicture,
  randomEmblem,
  startPlace,
  TAG_LENGTH,
  ZOOM,
  type Emblem as EmblemParts,
} from "@/lib/emblem";
import type { FamilyPageGame, FamilyPagePayload } from "@/lib/family-page";

const FOCUS =
  "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-bt-ink";
const BUTTON = `inline-flex min-h-12 cursor-pointer items-center justify-center px-5 font-condensed text-xl font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS}`;
const QUIET = `${BUTTON} border-2 border-bt-ink text-white hover:border-bt-red hover:text-bt-red`;
const FIELD =
  "min-h-12 w-full border-2 border-bt-border bg-bt-surface px-4 font-sans text-lg text-white placeholder:text-bt-muted focus:border-bt-red focus:outline-none sm:w-80";
const PART = 24;
/** Height of the drawing's own units, see Emblem. */
const DRAWN_HEIGHT = 306;

const tile = (on: boolean) =>
  `cursor-pointer border-2 transition-colors ${FOCUS} ${
    on ? "border-bt-red bg-bt-elevated" : "border-bt-border bg-bt-surface hover:border-bt-ink"
  }`;

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-9 first:mt-0">
      <h3 className="font-display text-4xl leading-none text-white">{title}</h3>
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** The same emblem with one part swapped, for each choice there is. */
function Choices<K extends "shape" | "frame" | "style" | "top">({
  part,
  options,
  emblem,
  onPick,
}: {
  part: K;
  options: readonly EmblemParts[K][];
  emblem: EmblemParts;
  onPick: (value: EmblemParts[K]) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={emblem[part] === option}
          onClick={() => onPick(option)}
          className={`${tile(emblem[part] === option)} flex min-w-[5.5rem] flex-col items-center px-2 pb-2 pt-1 font-condensed text-lg font-bold text-white`}
        >
          <Emblem
            emblem={{ ...emblem, tag: "", ...(part === "top" ? {} : { top: "None" }), [part]: option }}
            className="h-[4.5rem] w-auto"
          />
          {option}
        </button>
      ))}
    </div>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="flex items-center gap-3 font-condensed text-lg font-bold text-white">
      <span className="w-28 shrink-0">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={0.01}
        value={value}
        disabled={min >= max}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-11 w-56 min-w-0 accent-bt-red"
      />
    </label>
  );
}

function Workbench({
  slug,
  familyName,
  games,
  saved,
  onSaved,
  onDraft,
}: {
  slug: string;
  familyName: string;
  games: FamilyPageGame[];
  saved: EmblemParts | null;
  onSaved: (emblem: EmblemParts | null) => void;
  onDraft: (changed: boolean) => void;
}) {
  const [draft, setDraft] = useState<EmblemParts>(() => saved ?? firstEmblem(games[0], familyName));
  const [tag, setTag] = useState(draft.tag);
  const [search, setSearch] = useState("");
  const [parts, setParts] = useState(1);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const stage = useRef<HTMLDivElement | null>(null);
  const grip = useRef<{ x: number; y: number } | null>(null);
  // The big one answers at once; the many small ones may follow a moment later.
  const calm = useDeferredValue(draft);

  const change = (part: Partial<EmblemParts>) => {
    setDraft((d) => {
      const next = { ...d, ...part };
      return { ...next, ...keepInPicture(next) };
    });
    setMessage("");
    onDraft(true);
  };

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    // React's own wheel listener can't stop the page from scrolling.
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setDraft((d) => ({ ...d, ...keepInPicture({ ...d, zoom: d.zoom * (e.deltaY > 0 ? 1.06 : 0.94) }) }));
      onDraft(true);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [onDraft]);

  const drag = (e: PointerEvent<HTMLDivElement>) => {
    const from = grip.current;
    if (!from) return;
    const unit = DRAWN_HEIGHT / e.currentTarget.getBoundingClientRect().height;
    const dx = (e.clientX - from.x) * unit;
    const dy = (e.clientY - from.y) * unit;
    grip.current = { x: e.clientX, y: e.clientY };
    setDraft((d) => {
      const width = 180 / d.zoom;
      return { ...d, ...keepInPicture({ zoom: d.zoom, x: d.x - dx / width, y: d.y - dy / (width * 1.5) }) };
    });
    onDraft(true);
  };
  const letGo = () => {
    grip.current = null;
  };

  const send = async (method: "PUT" | "DELETE") => {
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch(`/api/families/${encodeURIComponent(slug)}/emblem`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: method === "PUT" ? JSON.stringify(draft) : undefined,
      });
      const data = (await res.json().catch(() => ({}))) as { emblem?: EmblemParts | null; error?: string };
      if (res.ok) {
        onDraft(false);
        onSaved(data.emblem ?? null);
        return;
      }
      setMessage(data.error ?? "That didn't save. Try again.");
    } catch {
      setMessage("That didn't save. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    const sure = await confirmAction({
      title: "Remove the emblem?",
      body: "Your family will show without one. You can make a new one any time.",
      confirmLabel: "Remove emblem",
    });
    if (sure) await send("DELETE");
  };

  const wanted = search.trim().toLowerCase();
  const found = useMemo(
    () => (wanted ? games.filter((g) => g.name.toLowerCase().includes(wanted)) : games),
    [games, wanted]
  );
  const width = 180 / draft.zoom;
  const edgeX = 90 / width;

  return (
    <div className="grid gap-x-14 lg:grid-cols-[minmax(22rem,2fr)_3fr]">
      <div className="sticky top-0 z-10 self-start bg-bt-bg pb-4 max-lg:border-b-2 max-lg:border-bt-border lg:top-6">
        <div
          ref={stage}
          onPointerDown={(e) => {
            grip.current = { x: e.clientX, y: e.clientY };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={drag}
          onPointerUp={letGo}
          onPointerCancel={letGo}
          className="mx-auto w-fit cursor-grab touch-none select-none active:cursor-grabbing"
        >
          <Emblem emblem={draft} className="pointer-events-none h-[30vh] w-auto lg:h-[52vh]" />
        </div>
        <p className="mt-2 text-center font-sans text-base text-bt-muted max-lg:hidden">
          Drag the picture to move it, scroll on it to zoom.
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => void send("PUT")}
            className={`${BUTTON} bg-bt-red text-bt-on-accent hover:bg-bt-red-hover`}
          >
            {busy ? "Saving" : "Save emblem"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => change(randomEmblem(games, draft.tag))}
            className={QUIET}
          >
            Surprise me
          </button>
          {saved && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void remove()}
              className={`${BUTTON} text-white underline decoration-bt-red decoration-2 underline-offset-4 hover:text-bt-red max-lg:hidden`}
            >
              Remove it
            </button>
          )}
        </div>
        <p role="status" className="mt-3 text-center font-sans text-lg text-white empty:hidden">
          {message}
        </p>
        <div className="mt-6 flex items-center justify-center gap-4 max-lg:hidden">
          <Emblem emblem={draft} className="h-24 w-auto shrink-0" />
          <span className="min-w-0 origin-left -rotate-2 truncate font-display text-6xl leading-none text-white">
            {familyName}
          </span>
        </div>
      </div>

      <div className="pb-10 max-lg:pt-6">
        <Part title="Shape">
          <Choices part="shape" options={EMBLEM_SHAPES} emblem={calm} onPick={(shape) => change({ shape })} />
        </Part>
        <Part title="Picture">
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setParts(1);
            }}
            placeholder="Find one of your games"
            aria-label="Find one of your games"
            className={FIELD}
          />
          {found.length === 0 ? (
            <p className="mt-4 font-sans text-lg text-white">Nobody in your family has a game with that name.</p>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              {found.slice(0, parts * PART).map((g) => (
                <button
                  key={g.appid}
                  type="button"
                  aria-pressed={draft.appid === g.appid}
                  onClick={() => change({ appid: g.appid, cover: g.cover, ...startPlace(g.appid) })}
                  className={tile(draft.appid === g.appid)}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={g.cover} alt={g.name} loading="lazy" className="block h-[6.75rem] w-[4.5rem] object-cover" />
                </button>
              ))}
            </div>
          )}
          {parts * PART < found.length && (
            <button type="button" onClick={() => setParts((n) => n + 1)} className={`${QUIET} mt-3`}>
              Show more
            </button>
          )}
          <div className="mt-3">
            <Slider
              label="Zoom"
              min={-ZOOM.max}
              max={-ZOOM.min}
              value={-draft.zoom}
              onChange={(v) => change({ zoom: -v })}
            />
            <Slider
              label="Left and right"
              min={edgeX}
              max={1 - edgeX}
              value={draft.x}
              onChange={(x) => change({ x })}
            />
            <Slider
              label="Up and down"
              min={96 / (width * 1.5)}
              max={1 - 106 / (width * 1.5)}
              value={draft.y}
              onChange={(y) => change({ y })}
            />
          </div>
        </Part>
        <Part title="Picture style">
          <Choices part="style" options={EMBLEM_STYLES} emblem={calm} onPick={(style) => change({ style })} />
        </Part>
        <Part title="Colour">
          <div className="flex flex-wrap gap-3">
            {EMBLEM_COLORS.map(({ name, hex }) => (
              <button
                key={hex}
                type="button"
                aria-label={name}
                aria-pressed={draft.color === hex}
                onClick={() => change({ color: hex })}
                style={{ backgroundColor: hex }}
                className={`h-12 w-12 cursor-pointer border-4 ${FOCUS} ${
                  draft.color === hex ? "border-bt-bg outline-3 outline-bt-ink" : "border-transparent"
                }`}
              />
            ))}
          </div>
        </Part>
        <Part title="Frame">
          <Choices part="frame" options={EMBLEM_FRAMES} emblem={calm} onPick={(frame) => change({ frame })} />
        </Part>
        <Part title="On top">
          <Choices part="top" options={EMBLEM_TOPS} emblem={calm} onPick={(top) => change({ top })} />
        </Part>
        <Part title="Tag">
          <input
            value={tag}
            onChange={(e) => {
              setTag(e.target.value);
              change({ tag: cleanTag(e.target.value) });
            }}
            onBlur={() => setTag(draft.tag)}
            maxLength={TAG_LENGTH * 2}
            placeholder={`Up to ${TAG_LENGTH} letters`}
            aria-label={`Tag, up to ${TAG_LENGTH} letters or numbers`}
            className={FIELD}
          />
        </Part>
        {saved && (
          <button type="button" disabled={busy} onClick={() => void remove()} className={`${QUIET} mt-9 lg:hidden`}>
            Remove emblem
          </button>
        )}
      </div>
    </div>
  );
}

/** Full screen, over whatever is open. For the family's owner. */
export default function EmblemMaker({
  slug,
  familyName,
  onSaved,
  onClose,
}: {
  slug: string;
  familyName: string;
  onSaved: (emblem: EmblemParts | null) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement | null>(null);
  const changed = useRef(false);
  const [tries, setTries] = useState(0);
  const [page, setPage] = useState<FamilyPagePayload | "failed" | null>(null);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (!el.open) el.showModal();
    // Escape closes this, not the sheet underneath, which listens on the document.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") e.stopPropagation();
    };
    el.addEventListener("keydown", onKey);
    return () => el.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/leaderboards/families/${encodeURIComponent(slug)}`, { signal: controller.signal })
      .then(async (res) => setPage(res.ok ? ((await res.json()) as FamilyPagePayload) : "failed"))
      .catch(() => {
        if (!controller.signal.aborted) setPage("failed");
      });
    return () => controller.abort();
  }, [slug, tries]);

  const close = async () => {
    const leave =
      !changed.current ||
      (await confirmAction({
        title: "Leave without saving?",
        body: "Your changes to the emblem will be lost.",
        confirmLabel: "Leave",
        cancelLabel: "Keep editing",
      }));
    if (leave) onClose();
  };

  const loaded = page !== null && page !== "failed" ? page : null;
  const games = useMemo(
    () => (loaded?.games ?? []).filter((g) => g.cover).sort((a, b) => b.owners.length - a.owners.length),
    [loaded]
  );

  return (
    <dialog
      ref={dialog}
      aria-labelledby="emblem-title"
      onCancel={(e) => {
        e.preventDefault();
        // React would pass it on to the drawer this was opened from, which would close too.
        e.stopPropagation();
        void close();
      }}
      className="m-0 h-dvh max-h-none w-screen max-w-none overflow-y-auto overscroll-contain bg-bt-bg px-4 text-white sm:px-6 lg:px-10"
    >
      <div className="mx-auto max-w-[110rem]">
        <div className="flex items-center justify-between py-4">
          <h2 id="emblem-title" className="font-display text-5xl leading-none text-white lg:text-6xl">
            Your family&apos;s emblem
          </h2>
          <button
            type="button"
            onClick={() => void close()}
            aria-label="Close"
            className={`inline-flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center text-white hover:text-bt-red ${FOCUS}`}
          >
            <X className="h-7 w-7" aria-hidden="true" />
          </button>
        </div>
        {page === null && (
          <p role="status" className="py-10 font-sans text-lg text-bt-muted">
            Loading your games. The first time can take a few seconds.
          </p>
        )}
        {page === "failed" && (
          <div className="py-10 font-sans text-lg text-white">
            <p>Your games didn&apos;t load.</p>
            <button
              type="button"
              onClick={() => {
                setPage(null);
                setTries((n) => n + 1);
              }}
              className={`${QUIET} mt-4`}
            >
              Try again
            </button>
          </div>
        )}
        {loaded && games.length === 0 && (
          <p className="max-w-[60ch] py-10 font-sans text-lg text-white">
            The emblem uses the art of a game your family has, but nobody&apos;s games are public. Set Game
            details to Public in your Steam privacy settings, then try again.
          </p>
        )}
        {loaded && games.length > 0 && (
          <Workbench
            slug={slug}
            familyName={familyName}
            games={games}
            saved={loaded.emblem}
            onDraft={(value) => {
              changed.current = value;
            }}
            onSaved={onSaved}
          />
        )}
      </div>
    </dialog>
  );
}
