# Buy together rework Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A clear Cart, Budgets, Spin, Receipt path in the BelTeez look, with one live spin shared by the website and Discord, and a five-item menu.

**Architecture:** Spin rules, timing and sync are pure functions in `src/lib`, tested with `node --test`. A new full-screen spin overlay replaces `BatchSpinModal` and is driven by one time schedule, so every viewer and late joiner derives the same position. The cart page and the menu are regrouped around existing components.

**Tech Stack:** Next.js 16.4.6, React 19.3, Tailwind 4.3, node:test. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-29-buy-together-rework-design.md`

## Global Constraints

- Read the matching guide in `node_modules/next/dist/docs/` before changing Next code.
- Colours come from theme tokens (`bt-red`, `bt-bg`, `bt-surface`, `bt-ink`, `bt-on-accent`), never fixed hex, except wheel shades derived with `color-mix`. All eight themes stay readable.
- Titles use `font-display`, buttons and menus `font-condensed`, reading text `font-sans` at 16 px or more. No small spaced capitals above titles.
- Plain words, sentence case, no em dashes, no middle dots, no arrows on buttons.
- Touch targets at least 44 px on phones. `prefers-reduced-motion` skips the long spins.
- No database, sign-in or Discord bot changes. No real family names or picture files in the repo.
- Commit on `feat/buy-together` only. Never push to `main`.

## Review Focus

1. A skipped game (everyone owns it, over budget) before the current one: late joiners still land on the right game. Task 1.
2. A saved spin from before this change, without `budgetCents`: it loads and shows amounts without bars. Task 1.
3. A viewer whose clock is minutes off: sees the same game as everyone else. Tasks 1 and 3.
4. One person left on the wheel: a full circle, still spins and lands. Task 2.
5. Free games, and a mix of members with and without a budget: no NaN, no negative money. Tasks 1 and 2.

---

### Task 1: Spin rules, timing and live data

**Files:** Modify `src/lib/batch-spin.ts`, `src/lib/live-spin.ts`, `src/lib/wheel.ts`, `src/lib/discord-activity.ts`. Create `src/lib/spin-timing.ts`, `src/lib/spin-timing.test.ts`, `src/lib/discord-activity.test.ts`. Extend `batch-spin.test.ts`, `live-spin.test.ts`, `wheel.test.ts`. Add new test files to `npm test`.

**Produces:**
- `contributionFactors(members: BatchMember[]): Record<string, number>`: 1 for the lowest `baseDelta`, falling evenly to 0.25 for the highest, all 1 when equal. `budgetOdds` weights are money left × factor. The range is taken over all members, not only those who can afford the game.
- `gameTiming(index: number, count: number): { spinMs: number; holdMs: number }`: index and count over *played* games. First three `{5800, 1500}`. The rest hold 850 and spin `clamp((60000 - 3 * 7300) / (count - 3) - 850, 900, 2100)`.
- `LIVE_LEAD_MS = 2500`.
- `spinPosition(elapsedMs: number, played: boolean[]): { stage: number; phase: "ready" | "spin" | "hold" | "done"; phaseElapsedMs: number }`: `stage` indexes all assignments, skipped ones take no time, `done` gives `stage === played.length`. Negative elapsed is `ready` at the first played game. Replaces `computeSyncedGameIndex` and `APPROX_PER_GAME_MS`.
- `parseMember` keeps `budgetCents` when it is a non-negative integer, omits it otherwise.
- `landingRotation(slices, winnerId, { turns, fraction, from? })`: result is at least `from + turns * 360` and lands on the winner. `from` defaults to 0.
- `SPIN_EASING: string`: `linear(...)`, 81 points. Speed rises over the first 18% as sin², then falls as `(1-u)^1.8`.
- `activityImageUrl(url: string | undefined, inActivity: boolean): string | undefined`: mapped prefix + path in Discord, `undefined` for an unmapped host there, unchanged elsewhere.

- [ ] Write failing tests with these values: two members, $90 each, `baseDelta` -100 and 100, one $10 game, gives odds 0.8 and 0.2; equal `baseDelta` gives 0.5 each; the existing "whatever the library history says" test is replaced by these. 12 games last 60 s or less in total, 20 games 65 s or less. `spinPosition(0, [false, true])` is stage 1. Easing starts at 0, ends at 1, never decreases.
- [ ] Run `npm test`, see them fail. Implement. Run again, all pass.
- [ ] Commit `feat(spin): fair budget odds, shared timing and live data`.

### Task 2: Spin overlay and receipt

**Files:** Rewrite `src/components/SpinWheel.tsx`. Create `src/components/spin/SpinScreen.tsx`, `SpinPeople.tsx`, `SpinReceipt.tsx`, `useSpinRun.ts`, `useCountTo.ts`. Remove `BatchSpinModal` and `WheelStage` from `BatchSpin.tsx`, keep `CartBar`. Styles in `src/components/spin/spin.css`, classes prefixed `spin-`.

**Consumes:** everything from Task 1.

**Produces:**
- `useSpinRun({ assignments, runKey, startedAtMs, now }): { stage, phase, skip }`. Local spins start at once. Live ones follow `startedAtMs + LIVE_LEAD_MS`, using `now()` for server time.
- `SpinScreen` takes the props `BatchSpinModal` had, plus `now?: () => number` and `onGoToStep: (step: "cart" | "budgets") => void`.

- [ ] Wheel: one element for the whole run, turned with `landingRotation({ from })`, `SPIN_EASING` and the time from `gameTiming`. Joining mid-spin starts the turn with a negative `transition-delay`. A single person is a full circle.
- [ ] People panel, per approved mockup: picture, name, money left counting down, bar with a trailing strip, chance, `-$x` tag on the winner. Without budgets: amount given so far, no bar.
- [ ] Winner slash across the wheel. Game art behind it, falling back to the plain background.
- [ ] Receipt: per person totals and games, skipped games with the reason, and today's buttons: Respin, Mark as claimed, Copy text, Share picture.
- [ ] Keep Escape, focus inside the overlay, `aria-live` on the winner only, Skip.
- [ ] `npx tsc --noEmit`, `npx eslint src`, `npm test`. Commit `feat(spin): full-screen spin and receipt`.

### Task 3: Live on the website

**Files:** `GameCheckerCard.tsx`, `useLiveSpin.ts`, `src/app/api/families/[slug]/cart/spin/route.ts`.

- [ ] GET and POST answers add `now` (server ISO time). `useLiveSpin` returns `serverNow(): number`.
- [ ] `liveSpinEnabled = cartShared && Boolean(familySlug)`. Remove the "Discord exclusive" box. "Live in Discord" becomes "Live, started by {name}".
- [ ] Commit `feat(spin): live spins on the website`.

### Task 4: Cart and Budgets steps

**Files:** `GameCheckerCard.tsx`. Create `src/components/buy/BuySteps.tsx`.

- [ ] `BuySteps({ step, canSpin, hasReceipt, onStep })` with Cart, Budgets, Spin, Receipt.
- [ ] Cart: search box, checked game, deals, wishlists, starred, then the cart list. Budgets: `CartBudgetPanel`. Main buttons: Cart has "Set budgets", Budgets has "Spin all N games". Spin opens the overlay. Receipt reopens the last result.
- [ ] Nothing that works today is dropped: owner adding for others, event mode, caps, clear, claims.
- [ ] Commit `feat(cart): cart and budgets as steps`.

### Task 5: Menu and default theme

**Files:** `FamilyDashboard.tsx`, `src/lib/themes.ts`, `src/app/globals.css`, `src/app/layout.tsx` (it hardcodes `data-theme="steam-blue"`), `themes.test.ts`. Create `src/lib/dashboard-nav.ts`, `dashboard-nav.test.ts`.

**Produces:** `NAV_GROUPS: { id: "family" | "games" | "buy" | "ranking" | "more"; label: string; tabs: TabId[] }[]` and `groupOfTab(tab: TabId)`. Every existing `TabId` is in exactly one group.

- [ ] Test that rule and the labels Family, Games, Buy together, Ranking, More.
- [ ] Computer: groups across the top of the dashboard. Phone: the same five in the bottom bar. A group with several tabs shows them as a second row. More also links to Find a family.
- [ ] `DEFAULT_THEME_ID = "belteez-crimson"`, its red becomes `#E50000` (hover `#FF1A1A`, rgb `229 0 0`), and the bare `:root` block moves to it. A saved theme still wins.
- [ ] Commit `feat(menu): five clear sections, BelTeez red by default`.

### Task 6: Check and preview

- [ ] `npm test`, `npx tsc --noEmit`, `npx eslint src`, `npm run build`.
- [ ] Sample family in a browser: phone 390, 1440 and 2560 wide, in red, steam blue and daylight.
- [ ] Two viewers on one live spin show the same game and winner.
- [ ] Review by an AI that did not write it. Fix what is real.
- [ ] Push the branch for a preview link. The owner tries it, including inside Discord. Going live needs a yes.
