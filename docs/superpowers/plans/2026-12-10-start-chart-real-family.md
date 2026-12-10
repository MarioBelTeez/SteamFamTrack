# Start Screen Chart: Real Family Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the emoji-face sample chart (start screen and link preview) with the real Abou Ali family, avatars inside flat bars, and drop two header filler items.

**Architecture:** One shared data module (`src/lib/sample-family.ts`) feeds both the client chart in `StartScreen.tsx` and the OG renderer in `src/app/opengraph-image.tsx`. Avatars are static files in `public/sample-family/`.

**Tech Stack:** Next.js 16 (cacheComponents), `next/og` ImageResponse, Tailwind 4, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-10-start-chart-real-family-design.md`

## Global Constraints

- Members and counts, in this order: MarioBelTeez 68, adam_bel_khara 48, hello33368 43, Smoky 28, Amo 23, Rocker6600 20.
- Tones: index 0 `mvp` (gold, "MVP" label above), last two `slack` (red), the rest `mid` (theme accent on the site, `#2F8FDC` in the OG image). "bro..." sits above the last bar only.
- Flat fills, square corners, no gradients. Avatar inside the bar at the bottom, count at the top.
- No em-dashes in copy. Caption: `Sample: the Abou Ali family. Yours is one sign-in away.`

## Review Focus

1. Narrow phones (390px): six columns must not overflow; names truncate.
2. Short red bars must still fit the count plus the avatar (enforce a minimum bar height).
3. OG image must render without network access (avatars read from disk).
4. Theme switching: `mid` bars follow the accent color on every theme.
5. Header still lays out cleanly on `md` widths with the two items gone.

---

### Task 1: Shared sample-family data and avatars

**Files:**
- Create: `src/lib/sample-family.ts`, `src/lib/sample-family.test.ts`, `public/sample-family/{mariobelteez,adam_bel_khara,hello33368,smoky,amo,rocker6600}.jpg`
- Modify: `package.json` (append the test to `test`)

**Interfaces:**
- Produces: `export type BarTone = "mvp" | "mid" | "slack"`; `export interface SampleMember { name: string; games: number; avatar: string }` (avatar is the public path, e.g. `/sample-family/amo.jpg`); `export const SAMPLE_FAMILY: SampleMember[]`; `export function barTone(index: number, count: number): BarTone`.

- [ ] **Step 1: Failing test** `sample-family.test.ts`: `SAMPLE_FAMILY` names/games equal the Global Constraints list in order; games strictly descending; every avatar starts with `/sample-family/` and the file exists under `public/`; `barTone(0,6)` is `mvp`, `barTone(1..3,6)` is `mid`, `barTone(4,6)` and `barTone(5,6)` are `slack`.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL, module not found.
- [ ] **Step 3: Download avatars** (`avatarFull` URLs from each profile's `?xml=1`, 184x184 jpg) and implement the module.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(start): shared Abou Ali sample family data and avatars`

### Task 2: Start screen chart

**Files:** Modify `src/components/StartScreen.tsx` (replace `CREW`, `Face`, `Crown`, `FACE_PATHS`, `SlackerChart` body).

- [ ] **Step 1:** Render bars from `SAMPLE_FAMILY` with `barTone`; height `max(MIN_BAR_PX, round(games / max * BAR_MAX_PX))` with `MIN_BAR_PX = 64`; count top, `<img>` avatar bottom (square, ~78% of bar width, 2px dark border, `alt=""`); MVP label above bar 0; "bro..." above the last bar; names under bars, truncated; caption per Global Constraints. Keep the existing bar-grow animation and frame.
- [ ] **Step 2: Verify** `npm run lint && npx tsc --noEmit && npm test && npm run build`, then headless screenshots at 1440px and 390px of `/` signed out. Expected: no overflow, avatars visible, no console errors.
- [ ] **Step 3: Commit** `feat(start): real family chart with avatars inside flat bars`

### Task 3: Link preview image

**Files:** Modify `src/app/opengraph-image.tsx`; `next.config.ts` (`outputFileTracingIncludes["/opengraph-image"]` gains `./public/sample-family/**/*`).

- [ ] **Step 1:** Replace its `CREW`/faces/crown with `SAMPLE_FAMILY` + `barTone`; read each avatar from `public/` with `readFile` and embed as a base64 data URL; same bar layout as Task 2 at OG scale; keep the "bro..." label over the last bar.
- [ ] **Step 2: Verify** build, then `npm run dev` and fetch `/opengraph-image` to a PNG and look at it. Expected: 1200x630, six avatars, gold first bar, two red bars.
- [ ] **Step 3: Commit** `feat(og): link preview uses the real family chart`

### Task 4: Header cleanup

**Files:** Modify `src/components/FamilyDashboard.tsx` (the `LIVE STEAM API` tag around line 1086-1102, the `MAX 6 SLOTS` block around line 1187-1190).

- [ ] **Step 1:** Remove both; keep the preview-mode amber tag next to it intact; the `hidden md:flex` slot becomes empty, so drop that branch.
- [ ] **Step 2: Verify** lint, tsc, build; screenshot header at 1440px.
- [ ] **Step 3: Commit** `chore(ui): remove header filler badges`
