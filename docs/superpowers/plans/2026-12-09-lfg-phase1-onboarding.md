# LFG Phase 1: Two-Door Start Screen, Guided Setups, LFG Pool Signup

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the busy homepage with a two-button start screen, add the "Find me one" wizard that puts fully public, Discord-linked players into the LFG pool, let family owners list open seats, and have the bot send the welcome DM.

**Architecture:** Pure validation/visibility logic in `src/lib/lfg.ts` (unit-tested), Steam data in `src/lib/lfg-steam.ts`, DB access in `src/lib/lfg-store.ts`, thin Next route handlers under `src/app/api/lfg/`. New UI components replace the launchpad hero for users without a family. The bot polls `lfg_profiles` for rows without a welcome DM. No matching yet (phase 2).

**Tech Stack:** Next.js 16.4.6 (read `node_modules/next/dist/docs/` before writing routes/pages, see `AGENTS.md`), React 19, Tailwind 4, Supabase (`steamfam` schema, service role), discord.js bot, `node --test` with `--experimental-strip-types` (web) and `tsx --test` (bot).

**Spec:** `docs/superpowers/specs/2026-12-09-lfg-and-onboarding-design.md`

## Global Constraints

- No em-dashes (`—`) in any UI copy, DM text, or commit message.
- No Claude attribution in commits (no `Co-Authored-By`, no session lines).
- Bot token never added to Vercel env. Web never sends Discord DMs.
- LFG requires every involved Steam account to be fully public: profile public (`communityvisibilitystate === 3`), game details readable (`GetOwnedGames` returns a `games` array), wishlist readable with at least 1 item.
- Country is ISO 3166-1 alpha-2, uppercase, user-confirmed; `loccountrycode` only prefills. Never derive it from the pricing `region`.
- BelTeez Studio guild id: `1330555292806811648`.
- Discord OAuth scope becomes `identify guilds.members.read`.
- New tables follow existing pattern: `ENABLE ROW LEVEL SECURITY`, revoke from `anon, authenticated`, grant all to `service_role`.
- Tracker features must keep working for families with private members; only LFG enforces visibility.
- Fixed copy: start screen headline `GOT A STEAM FAMILY YET?`, buttons `NOT YET, FIND ME ONE →` (primary, crimson) and `YES, LET'S TRACK IT →`, footnote `Free. Sign in with Steam or Discord.`, proof panel title `WHO'S CARRYING?` with static bars Mario 42%, Sara 26%, Kevin 5%. Profile step lead: `Your Steam profile must be fully public to be matched.` Welcome DM first line: `You're in the SteamFT LFG pool.`

## Review Focus

1. **Returning from Steam/Discord sign-in mid-wizard:** user lands back on the same wizard step, not the homepage. Pinned in Task 6 (`returnTo=/lfg` used for both sign-ins) and Task 7 (`?start=track` survives sign-in).
2. **Empty wishlist looks identical to a private one:** the check must fail with copy that covers both ("Your wishlist is private or empty"). Pinned in Task 2 (`evaluateVisibility` test).
3. **User who is already an active member of a family opens `/lfg`:** refused with a pointer to "List your open seats" (if owner) or a plain message. Pinned in Task 4 (`POST /api/lfg/profile` returns 409 `already_in_family`).
4. **Owner lists more seats than are free (active members + seats > 6), or a past unlock date:** rejected / normalised to "free now". Pinned in Task 2 (`parseOpenSeats` tests).
5. **Overlapping bot poll ticks send the welcome DM twice:** guarded by an in-flight flag. Pinned in Task 8 (`runLfgWelcomeTick` concurrency test).

---

### Task 1: Migration `008_lfg.sql`

**Files:**
- Create: `supabase/migrations/008_lfg.sql`

