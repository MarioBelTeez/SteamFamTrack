"use client";

import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { MemberFace } from "@/components/FairShareWall";
import { buildScenes, type Scene, type WrappedData } from "@/lib/wrapped-story";

const FOCUS = "focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-[#fff]";
/** Edge to edge, also on screens wider than the page. */
const BLEED = "mx-[calc(50%_-_50vw)] w-screen";
const HUGE = "text-(length:--phone) sm:text-(length:--wide) origin-bottom-left -rotate-2 text-balance font-display leading-[0.86] [overflow-wrap:anywhere]";
const LINE = "max-w-[34ch] font-condensed text-2xl font-bold leading-tight lg:text-4xl";
const BUTTON = `inline-flex min-h-14 cursor-pointer items-center justify-center px-8 font-condensed text-2xl font-bold transition-colors [clip-path:polygon(12px_0,100%_0,calc(100%_-_12px)_100%,0_100%)] focus-visible:outline-4 focus-visible:-outline-offset-8`;
const WHITE_BUTTON = `${BUTTON} bg-[#f6f2f3] text-[#08060a] hover:bg-[#fff] focus-visible:outline-[#e50000]`;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Long names get smaller, so they never run off the screen. */
const sizeFor = (text: string, most: number): CSSProperties => {
  const fit = Math.round(200 / Math.max(6, [...text].length));
  // On a phone it may wrap, so only its longest word has to fit.
  const word = Math.round(205 / Math.max(8, ...text.split(/\s+/).map((w) => [...w].length)));
  return {
    "--wide": `clamp(3.5rem, min(${Math.min(most, fit)}vw, ${most * 1.5}svh), 17rem)`,
    "--phone": `min(${word}vw, 15svh)`,
  } as CSSProperties;
};

function Art({ src, grey }: { src?: string; grey?: boolean }) {
  return (
    <>
      {src && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className={`absolute inset-0 h-full w-full object-cover object-[50%_30%] ${grey ? "grayscale" : ""}`} />
      )}
      <span className="absolute inset-0 bg-[linear-gradient(0deg,#08060a_6%,#08060a99_38%,#08060a1a_78%)]" />
      <span className="absolute inset-0 bg-[linear-gradient(90deg,#08060acc,transparent_70%)]" />
    </>
  );
}

const Bottom = ({ children }: { children: ReactNode }) => (
  <div className="relative mt-auto w-full [text-shadow:0_3px_0_#08060a]">{children}</div>
);

const Tag = ({ children }: { children: ReactNode }) => (
  <p className="mt-4 w-fit origin-left -rotate-1 bg-[#e50000] px-4 pb-1 pt-2.5 font-display text-4xl leading-none [text-shadow:none] lg:px-6 lg:pt-4 lg:text-7xl">
    {children}
  </p>
);

