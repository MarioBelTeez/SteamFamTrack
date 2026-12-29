"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  APP_THEMES,
  AppTheme,
  DEFAULT_THEME_ID,
  ThemeId,
  ThemeMode,
  applyThemeToDocument,
  getThemeById,
  readStoredThemeId,
  saveStoredThemeId,
} from "@/lib/themes";
import {
  Check,
  ChevronDown,
  Moon,
  Palette,
  RotateCcw,
  Sun,
} from "lucide-react";

export const THEME_CHANGE_EVENT = "sft-theme-change";

export function syncThemeAcrossApp(nextId: ThemeId): void {
  saveStoredThemeId(nextId);
  applyThemeToDocument(nextId);
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent<ThemeId>(THEME_CHANGE_EVENT, { detail: nextId })
    );
  }
}

export function useAppTheme() {
  const [themeId, setThemeId] = useState<ThemeId>(DEFAULT_THEME_ID);
  const [previewId, setPreviewId] = useState<ThemeId | null>(null);

  useEffect(() => {
    const stored = readStoredThemeId();
    applyThemeToDocument(stored);
    queueMicrotask(() => setThemeId(stored));

    const handleSync = (e: Event) => {
      const next = (e as CustomEvent<ThemeId>).detail;
      if (next) {
        setThemeId(next);
        setPreviewId(null);
      }
    };
    window.addEventListener(THEME_CHANGE_EVENT, handleSync);
    return () => window.removeEventListener(THEME_CHANGE_EVENT, handleSync);
  }, []);

  const selectTheme = useCallback((nextId: ThemeId) => {
    setThemeId(nextId);
    setPreviewId(null);
    syncThemeAcrossApp(nextId);
    fetch("/api/me/preferences", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ theme: nextId }),
    }).catch(() => {});
  }, []);

  const startPreview = useCallback((nextId: ThemeId) => {
    setPreviewId(nextId);
    applyThemeToDocument(nextId);
  }, []);

  const endPreview = useCallback(() => {
    setPreviewId(null);
    applyThemeToDocument(readStoredThemeId());
  }, []);

  const activeTheme = getThemeById(themeId);

  return {
    themeId,
    previewId,
    activeTheme,
    selectTheme,
    startPreview,
    endPreview,
  };
}

const BAND_CLIP =
  "[clip-path:polygon(0_22px,100%_0,100%_calc(100%_-_22px),0_100%)] max-sm:[clip-path:polygon(0_12px,100%_0,100%_calc(100%_-_12px),0_100%)]";

const SWATCH_CLIP =
  "[clip-path:polygon(8px_0,100%_0,calc(100%_-_8px)_100%,0_100%)]";

const CAP_CLIP =
  "[clip-path:polygon(12px_0,100%_0,calc(100%_-_12px)_100%,0_100%)]";

const FOCUS_RING =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red";

function HeroPaletteSpecimen() {
  return (
    <div
      aria-hidden="true"
      className="mr-4 shrink-0 -rotate-3 bg-bt-bg p-2.5 shadow-[14px_14px_0_rgb(0_0_0_/_0.35)] max-md:hidden"
    >
      <div className="relative h-48 w-48 overflow-hidden border border-bt-border bg-bt-bg xl:h-60 xl:w-60">
        <span className="absolute left-4 right-4 top-4 block h-3 bg-bt-ink" />
        <span className="absolute left-4 top-9 block h-2 w-2/3 bg-bt-muted" />
        <span
          className="absolute inset-x-0 bottom-0 h-[72%] bg-bt-surface"
          style={{ clipPath: "polygon(0 24px, 100% 0, 100% 100%, 0 100%)" }}
        />
        <span
          className="absolute inset-x-0 bottom-0 h-[48%] bg-bt-elevated"
          style={{ clipPath: "polygon(0 20px, 100% 0, 100% 100%, 0 100%)" }}
        />
        <span
          className="absolute inset-x-0 bottom-0 h-[26%] bg-bt-red"
          style={{ clipPath: "polygon(0 16px, 100% 0, 100% 100%, 0 100%)" }}
        />
      </div>
    </div>
  );
}