**Interfaces:**
- Produces tables used by Tasks 3, 4, 5, 8:
  - `steamfam.lfg_profiles(id UUID PK default gen_random_uuid(), kind TEXT NOT NULL CHECK (kind IN ('solo','family')), steam_id64 TEXT, family_id UUID REFERENCES steamfam.families(id) ON DELETE CASCADE, discord_user_id TEXT NOT NULL, country TEXT NOT NULL CHECK (country ~ '^[A-Z]{2}$'), seeking TEXT CHECK (seeking IN ('join_family','start_family','either')), open_seats JSONB, owned_appids INT[] NOT NULL DEFAULT '{}', wishlist_appids INT[] NOT NULL DEFAULT '{}', status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','dm_blocked')), paused_reason TEXT CHECK (paused_reason IN ('user','matched','private')), welcome_dm_at TIMESTAMPTZ, data_refreshed_at TIMESTAMPTZ NOT NULL DEFAULT now(), created_at, updated_at)`.
  - Constraints: `CHECK ((kind='solo' AND steam_id64 IS NOT NULL AND family_id IS NULL AND seeking IS NOT NULL) OR (kind='family' AND family_id IS NOT NULL AND open_seats IS NOT NULL))`; unique partial indexes on `steam_id64 WHERE kind='solo'` and `family_id WHERE kind='family'`; index on `(country, status)`; index on `welcome_dm_at WHERE welcome_dm_at IS NULL`.
  - `steamfam.lfg_matches` exactly as the spec's section 3 (`a_profile_id`, `b_profile_id` FK cascade, `score NUMERIC`, `a_gains JSONB`, `b_gains JSONB`, `status` CHECK in `pending/notified/matched/passed/expired`, `a_response`, `b_response`, `a_notified_at`, `b_notified_at`, `a_dm_message_id`, `b_dm_message_id`, `dm_error`, timestamps, `UNIQUE (a_profile_id, b_profile_id)`, `CHECK (a_profile_id < b_profile_id)`). Created now so phase 2 needs no schema change.
  - `steamfam.discord_links` gains `belteez_member BOOLEAN` and `belteez_checked_at TIMESTAMPTZ`.

- [ ] **Step 1: Write the migration** with the columns above, idempotent (`IF NOT EXISTS` everywhere), RLS + grants per Global Constraints.
- [ ] **Step 2: Verify syntax locally** if a Postgres is available (`psql -f` against a scratch db with migrations 001-007 applied); otherwise review against 001/007 conventions. Expected: no errors.
- [ ] **Step 3: Commit** `git add supabase/migrations/008_lfg.sql && git commit -m "feat(lfg): add lfg_profiles, lfg_matches and guild membership columns"`

Applying it on VM 110 happens in Task 10.

---

### Task 2: Pure LFG logic and country list

**Files:**
- Create: `src/lib/countries.ts`, `src/lib/lfg.ts`, `src/lib/lfg.test.ts`
- Modify: `package.json` (append `src/lib/lfg.test.ts` to the `test` script)

**Interfaces:**
- Produces:
  - `countries.ts`: `export const COUNTRY_CODES: readonly string[]` (all ISO 3166-1 alpha-2 codes), `export function countryName(code: string): string` (via `Intl.DisplayNames(["en"], { type: "region" })`, fallback the code), `export function isCountryCode(v: unknown): v is string`.
  - `lfg.ts`:
    - `export const LFG_SEEKING = ["join_family", "start_family", "either"] as const; export type LfgSeeking = typeof LFG_SEEKING[number];`
    - `export interface LfgVisibility { profile: boolean; gameDetails: boolean; wishlist: boolean; allPublic: boolean }`
    - `export function evaluateVisibility(input: { communityVisibilityState: number | null; ownedAppids: number[] | null; wishlistAppids: number[] | null }): LfgVisibility` (profile = state 3; gameDetails = ownedAppids !== null; wishlist = wishlistAppids !== null && length >= 1).
    - `export function normalizeCountry(v: unknown): string | null` (trim, uppercase, must pass `isCountryCode`).
    - `export interface OpenSeat { unlocksOn: string | null }` (ISO `YYYY-MM-DD` or null = free now).
    - `export function parseOpenSeats(raw: unknown, opts: { activeMembers: number; today: string }): { seats: OpenSeat[] } | { error: string }`.
    - `export function parseSoloProfileInput(raw: unknown): { country: string; seeking: LfgSeeking } | { error: string }`.
    - `export const BELTEEZ_GUILD_ID = "1330555292806811648";`