function SceneView({ scene, year, art }: { scene: Scene; year: number; art: Record<number, string> }) {
  const src = scene.appid ? art[scene.appid] : undefined;
  switch (scene.kind) {
    case "cover":
      return (
        <>
          <Art src={src} />
          <Bottom>
            <ul className="mb-6 flex gap-2">
              {scene.faces.map((f, i) => (
                <li key={i}>
                  <MemberFace name={f.name} avatarUrl={f.avatarUrl} className="h-12 w-12 text-xl lg:h-16 lg:w-16" />
                </li>
              ))}
            </ul>
            <h2 className={HUGE} style={sizeFor(scene.big, 17)}>{scene.big}</h2>
            <Tag>Wrapped {year}</Tag>
            <p className={`mt-6 ${LINE}`}>{scene.line}</p>
          </Bottom>
        </>
      );
    case "game":
      return (
        <>
          <Art src={src} />
          <div className="relative mt-auto grid items-end gap-x-16 gap-y-8 [text-shadow:0_3px_0_#08060a] lg:grid-cols-[1.7fr_1fr]">
            <div className="min-w-0">
              <h2 className={HUGE} style={sizeFor(scene.big, 12)}>{scene.big}</h2>
              <Tag>{scene.tag}</Tag>
              <p className={`mt-6 ${LINE}`}>{scene.line}</p>
            </div>
            {scene.others.length > 0 && (
              <ol className="space-y-2 max-lg:hidden">
                {scene.others.map((g, i) => (
                  <li
                    key={g.appid}
                    style={{ marginLeft: `${i * 5}%` }}
                    className="relative flex min-h-20 items-center justify-between gap-5 overflow-hidden bg-[#1a1418] px-7 font-condensed text-2xl font-bold [clip-path:polygon(16px_0,100%_0,calc(100%_-_16px)_100%,0_100%)]"
                  >
                    {art[g.appid] && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={art[g.appid]} alt="" className="absolute inset-0 h-full w-full object-cover opacity-55" />
                    )}
                    <span className="relative min-w-0 truncate">{g.name}</span>
                    <span className="relative shrink-0 font-display text-3xl font-normal leading-none">{g.hours}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </>
      );
    case "won": {
      const most = Math.max(1, ...scene.months);
      return (
        <>
          <span className="absolute inset-0 bg-[#e50000]" />
          <div className="relative mt-auto">
            <h2 className="origin-bottom-left -rotate-2 font-display leading-[0.84]">
              <span className="block text-[clamp(7rem,min(40vw,32svh),26rem)]">{scene.big}</span>
              <span className="block text-[clamp(2.9rem,min(8vw,10svh),7rem)]">{scene.after}</span>
            </h2>
            <p className={`mt-6 ${LINE} lg:max-w-[46ch]`}>{scene.line}</p>
            <ol className="mt-8 grid h-[16svh] min-h-28 grid-cols-12 items-end gap-1 lg:gap-2.5" aria-label="Achievements each month">
              {scene.months.map((n, i) => (
                <li key={i} className="flex h-full flex-col justify-end text-center font-condensed text-base font-bold lg:text-xl">
                  <span className="sr-only">{n}</span>
                  <span
                    aria-hidden="true"
                    className={`block w-full [clip-path:polygon(0_8px,100%_0,100%_100%,0_100%)] ${n === most ? "bg-[#fff]" : "bg-[#08060a]"}`}
                    style={{ height: `${Math.max(4, (n / most) * 100)}%` }}
                  />
                  <span className="mt-1.5 max-sm:text-sm">{MONTHS[i]}</span>
                </li>
              ))}
            </ol>
          </div>
        </>
      );
    }
    case "rare":
      return (
        <>
          <Art src={src} />
          <Bottom>
            <h2>
              <span className="block origin-bottom-left -rotate-3 font-display text-[clamp(8rem,min(28vw,36svh),28rem)] leading-[0.84]">
                {scene.big}
              </span>
              <span className="mt-5 block max-w-[24ch] text-balance font-condensed text-4xl font-bold leading-[1.02] lg:text-7xl">
                {scene.after}
              </span>
            </h2>
            <p className={`mt-5 ${LINE}`}>{scene.line}</p>
          </Bottom>
        </>
      );
    case "pile":
      return (
        <>
          <div className="absolute inset-0 flex" aria-hidden="true">
            {scene.games.map((g, i) => (
              <span
                key={g.appid}
                className={`relative -ml-[5vw] flex-1 bg-[#2a252d] [clip-path:polygon(5vw_0,100%_0,calc(100%_-_5vw)_100%,0_100%)] first:ml-0 first:[clip-path:polygon(0_0,100%_0,calc(100%_-_5vw)_100%,0_100%)] ${i > 2 ? "max-sm:hidden" : ""}`}
              >
                {art[g.appid] && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={art[g.appid]} alt="" className="h-full w-full object-cover grayscale" />
                )}
              </span>
            ))}
          </div>
          <Art />
          <Bottom>
            <h2>
              <span className="block origin-bottom-left -rotate-2 font-display text-[clamp(7rem,min(23vw,38svh),24rem)] leading-[0.84]">
                {scene.big}
              </span>
            </h2>
            <Tag>{scene.after}</Tag>
            <p className={`mt-6 ${LINE} lg:max-w-[48ch]`}>{scene.line}</p>
          </Bottom>
        </>
      );
    case "carry":
      return (
        <>
          <ol className="flex max-lg:-mx-4 max-lg:-mt-16 max-lg:mb-6 max-lg:flex-1 max-lg:flex-col sm:max-lg:-mx-6 lg:absolute lg:inset-0" aria-label="How much of the family's games each person brings">
            {scene.people.map((p, i) => (
              <li
                key={i}
                style={{ flexGrow: Math.max(p.share, 9), flexBasis: 0 }}
                className="relative min-h-0 min-w-0 bg-[#2a252d] max-lg:-mt-3 max-lg:[clip-path:polygon(0_12px,100%_0,100%_calc(100%_-_12px),0_100%)] lg:-ml-9 lg:[clip-path:polygon(42px_0,100%_0,calc(100%_-_42px)_100%,0_100%)] lg:first:ml-0 lg:first:[clip-path:polygon(0_0,100%_0,calc(100%_-_42px)_100%,0_100%)]"
              >
                <MemberFace name={p.name} avatarUrl={p.avatarUrl} className="h-full w-full object-[50%_30%] text-6xl" />
                <span className="absolute inset-0 bg-[linear-gradient(0deg,#08060a_0%,#08060acc_34%,#08060a1a_70%)] max-lg:bg-[linear-gradient(90deg,#08060ad9,#08060a33)]" />
                <span className="absolute left-4 top-1/2 -translate-y-1/2 max-lg:flex max-lg:items-baseline max-lg:gap-3 lg:left-12 lg:right-9 lg:top-[14%] lg:translate-y-0 [text-shadow:0_3px_0_#08060a]">
                  <span className="block font-display text-3xl leading-none lg:text-[clamp(2.25rem,3.6vw,6rem)]">
                    {p.share >= 1 ? Math.round(p.share) : p.share}%
                  </span>
                  <span
                    className={`block max-w-[14ch] truncate font-condensed text-lg font-bold lg:max-w-full lg:text-xl 2xl:text-2xl ${i === 0 ? "lg:hidden" : ""}`}
                  >
                    {p.name}
                  </span>
                </span>
              </li>
            ))}
          </ol>
          <div className="relative w-full [text-shadow:0_3px_0_#08060a] lg:mt-auto">
            <h2 className={HUGE} style={sizeFor(scene.big, 13)}>{scene.big}</h2>
            <p className={`mt-5 ${LINE} lg:max-w-[48ch]`}>{scene.line}</p>
          </div>
        </>
      );
  }
}

export interface ShareProps {
  pictureUrl: (format: "landscape" | "story") => string;
  fileName: string;
  /** Missing for a saved family: only its members can open that one. */
  link?: string;
}

function Share({ pictureUrl, fileName, link }: ShareProps) {
  const [format, setFormat] = useState<"landscape" | "story">("landscape");
  const [state, setState] = useState<"idle" | "busy" | "failed" | "copied">("idle");
  const url = pictureUrl(format);
  const [drawn, setDrawn] = useState("");

  const download = async () => {
    setState("busy");
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error();
      const local = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = local;
      a.download = `${fileName}${format === "story" ? "-tall" : ""}.png`;
      a.click();
      URL.revokeObjectURL(local);
      setState("idle");
    } catch {
      setState("failed");
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link ?? "");
      setState("copied");
    } catch {
      setState("failed");
    }
  };

  return (
    <div className="relative my-auto grid w-full items-center gap-x-16 gap-y-7 lg:grid-cols-[1fr_1.35fr]">
      <div className="relative lg:order-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          key={url}
          src={url}
          onLoad={() => setDrawn(url)}
          alt="Your Wrapped as a picture"
          className={`mx-auto max-h-[46svh] w-auto max-w-full bg-[#08060a] shadow-[10px_10px_0_#08060a] lg:max-h-[66svh] ${
            format === "story" ? "aspect-[9/16] h-[66svh]" : "aspect-[16/9] w-full"
          }`}
        />
        {drawn !== url && (
          <span className="absolute inset-0 flex items-center justify-center font-condensed text-2xl font-bold">Drawing it</span>
        )}
      </div>
      <div>
        <h2 className="origin-left -rotate-2 text-balance font-display text-[clamp(3.5rem,8vw,9rem)] leading-[0.86]">Show them</h2>
        <div role="group" aria-label="Shape of the picture" className="mt-6 flex gap-6 font-condensed text-2xl font-bold">
          {(["landscape", "story"] as const).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={format === f}
              onClick={() => {
                setFormat(f);
                setState("idle");
              }}
              className={`min-h-11 cursor-pointer border-b-4 ${format === f ? "border-[#fff]" : "border-transparent hover:border-[#08060a]"} ${FOCUS}`}
            >
              {f === "landscape" ? "Wide, for Discord" : "Tall, for stories"}
            </button>
          ))}
        </div>
        <div className="mt-6 flex flex-wrap gap-3">
          <button type="button" onClick={() => void download()} disabled={state === "busy"} className={WHITE_BUTTON}>
            {state === "busy" ? "Drawing it" : "Download"}
          </button>
          {link && (
            <button type="button" onClick={() => void copy()} className={`${BUTTON} bg-[#08060a] text-[#fff] hover:bg-[#2a2024] focus-visible:outline-[#fff]`}>
              {state === "copied" ? "Link copied" : "Copy link"}
            </button>
          )}
        </div>
        <p role="status" className="mt-3 min-h-7 font-sans text-lg">
          {state === "failed" ? "That didn't work. Try again." : ""}
        </p>
      </div>
    </div>
  );
}

