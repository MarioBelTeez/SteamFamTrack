"use client";

import { useEffect, useRef, useState } from "react";
import { Copy, Download, Loader2, Maximize2, Share2, X } from "lucide-react";
import { renderSpinShare, type ImageCache } from "@/components/spin/drawSpinShare";
import { isDiscordActivityEnvironment } from "@/lib/discord-activity";
import {
  SPIN_SHARE_SIZES,
  spinShareFilename,
  type SpinShareFormat,
  type SpinShareModel,
} from "@/lib/spin-share";
import { getThemeById } from "@/lib/themes";

const FORMATS: ReadonlyArray<{ id: SpinShareFormat; label: string }> = [
  { id: "landscape", label: "Wide, for Discord" },
  { id: "story", label: "Tall, for stories" },
];

interface Rendered {
  file: File;
  url: string;
}

/** Whether this page may use a feature. Frames like the Discord Activity can turn some off. */
function allowedByFrame(feature: string): boolean {
  const policy = (
    document as Document & {
      featurePolicy?: { features(): string[]; allowsFeature(name: string): boolean };
    }
  ).featurePolicy;
  try {
    // A browser that does not list the feature cannot say it is blocked.
    return !policy?.features().includes(feature) || policy.allowsFeature(feature);
  } catch {
    return true;
  }
}

function canShareFile(file: File): boolean {
  try {
    return allowedByFrame("web-share") && Boolean(navigator.canShare?.({ files: [file] }));
  } catch {
    return false;
  }
}

/** Something that always works, worded for a mouse or a finger. */
function saveByHand(inDiscord: boolean): string {
  const press = window.matchMedia("(pointer: coarse)").matches
    ? "Press and hold the picture to save it"
    : "Right-click the picture to copy or save it";
  return inDiscord
    ? `${press}. If that does nothing, open it full size and take a screenshot.`
    : `${press}.`;
}