function SlantedSwatch({
  fill,
  border,
}: {
  fill: string;
  border: string;
}) {
  return (
    <span
      className={`block h-12 w-7 p-[1px] sm:h-16 sm:w-9 xl:h-20 xl:w-11 ${SWATCH_CLIP}`}
      style={{ backgroundColor: border }}
    >
      <span
        className={`block h-full w-full ${SWATCH_CLIP}`}
        style={{ backgroundColor: fill }}
      />
    </span>
  );
}

interface ThemeGalleryTabProps {
  onThemeApplied?: (theme: AppTheme) => void;
}

export function ThemeGalleryTab({ onThemeApplied }: ThemeGalleryTabProps) {
  const { themeId, previewId, activeTheme, selectTheme, startPreview, endPreview } =
    useAppTheme();
  const [modeFilter, setModeFilter] = useState<"all" | ThemeMode>("all");

  useEffect(() => {
    return () => {
      applyThemeToDocument(readStoredThemeId());
    };
  }, []);

  const darkCount = APP_THEMES.filter((t) => t.mode === "dark").length;
  const lightCount = APP_THEMES.filter((t) => t.mode === "light").length;

  const visibleThemes =
    modeFilter === "all"
      ? APP_THEMES
      : APP_THEMES.filter((t) => t.mode === modeFilter);

  const previewTheme =
    previewId && previewId !== themeId ? getThemeById(previewId) : null;
  const shownTheme = previewTheme ?? activeTheme;

  const handleSelect = (theme: AppTheme) => {
    selectTheme(theme.id);
    onThemeApplied?.(theme);
  };

  const filterTabs = [
    { id: "all", label: "All", count: APP_THEMES.length },
    { id: "dark", label: "Dark", count: darkCount },
    { id: "light", label: "Light", count: lightCount },
  ] as const;

  return (
    <div className="space-y-14 max-lg:space-y-10">
      {/* The live answer: this is how your site looks right now */}
      <section aria-labelledby="theme-hero-title" className="relative isolate">
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-bt-red [clip-path:polygon(0_0,100%_0,100%_calc(100%_-_44px),0_100%)] max-lg:[clip-path:polygon(0_0,100%_0,100%_calc(100%_-_20px),0_100%)]"
        />
        <div className="flex items-center justify-between gap-10 px-10 pb-20 pt-12 max-lg:px-5 max-lg:pb-12 max-lg:pt-8">
          <div className="min-w-0 flex-1">
            <h2
              id="theme-hero-title"
              className="origin-left -rotate-2 text-balance break-words font-display text-[clamp(3.25rem,6.6vw,8rem)] leading-[0.88] text-bt-on-accent"
            >
              {shownTheme.name}
            </h2>
            <p className="mt-6 max-w-[50ch] font-sans text-xl leading-snug text-bt-on-accent md:min-h-[3.5rem] max-lg:mt-4 max-lg:text-lg">
              {previewTheme
                ? `Previewing now. ${previewTheme.tagline}.`
                : `Your site right now. ${activeTheme.tagline}.`}
            </p>
            <p className="mt-2 font-sans text-base leading-snug text-bt-on-accent md:min-h-[1.75rem]">
              {previewTheme
                ? `Click the stripe to save it, or move away to keep ${activeTheme.name}.`
                : `Inspired by ${activeTheme.inspiredBy}. Saved on this device.`}
            </p>

            {themeId !== DEFAULT_THEME_ID && (
              <button
                type="button"
                onClick={() => handleSelect(getThemeById(DEFAULT_THEME_ID))}
                className={`mt-7 inline-flex min-h-13 cursor-pointer items-center gap-2.5 bg-bt-bg px-7 py-3 font-condensed text-xl font-bold text-bt-ink transition-transform duration-200 hover:-translate-y-0.5 focus-visible:underline focus-visible:decoration-2 focus-visible:underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-on-accent max-lg:mt-5 ${CAP_CLIP}`}
              >
                <RotateCcw className="h-5 w-5 shrink-0 text-bt-red" aria-hidden="true" />
                Reset to BelTeez Crimson
              </button>
            )}
          </div>

          <HeroPaletteSpecimen />
        </div>
      </section>

      {/* Slanted colour stripes painted in each theme's real colours */}
      <section aria-labelledby="theme-stripes-title" className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
          <div className="min-w-0">
            <h3
              id="theme-stripes-title"
              className="origin-left -rotate-1 font-display text-5xl leading-none text-bt-ink max-lg:text-4xl"
            >
              Pick a look
            </h3>
            <p className="mt-3 max-w-[56ch] font-sans text-lg leading-snug text-bt-muted">
              Hover or focus any stripe to try it live across the whole site. Click to save it on
              this device.
            </p>
          </div>

          <div
            role="group"
            aria-label="Filter themes by mode"
            className="inline-flex flex-wrap border-2 border-bt-border bg-bt-surface p-1"
          >
            {filterTabs.map((tab) => {
              const active = modeFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setModeFilter(tab.id)}
                  className={`min-h-11 cursor-pointer px-4 py-2 font-condensed text-lg font-bold tabular-nums transition-colors duration-200 sm:px-5 sm:text-xl ${FOCUS_RING} ${
                    active
                      ? "bg-bt-red text-bt-on-accent"
                      : "text-bt-muted hover:text-bt-ink"
                  }`}
                >
                  {tab.label} ({tab.count})
                </button>
              );
            })}
          </div>
        </div>

        <div
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-l-4 border-bt-red bg-bt-surface px-5 py-3.5"
        >
          <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-sans text-base text-bt-muted">
            <span
              className="h-5 w-5 shrink-0 border border-bt-border"
              style={{ backgroundColor: activeTheme.tokens.accent }}
              aria-hidden="true"
            />
            <span>Active look:</span>
            <strong className="font-semibold text-bt-ink">{activeTheme.name}</strong>
            <span>({activeTheme.inspiredBy})</span>
          </p>

          {previewTheme ? (
            <p className="font-condensed text-lg font-bold text-bt-red">
              Previewing {previewTheme.name}
            </p>
          ) : (
            <p className="font-sans text-base tabular-nums text-bt-muted">
              Showing {visibleThemes.length} of {APP_THEMES.length}
            </p>
          )}
        </div>

        {visibleThemes.length === 0 ? (
          <p className="border-l-4 border-bt-border bg-bt-surface px-6 py-5 font-sans text-lg text-bt-muted">
            No themes match this filter.
          </p>
        ) : (
          <div
            className="space-y-4 px-1 pb-2.5 pr-2.5 sm:space-y-5"
            onMouseLeave={endPreview}
          >
            {visibleThemes.map((theme) => {
              const isSelected = theme.id === themeId;
              const isPreviewing = previewId === theme.id;
              const highlighted = isSelected || isPreviewing;
              const { tokens } = theme;

              return (
                <button
                  key={theme.id}
                  type="button"
                  onClick={() => handleSelect(theme)}
                  onMouseEnter={() => startPreview(theme.id)}
                  onFocus={() => startPreview(theme.id)}
                  onBlur={endPreview}
                  aria-pressed={isSelected}
                  className="group relative isolate block min-h-11 w-full cursor-pointer text-left transition-transform duration-200 hover:-translate-y-1 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-bt-red"
                >
                  {/* Hard offset shadow behind the slanted band */}
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-0 -z-20 transition-transform duration-200 ${
                      highlighted
                        ? "translate-x-2 translate-y-2 sm:translate-x-2.5 sm:translate-y-2.5"
                        : "translate-x-1.5 translate-y-1.5 group-hover:translate-x-2 group-hover:translate-y-2"
                    } ${BAND_CLIP}`}
                    style={{
                      backgroundColor: highlighted ? tokens.accent : tokens.border,
                    }}
                  />

                  {/* Outer slanted border painted in the theme's own border or accent */}
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-0 -z-10 ${BAND_CLIP}`}
                    style={{
                      backgroundColor: highlighted ? tokens.accent : tokens.border,
                    }}
                  />

                  {/* Main slanted colour band painted in the theme's own real surfaces */}
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute -z-10 overflow-hidden ${
                      highlighted ? "inset-[3px]" : "inset-[2px]"
                    } ${BAND_CLIP}`}
                    style={{ backgroundColor: tokens.bg }}
                  >
                    <span
                      className="absolute inset-y-0 left-0 w-3 sm:w-4"
                      style={{ backgroundColor: tokens.accent }}
                    />
                    <span
                      className="hidden lg:block absolute inset-y-0 right-0 w-[44%]"
                      style={{
                        backgroundColor: tokens.surface,
                        clipPath: "polygon(56px 0, 100% 0, 100% 100%, 0 100%)",
                      }}
                    />
                  </span>

                  {/* Band content */}
                  <span className="relative flex flex-col gap-5 px-6 py-7 sm:px-9 sm:py-8 lg:flex-row lg:items-center lg:justify-between lg:gap-8">
                    <span className="min-w-0 flex-1 pl-2">
                      <span
                        className="block origin-left -rotate-1 break-words font-display text-[clamp(2.5rem,4.5vw,5.25rem)] leading-[0.88]"
                        style={{ color: tokens.ink }}
                      >
                        {theme.name}
                      </span>
                      <span
                        className="mt-2.5 block max-w-[54ch] font-sans text-base leading-snug sm:text-lg"
                        style={{ color: tokens.muted }}
                      >
                        {theme.tagline}
                      </span>
                      <span className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1 font-condensed text-lg font-bold">
                        <span
                          className="inline-flex items-center gap-1.5"
                          style={{ color: tokens.ink }}
                        >
                          {theme.mode === "dark" ? (
                            <Moon className="h-4 w-4 shrink-0" aria-hidden="true" />
                          ) : (
                            <Sun className="h-4 w-4 shrink-0" aria-hidden="true" />
                          )}
                          {theme.mode === "dark" ? "Dark" : "Light"}
                        </span>
                        <span style={{ color: tokens.muted }}>{theme.inspiredBy}</span>
                      </span>
                    </span>

                    <span className="flex flex-wrap items-center justify-between gap-4 pl-2 lg:shrink-0 lg:justify-end lg:pl-0">
                      <span aria-hidden="true" className="flex items-center gap-1.5">
                        <SlantedSwatch fill={tokens.bg} border={tokens.border} />
                        <SlantedSwatch fill={tokens.surface} border={tokens.border} />
                        <SlantedSwatch fill={tokens.elevated} border={tokens.border} />
                        <SlantedSwatch fill={tokens.ink} border={tokens.border} />
                      </span>

                      <span
                        className={`inline-flex min-h-12 min-w-[144px] items-center justify-center gap-2 px-6 py-3 font-condensed text-xl font-bold sm:min-w-[168px] ${CAP_CLIP}`}
                        style={{
                          backgroundColor: tokens.accent,
                          color: tokens.onAccent,
                        }}
                      >
                        {isSelected ? (
                          <>
                            <Check
                              className="h-5 w-5 shrink-0"
                              strokeWidth={2.75}
                              aria-hidden="true"
                            />
                            Active
                          </>
                        ) : isPreviewing ? (
                          "Click to save"
                        ) : (
                          "Use look"
                        )}
                      </span>
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

interface HeaderThemeSwitcherProps {
  onOpenThemesTab?: () => void;
}

export function HeaderThemeSwitcher({
  onOpenThemesTab,
}: HeaderThemeSwitcherProps) {
  const { themeId, activeTheme, selectTheme, startPreview, endPreview } =
    useAppTheme();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
        endPreview();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        endPreview();
        triggerRef.current?.focus();
      }
    };

    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, endPreview]);

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-label={`Change color theme (current: ${activeTheme.name})`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => {
          if (open) endPreview();
          setOpen((prev) => !prev);
        }}
        className="cursor-pointer max-lg:min-h-11 inline-flex items-center gap-2 border border-bt-border bg-bt-surface hover:border-bt-red px-2.5 py-1.5 font-sans text-base text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red"
      >
        <span
          className="h-3 w-3 border border-bt-border shrink-0"
          style={{ backgroundColor: activeTheme.tokens.accent }}
          aria-hidden="true"
        />
        <Palette className="h-3.5 w-3.5 text-bt-red shrink-0" aria-hidden="true" />
        <span className="hidden md:inline max-w-[145px] truncate">
          {activeTheme.name}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-bt-muted transition-transform ${
            open ? "rotate-180 text-bt-red" : ""
          }`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label="Select theme palette"
          onMouseLeave={endPreview}
          className="absolute right-0 z-50 mt-1.5 w-[300px] border border-bt-red/70 bg-bt-surface shadow-2xl py-1"
        >
          <div className="px-3 py-1.5 border-b border-bt-border/80 flex items-center justify-between font-sans text-base text-bt-muted font-medium">
            <span>Theme</span>
            <span>{APP_THEMES.length}</span>
          </div>

          <div className="max-h-[320px] overflow-y-auto tier-rail py-1">
            {APP_THEMES.map((theme) => {
              const selected = theme.id === themeId;
              return (
                <button
                  key={theme.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  onMouseEnter={() => startPreview(theme.id)}
                  onClick={() => {
                    selectTheme(theme.id);
                    setOpen(false);
                    triggerRef.current?.focus();
                  }}
                  className={`cursor-pointer max-lg:min-h-11 w-full flex items-center justify-between gap-2.5 px-3 py-2 text-left font-sans text-base transition-colors ${
                    selected
                      ? "bg-bt-red/20 text-white border-l-2 border-l-bt-red"
                      : "text-bt-muted hover:bg-bt-elevated hover:text-white"
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span className="inline-flex items-center shrink-0">
                      <span
                        className="h-3.5 w-2.5 border border-bt-border"
                        style={{ backgroundColor: theme.tokens.bg }}
                      />
                      <span
                        className="h-3.5 w-2.5 border-y border-r border-bt-border"
                        style={{ backgroundColor: theme.tokens.accent }}
                      />
                    </span>
                    <span className="truncate">{theme.name}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 shrink-0 text-bt-muted">
                    {theme.mode === "light" ? (
                      <Sun className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <Moon className="h-3 w-3" aria-hidden="true" />
                    )}
                    {selected && <Check className="h-3 w-3 text-bt-red" />}
                  </span>
                </button>
              );
            })}
          </div>

          {onOpenThemesTab && (
            <div className="border-t border-bt-border/80 p-1.5">
              <button
                type="button"
                onClick={() => {
                  endPreview();
                  setOpen(false);
                  onOpenThemesTab();
                }}
                className="cursor-pointer max-lg:min-h-11 w-full px-2.5 py-1.5 bg-bt-elevated hover:bg-bt-red text-white font-condensed text-lg font-bold text-center transition-colors"
              >
                See all themes
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Phone menu sheet: every palette as a full-width, thumb-sized row. */
export function ThemeSwatchList({
  onSelected,
}: {
  onSelected?: (theme: AppTheme) => void;
}) {
  const { themeId, selectTheme } = useAppTheme();

  return (
    <div role="radiogroup" aria-label="Color theme" className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      {APP_THEMES.map((theme) => {
        const selected = theme.id === themeId;
        return (
          <button
            key={theme.id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => {
              selectTheme(theme.id);
              onSelected?.(theme);
            }}
            className={`cursor-pointer flex min-h-12 items-center gap-2.5 border px-3 py-2 text-left font-sans text-base transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red ${
              selected
                ? "border-bt-red bg-bt-red/15 text-white"
                : "border-bt-border bg-bt-bg/60 text-bt-muted"
            }`}
          >
            <span className="inline-flex shrink-0 items-center" aria-hidden="true">
              <span
                className="h-6 w-3.5 border border-bt-border"
                style={{ backgroundColor: theme.tokens.bg }}
              />
              <span
                className="h-6 w-3.5 border-y border-r border-bt-border"
                style={{ backgroundColor: theme.tokens.accent }}
              />
            </span>
            <span className="min-w-0 flex-1 truncate">{theme.name}</span>
            {selected ? (
              <Check className="h-4 w-4 shrink-0 text-bt-red" aria-hidden="true" />
            ) : theme.mode === "light" ? (
              <Sun className="h-3.5 w-3.5 shrink-0 text-bt-dim" aria-hidden="true" />
            ) : (
              <Moon className="h-3.5 w-3.5 shrink-0 text-bt-dim" aria-hidden="true" />
            )}
          </button>
        );
      })}
    </div>
  );
}