/** One game and one fact at a time, over the whole screen. */
export function WrappedStory({ data, share }: { data: WrappedData; share: ShareProps }) {
  const scenes = useMemo(() => buildScenes(data), [data]);
  const [at, setAt] = useState(0);
  const last = scenes.length;
  const art = data.art ?? {};

  // Someone who scrolled down a little sees the next screen from its top.
  useEffect(() => {
    if (at > 0) window.scrollTo({ top: 0 });
  }, [at]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement | null)?.tagName ?? "")) return;
      if (e.key === "ArrowRight") setAt((n) => Math.min(last, n + 1));
      if (e.key === "ArrowLeft") setAt((n) => Math.max(0, n - 1));
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [last]);

  const next = scenes[at + 1];
  const ahead = next?.appid ? art[next.appid] : undefined;

  return (
    <section aria-label={`Wrapped ${data.year}`} className={`relative isolate overflow-clip bg-[#08060a] text-[#fff] ${BLEED}`}>
      <div
        // A click anywhere moves on, like any story. The buttons below do the same for keyboards.
        onClick={(e) => {
          if (at < last && !(e.target as HTMLElement).closest("button, a")) setAt(at + 1);
        }}
        className={`relative flex min-h-[max(38rem,calc(100svh_-_4.2rem))] flex-col ${at < last ? "cursor-pointer" : ""}`}
      >
        <div key={at} className={`sft-scene-in absolute inset-0 -z-10 ${at < last ? "bg-[#08060a]" : "bg-[#e50000]"}`} />
        <div key={`s${at}`} aria-live="polite" className="sft-scene-in flex flex-1 flex-col px-4 pb-28 pt-16 sm:px-6 lg:px-8 lg:pb-32">
          {at < last ? <SceneView scene={scenes[at]} year={data.year} art={art} /> : <Share {...share} />}
        </div>
        <nav aria-label="Story" className="absolute inset-x-0 top-0 flex gap-1.5 px-4 pt-2 sm:px-6 lg:px-8">
          {Array.from({ length: last + 1 }, (_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setAt(i)}
              aria-label={`Screen ${i + 1} of ${last + 1}`}
              aria-current={i === at ? "step" : undefined}
              className={`group h-8 flex-1 cursor-pointer ${FOCUS}`}
            >
              <span
                className={`block h-1.5 -skew-x-[30deg] shadow-[0_2px_0_#08060a] transition-colors ${
                  i <= at ? "bg-[#fff]" : "bg-[#ffffff59] group-hover:bg-[#ffffffa6]"
                }`}
              />
            </button>
          ))}
        </nav>
        <div className="absolute inset-x-0 bottom-6 flex items-center justify-between px-4 sm:px-6 lg:bottom-8 lg:px-8">
          <button
            type="button"
            onClick={() => setAt(at - 1)}
            className={`min-h-14 cursor-pointer font-condensed text-2xl font-bold underline decoration-2 underline-offset-4 ${at === 0 ? "invisible" : ""} ${FOCUS}`}
          >
            Back
          </button>
          {at < last && (
            <button type="button" onClick={() => setAt(at + 1)} className={WHITE_BUTTON}>
              {at === last - 1 ? "Share it" : "Next"}
            </button>
          )}
        </div>
      </div>
      {ahead && <link rel="preload" as="image" href={ahead} />}
      {at === last - 1 && <link rel="preload" as="image" href={share.pictureUrl("landscape")} />}
    </section>
  );
}