export function SpinShareDialog({
  model,
  onClose,
}: {
  model: SpinShareModel;
  /** Runs once the window has closed, however that happened. */
  onClose: () => void;
}) {
  const [format, setFormat] = useState<SpinShareFormat>("landscape");
  const [rendered, setRendered] = useState<Partial<Record<SpinShareFormat, Rendered>>>({});
  const [failed, setFailed] = useState(false);
  const [message, setMessage] = useState("");
  const [fullSize, setFullSize] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cacheRef = useRef<ImageCache>(new Map());
  const urlsRef = useRef<string[]>([]);

  const current = rendered[format];
  const { width, height } = SPIN_SHARE_SIZES[format];
  const inDiscord = isDiscordActivityEnvironment();
  const canShare = Boolean(current && canShareFile(current.file));

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
  }, []);

  // Escape steps back one level: full size, then this window, then the results underneath.
  // Caught before anything else sees it, because the results listen for it on window too.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      if (fullSize) setFullSize(false);
      else dialogRef.current?.close();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [fullSize]);

  useEffect(() => {
    const urls = urlsRef.current;
    return () => {
      for (const url of urls.splice(0)) URL.revokeObjectURL(url);
    };
  }, []);

  // Drawn before any button is pressed: Safari only allows copy and share straight from a tap.
  useEffect(() => {
    if (current) return;
    let cancelled = false;
    renderSpinShare(
      model,
      format,
      getThemeById(document.documentElement.dataset.theme),
      cacheRef.current
    ).then(
      (blob) => {
        if (cancelled) return;
        const url = URL.createObjectURL(blob);
        urlsRef.current.push(url);
        const file = new File([blob], spinShareFilename(format), { type: "image/png" });
        setRendered((prev) => ({ ...prev, [format]: { file, url } }));
      },
      () => {
        if (!cancelled) setFailed(true);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [current, format, model]);

  function pickFormat(next: SpinShareFormat) {
    setFormat(next);
    setFailed(false);
    setMessage("");
  }

  async function copy() {
    if (!current) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": current.file })]);
      setMessage("Copied. Paste it into your chat.");
    } catch {
      setMessage(
        inDiscord
          ? `Discord blocked the copy. ${saveByHand(true)}`
          : "This browser can't copy pictures. Use Download instead."
      );
    }
  }

  function download() {
    if (!current) return;
    const link = document.createElement("a");
    link.href = current.url;
    link.download = current.file.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    // A blocked download gives no error, so say what to do if nothing happened.
    setMessage(
      `${inDiscord ? "If nothing was saved, Discord blocked it." : "Download started. Nothing there?"} ${saveByHand(inDiscord)}`
    );
  }

  async function share() {
    if (!current) return;
    try {
      await navigator.share({ files: [current.file] });
      setMessage("");
    } catch (err) {
      // Closing the share sheet is not an error.
      if (err instanceof DOMException && err.name === "AbortError") return;
      setMessage("Sharing is blocked here. Use Copy or Download instead.");
    }
  }

  const secondary =
    "min-h-11 cursor-pointer border border-bt-border bg-bt-bg px-4 py-2 font-sans text-sm font-medium text-bt-muted inline-flex items-center justify-center gap-2 transition-colors hover:border-bt-red/60 hover:text-white focus-visible:outline-2 focus-visible:outline-bt-red disabled:cursor-not-allowed disabled:opacity-50";

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="spin-share-title"
      onClose={onClose}
      onCancel={(e) => {
        // The Android back gesture.
        if (!fullSize) return;
        e.preventDefault();
        setFullSize(false);
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) dialogRef.current?.close();
      }}
      className={
        fullSize
          ? "m-0 h-dvh max-h-none w-screen max-w-none border-0 bg-black p-0"
          : "m-auto max-h-[94dvh] w-[min(42rem,calc(100vw-1.5rem))] max-w-none overflow-y-auto border border-bt-border border-t-2 border-t-bt-red bg-bt-surface p-0 text-white shadow-[0_18px_60px_rgba(0,0,0,0.75)] backdrop:bg-black/75"
      }
    >
      {fullSize && current ? (
        <button
          type="button"
          autoFocus
          onClick={() => setFullSize(false)}
          aria-label="Close full size picture"
          className="flex h-dvh w-screen cursor-zoom-out items-center justify-center"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={current.url} alt="" className="max-h-full max-w-full object-contain" />
        </button>
      ) : (
        <div className="space-y-4 p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="spin-share-title" className="font-display text-2xl leading-none tracking-wide">
                Share this spin
              </h2>
              <p className="mt-1.5 text-xs text-bt-muted">
                Made on your device. Nothing is uploaded.
              </p>
            </div>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label="Close share window"
              className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center border border-bt-border bg-bt-elevated text-bt-muted transition-colors hover:border-bt-red hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div role="group" aria-label="Picture shape" className="grid grid-cols-2 gap-2">
            {FORMATS.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                aria-pressed={format === id}
                onClick={() => pickFormat(id)}
                className={`min-h-11 cursor-pointer border px-3 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-bt-red ${
                  format === id
                    ? "border-bt-red bg-bt-red/15 text-white"
                    : "border-bt-border bg-bt-bg text-bt-muted hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div
            className={`mx-auto flex items-center justify-center overflow-hidden border border-bt-border bg-bt-bg ${
              format === "story" ? "max-h-[52dvh]" : "w-full"
            }`}
            style={{ aspectRatio: `${width} / ${height}` }}
            aria-busy={!current && !failed}
          >
            {current ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={current.url}
                alt={`${model.headline}. ${model.people
                  .map((p) => `${p.name}: ${p.total}`)
                  .join(", ")}`}
                width={width}
                height={height}
                className="h-full w-full object-contain"
              />
            ) : failed ? (
              <p className="p-6 text-center text-sm text-bt-muted">
                The picture could not be made. You can still use Copy text on the results.
              </p>
            ) : (
              <span className="inline-flex items-center gap-2 p-6 text-sm text-bt-muted">
                <Loader2 className="h-4 w-4 animate-spin" /> Drawing the picture
              </span>
            )}
          </div>

          <p role="status" className="min-h-5 text-sm leading-relaxed text-white empty:hidden">
            {message}
          </p>

          <div className="flex flex-wrap gap-2 max-sm:grid max-sm:grid-cols-2">
            <button
              type="button"
              onClick={() => void copy()}
              disabled={!current}
              className={`min-h-11 cursor-pointer bg-bt-red px-5 py-2 font-condensed text-sm font-bold uppercase tracking-wider text-white inline-flex items-center justify-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-50 ${
                canShare ? "" : "max-sm:col-span-2"
              }`}
            >
              <Copy className="h-4 w-4" /> Copy picture
            </button>
            <button type="button" onClick={download} disabled={!current} className={secondary}>
              <Download className="h-4 w-4" /> Download
            </button>
            {canShare && (
              <button type="button" onClick={() => void share()} className={secondary}>
                <Share2 className="h-4 w-4" /> Share to app
              </button>
            )}
            <button
              type="button"
              onClick={() => setFullSize(true)}
              disabled={!current}
              className={secondary}
            >
              <Maximize2 className="h-4 w-4" /> Full size
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