- [ ] **Step 1: Write failing tests** in `src/lib/lfg.test.ts` (same import style as `steam-auth.test.ts`):
  - `evaluateVisibility`: state 3 + `[10]` + `[20]` → `allPublic: true`; state 1 → `profile:false, allPublic:false`; `ownedAppids: null` → `gameDetails:false`; `wishlistAppids: []` → `wishlist:false` (empty treated as not readable); `wishlistAppids: null` → `wishlist:false`.
  - `normalizeCountry`: `" ma "` → `"MA"`; `"XX"` → `null`; `"usa"` → `null`; `42` → `null`.
  - `parseOpenSeats` with `activeMembers: 4, today: "2026-12-09"`: `[{unlocksOn:null},{unlocksOn:"2027-01-15"}]` → 2 seats unchanged; 3 seats → `{error}` (4 + 3 > 6); `[]` → `{error}`; `[{unlocksOn:"2026-11-01"}]` → `[{unlocksOn:null}]` (past date normalised to free now); `[{unlocksOn:"2026-13-40"}]` → `{error}`; `[{unlocksOn:"2028-12-10"}]` → `{error}` (more than 1 year + 1 day ahead is impossible under Steam's rule); `activeMembers: 6` with any seat → `{error}`.
  - `parseSoloProfileInput`: `{country:"fr", seeking:"either"}` → `{country:"FR", seeking:"either"}`; bad seeking → `{error}`; missing country → `{error}`; non-object → `{error}`.
- [ ] **Step 2: Run** `npm test`. Expected: the new tests FAIL (module not found).
- [ ] **Step 3: Implement** `countries.ts` and `lfg.ts` with the signatures above.
- [ ] **Step 4: Run** `npm test`. Expected: all tests PASS.
- [ ] **Step 5: Commit** `feat(lfg): add visibility, country and seat validation helpers`

---

### Task 3: Steam data fetch and LFG store

**Files:**
- Modify: `src/lib/steam.ts` (export a non-throwing owned-appids fetcher), `src/lib/steam-check.ts` (export the wishlist fetcher)
- Create: `src/lib/lfg-steam.ts`, `src/lib/lfg-store.ts`

**Interfaces:**
- Consumes: `evaluateVisibility`, `LfgVisibility`, `OpenSeat`, `LfgSeeking` (Task 2).
- Produces:
  - `steam.ts`: `export async function fetchOwnedAppids(steamId64: string, apiKey: string): Promise<number[] | null>` (null when no `games` array, i.e. private; excludes nothing yet, shareable filtering is phase 2). Leave `fetchOwnedGames` behaviour unchanged.
  - `steam-check.ts`: `export async function fetchWishlistAppids(steamId64: string): Promise<number[] | null>` wrapping the existing cached `fetchMemberWishlistItems` (null on HTTP error).
  - `lfg-steam.ts`: `export interface LfgSteamSnapshot { visibility: LfgVisibility; countryHint: string | null; ownedAppids: number[]; wishlistAppids: number[] }` and `export async function fetchLfgSteamSnapshot(steamId64: string, apiKey: string): Promise<LfgSteamSnapshot>` (one `GetPlayerSummaries` call for `communityvisibilitystate` + `loccountrycode`, then owned + wishlist in parallel; `countryHint` through `normalizeCountry`).
  - `lfg-store.ts` (all take `db: SteamFamDb` from `@/lib/family-access`):
    - `export interface LfgProfileRow { id: string; kind: "solo" | "family"; steamId64: string | null; familyId: string | null; discordUserId: string; country: string; seeking: LfgSeeking | null; openSeats: OpenSeat[] | null; status: "active" | "paused" | "dm_blocked"; pausedReason: "user" | "matched" | "private" | null; welcomeDmAt: string | null }`
    - `getSoloProfile(db, steamId64): Promise<LfgProfileRow | null>`
    - `getFamilyListing(db, familyId): Promise<LfgProfileRow | null>`
    - `upsertSoloProfile(db, p: { steamId64; discordUserId; country; seeking; ownedAppids; wishlistAppids }): Promise<LfgProfileRow>` (sets `status='active'`, `paused_reason=null`, `data_refreshed_at=now()`; keeps existing `welcome_dm_at`)
    - `upsertFamilyListing(db, p: { familyId; discordUserId; country; openSeats; ownedAppids; wishlistAppids }): Promise<LfgProfileRow>`
    - `setProfileStatus(db, id, status, pausedReason: LfgProfileRow["pausedReason"]): Promise<void>`
    - `resetWelcomeDm(db, id): Promise<void>` (sets `status='active'`, `welcome_dm_at=null`)
    - `deleteProfile(db, id): Promise<void>`
    - `isActiveFamilyMember(db, steamId64): Promise<boolean>` (row in `family_members` with `is_waitlist=false`)
    - `setBelteezMembership(db, discordUserId, member: boolean): Promise<void>` (updates `discord_links.belteez_member`, `belteez_checked_at=now()`)
    - `getDiscordLinkWithMembership(db, steamId64): Promise<{ discordUserId: string; discordUsername: string | null; belteezMember: boolean | null } | null>`

- [ ] **Step 1: Implement** the exports above. These are I/O wrappers; logic stays in Task 2's tested functions.
- [ ] **Step 2: Verify** `npx tsc --noEmit` and `npm run lint`. Expected: no errors. `npm test` still passes.
- [ ] **Step 3: Commit** `feat(lfg): add Steam snapshot fetch and LFG profile store`

---

### Task 4: Discord membership scope + LFG API routes

**Files:**
- Modify: `src/lib/steam-auth.ts:330-343` (`buildDiscordAuthorizeUrl` scope), `src/lib/steam-auth.test.ts` (scope assertion), `src/app/api/auth/discord/callback/route.ts` (membership check after link upsert)
- Create: `src/lib/discord-guild.ts`, `src/app/api/lfg/check/route.ts`, `src/app/api/lfg/profile/route.ts`, `src/app/api/lfg/family-listing/route.ts`

**Interfaces:**
- Consumes: Task 2 and Task 3 exports, `getSteamUserFromRequest` (`@/lib/family-access`), `getSteamFamDb`, `checkRateLimit`.
- Produces:
  - `discord-guild.ts`: `export async function checkGuildMembership(accessToken: string, guildId: string): Promise<boolean | null>` (`GET https://discord.com/api/users/@me/guilds/{guildId}/member`; 200 → true, 404 → false, else null; 10s timeout).
  - `GET /api/lfg/check` → `{ signedIn: boolean; visibility: LfgVisibility | null; countryHint: string | null; discord: { linked: boolean; username: string | null; belteezMember: boolean | null }; inFamily: boolean; profile: LfgProfileRow | null }`.
  - `GET /api/lfg/profile` → `{ profile: LfgProfileRow | null }` (wizard polls this for `welcomeDmAt` / `dm_blocked`).
  - `POST /api/lfg/profile` body `{ country, seeking }` → 201 `{ profile }`. Errors (JSON `{ error, code }`): 401 `not_signed_in`; 400 from `parseSoloProfileInput`; 409 `already_in_family`; 412 `discord_not_linked`; 412 `not_in_guild`; 412 `not_public` (with `visibility`).
  - `PATCH /api/lfg/profile` body `{ action: "pause" | "resume" | "retry_dm" }` → `{ profile }` (`pause` → `paused`/`user`; `resume` re-runs the visibility check, 412 `not_public` if it fails; `retry_dm` → `resetWelcomeDm`).
  - `DELETE /api/lfg/profile` → 204.
  - `GET /api/lfg/family-listing` → `{ family: { id, name, activeMembers }, members: Array<{ steamId64; name; visibility: LfgVisibility }>, listing: LfgProfileRow | null }` (owner only, active family from the same logic as `/api/me/families`).
  - `POST /api/lfg/family-listing` body `{ country, openSeats }` → 201 `{ listing }`. Errors: 401, 403 `not_owner`, 400 seat errors from `parseOpenSeats`, 412 `discord_not_linked` / `not_in_guild`, 412 `members_not_public` with the list of private member names. Owned/wishlist arrays are the union over active members.
  - `DELETE /api/lfg/family-listing` → 204.

- [ ] **Step 1: Write failing test** in `src/lib/steam-auth.test.ts`: `buildDiscordAuthorizeUrl(...)` URL's `scope` param equals `"identify guilds.members.read"`.
- [ ] **Step 2: Run** `npm test`. Expected: that test FAILS.
- [ ] **Step 3: Change the scope**, add `discord-guild.ts`, and in the callback after `upsertDiscordSteamLink` succeeds call `checkGuildMembership(token, BELTEEZ_GUILD_ID)` and, when not null, `setBelteezMembership`. A failed check never breaks sign-in.
- [ ] **Step 4: Implement the three route files** per the interfaces. Every route: rate limit (`lfg:<ip>`, 30/min), `Cache-Control: no-store`, 503 when DB or `STEAM_API_KEY` missing. Membership re-check path: the wizard's "Re-check" sends the user through Discord OAuth again (`/api/auth/discord?returnTo=/lfg`), which refreshes `belteez_member`; no stored Discord tokens.
- [ ] **Step 5: Run** `npm test`, `npx tsc --noEmit`, `npm run lint`. Expected: all pass.
- [ ] **Step 6: Commit** `feat(lfg): add guild membership scope and LFG profile/listing APIs`

---

### Task 5: Privacy page

**Files:**
- Modify: `src/app/privacy/page.tsx`

- [ ] **Step 1: Add an "LFG matching" section**: what is stored (country, Discord user ID/username, BelTeez Studio membership status, owned and wishlist app IDs, open seats, match history), why (matching within a country), who sees what (nothing personal until both accept), and that Leave deletes the profile and open matches. No em-dashes.
- [ ] **Step 2: Verify** `npm run build` succeeds.
- [ ] **Step 3: Commit** `docs(privacy): describe LFG data`

---

### Task 6: Start screen + "Find me one" wizard

**Files:**
- Create: `src/components/StartScreen.tsx`, `src/components/lfg/FindFamilyWizard.tsx`, `src/components/lfg/CountryPicker.tsx`, `src/components/lfg/PrivacyGuide.tsx`, `src/app/lfg/page.tsx`
- Modify: `src/components/FamilyDashboard.tsx:1243` (render `StartScreen` instead of `FamilyLaunchpad` when `!hasActiveRoster` and no start choice), `src/app/sitemap.ts` (add `/lfg`)

**Interfaces:**
- Consumes: Task 4 routes; `COUNTRY_CODES`, `countryName` (Task 2).
- Produces:
  - `export function StartScreen(props: { onTrack: () => void }): JSX.Element` ("Find me one" is a link to `/lfg`).
  - `export function PrivacyGuide(props: { visibility: LfgVisibility; onRecheck: () => void; checking: boolean }): JSX.Element` (reused by Task 7).
  - `export function CountryPicker(props: { value: string | null; onChange: (code: string) => void }): JSX.Element` (searchable; reused by Task 7).

- [ ] **Step 1: Build `StartScreen`** as mockup B with the fixed copy from Global Constraints: left column headline + two stacked buttons + footnote, right column static "WHO'S CARRYING?" bars. Below the fold: three plain-language feature lines (no "raw value", "heatmap", "swap sim" jargon) and the existing FAQ / Wrapped promo. Brand: BelTeez crimson, Bebas Neue / Barlow Condensed, existing `p5-*` classes. Removed above the fold: LIVE STEAM TELEMETRY tag, long description, 01/02/03 capability boxes, account-access card.
- [ ] **Step 2: Build `FindFamilyWizard`** on `/lfg`, one step per screen with progress dots and Back, driven by `GET /api/lfg/check`:
  1. Sign in with Steam (`/api/auth/steam?returnTo=/lfg`), skipped when signed in. If `inFamily`, stop with "You're already in a Steam Family" and, for owners, a link to the dashboard's List your open seats card.
  2. Country: `CountryPicker` prefilled with `countryHint`, explicit Confirm.
  3. Profile check (blocking): lead line `Your Steam profile must be fully public to be matched.`, three rows (Profile, Game details, Wishlist) each pass/fail; `PrivacyGuide` shows Steam > Edit Profile > Privacy Settings steps for failing rows; wishlist fail copy: "Your wishlist is private or empty. Make it public and add at least one game."; Re-check button. Next disabled until `allPublic`.
  4. What you're after: three choices mapping to `join_family` / `start_family` / `either`.
  5. Discord: Link Discord (`/api/auth/discord?returnTo=/lfg`) if not linked; if `belteezMember !== true`, Join BelTeez Studio button (invite URL resolved exactly as `CommunityLinksCard.tsx:10-11` does: `NEXT_PUBLIC_DISCORD_SERVER_URL`, fallback `https://discord.gg/3FBZdMJe8m`; extract that into a shared constant) plus Re-check (re-runs Discord OAuth). Then `POST /api/lfg/profile`.
  6. Done: "Check your DMs" with polling `GET /api/lfg/profile` every 3s for up to 2 minutes: `welcomeDmAt` set → tick and "You're in the pool, matching opens soon"; `status === "dm_blocked"` → hint to enable "Allow DMs from server members" for BelTeez Studio and a Retry button (`PATCH retry_dm`). Pause / Leave controls.
  Wizard state survives the sign-in redirects by re-deriving the step from `/api/lfg/check` plus country/seeking kept in `sessionStorage`.
- [ ] **Step 3: Wire `FamilyDashboard`**: start choice state initialised from `?start=track`; `StartScreen` when no roster and no choice; `onTrack` sets `start=track` in the URL and shows the Track flow (Task 7).
- [ ] **Step 4: Verify** `npx tsc --noEmit`, `npm run lint`, `npm run build`; then run `npm run dev` and walk both doors in a browser at 390px, 1440px and 2560px, light and dark. Expected: start screen fits above the fold at 1440px; wizard reaches each step; sign-in round trips land back on `/lfg`.
- [ ] **Step 5: Commit** `feat(onboarding): two-door start screen and LFG signup wizard`

---

### Task 7: "Track it" flow + List your open seats card

**Files:**
- Modify: `src/components/FamilyLaunchpad.tsx` (add `variant?: "default" | "guided"` prop; `guided` hides the hero tag, description, capability strip and account card, and shows a step header)
- Create: `src/components/lfg/SeatListingCard.tsx`
- Modify: `src/components/FamilyDashboard.tsx` (render `SeatListingCard` for owners with fewer than 6 active members)

**Interfaces:**
- Consumes: `GET/POST/DELETE /api/lfg/family-listing` (Task 4), `CountryPicker`, `PrivacyGuide` (Task 6), `MemberEditorModal` (existing, already edits `join_date`).
- Produces: `export function SeatListingCard(props: { familyId: string }): JSX.Element`.

- [ ] **Step 1: Guided Track flow**: after "Yes, let's track it", signed-out users sign in with Steam (`returnTo=/?start=track`); then `FamilyLaunchpad variant="guided"` with header "Step 1 of 2: Add your members" (friends picker and paste stay as they are) and, before analysing, "Step 2 of 2: Join dates (optional)" pointing to the existing per-member editor. Analyse/save behaviour unchanged.
- [ ] **Step 2: `SeatListingCard`**: collapsed card "List your open seats" on the dashboard; expanded: `CountryPicker`, per-member public check list (names of private members + `PrivacyGuide`), seat rows (count up to `6 - activeMembers`, each "Free now" or a date input, hint "Copy the dates from Steam's family management page"), Discord link / membership state, Submit → `POST`. When listed: summary + Edit + Remove (`DELETE`).
- [ ] **Step 3: Verify** `npx tsc --noEmit`, `npm run lint`, `npm run build`, and walk the Track flow and the seat card in `npm run dev`. Expected: existing tracker works unchanged for a family with a private member; seat card refuses until all members are public.
- [ ] **Step 4: Commit** `feat(onboarding): guided track flow and open-seat listing`

---

### Task 8: Bot welcome DM poller

**Files:**
- Create: `discord-bot/src/lfg-welcome.ts`, `discord-bot/src/lfg-welcome.test.ts`
- Modify: `discord-bot/src/index.ts` (start poller in `ClientReady`), `discord-bot/package.json` (append test file to `test` script)

**Interfaces:**
- Consumes: `getSupabaseClient` (`./config`), `lfg_profiles` columns (Task 1).
- Produces:
  - `export type DmResult = "ok" | "blocked" | "error";`
  - `export interface LfgWelcomeDeps { listPending(limit: number): Promise<Array<{ id: string; discordUserId: string; kind: "solo" | "family" }>>; markWelcomed(id: string): Promise<void>; markBlocked(id: string): Promise<void>; sendDm(discordUserId: string, content: string): Promise<DmResult> }`
  - `export function createLfgWelcomeTicker(deps: LfgWelcomeDeps): () => Promise<{ sent: number; blocked: number; failed: number; skipped: boolean }>` (returned tick function; a call while a previous tick is running returns `skipped: true` without touching deps).
  - `export function buildWelcomeDm(kind: "solo" | "family"): string` (first line `You're in the SteamFT LFG pool.`, then one line on what happens next: match cards arrive here as DMs, nothing is shared until both sides accept; family variant mentions the listed seats; link `https://steamft.com/lfg`; no em-dashes).
  - `export function startLfgWelcomePoller(client: Client, intervalMs = 30_000): void` (no-op with a log line if Supabase isn't configured; `sendDm` maps discord.js error code `50007` to `"blocked"`, other errors to `"error"`; `listPending` = `status='active' AND welcome_dm_at IS NULL`, oldest first, limit 20).

- [ ] **Step 1: Write failing tests** in `lfg-welcome.test.ts` with fake deps: two pending rows, `sendDm` → `ok` and `blocked` ⇒ `markWelcomed` called for the first, `markBlocked` for the second, result `{sent:1, blocked:1, failed:0, skipped:false}`; `sendDm` → `error` ⇒ neither mark called, `failed:1`; two overlapping tick calls (first `sendDm` awaits a manual promise) ⇒ second returns `skipped:true` and `sendDm` called once per row total; `buildWelcomeDm("solo")` starts with `You're in the SteamFT LFG pool.` and contains no `—`.
- [ ] **Step 2: Run** `cd discord-bot && npm test`. Expected: new tests FAIL.
- [ ] **Step 3: Implement** `lfg-welcome.ts` and start the poller in `index.ts`.
- [ ] **Step 4: Run** `npm test` and `npm run build` in `discord-bot`. Expected: PASS, `tsc` clean.
- [ ] **Step 5: Commit** `feat(bot): send LFG welcome DMs from the pool`

---

### Task 9: Changelog and version

**Files:**
- Modify: `package.json` (`version` → `1.3.0`), `CHANGELOG.md`

- [ ] **Step 1: Add a `1.3.0` entry** in the existing style: new start screen, LFG pool signup (fully public profiles required), open-seat listings, welcome DM. No em-dashes.
- [ ] **Step 2: Full check** from repo root: `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run build`; in `discord-bot`: `npm test`, `npm run build`. Expected: all pass.
- [ ] **Step 3: Commit** `chore(release): v1.3.0`

---

### Task 10: Deploy (ask Mario before each outward step)

- [ ] **Step 1: Apply `008_lfg.sql` on VM 110** (`qm guest exec 110`, same procedure as 007) and reload PostgREST. Verify: `select count(*) from steamfam.lfg_profiles` returns 0 and `discord_links` has the two new columns.
- [ ] **Step 2: Push `main`** (Vercel deploys). Verify `https://steamft.com/` shows the start screen and `https://steamft.com/lfg` loads.
- [ ] **Step 3: Update CT 104**: `git pull --ff-only`, `npm run build` in `discord-bot`, `systemctl restart steamfam-bot`. No command re-registration (no command changes). Verify `active` and the "LFG welcome poller started" log line.
- [ ] **Step 4: Live check with Mario's account**: run the wizard end to end, receive the welcome DM, Pause, Resume, Leave.
