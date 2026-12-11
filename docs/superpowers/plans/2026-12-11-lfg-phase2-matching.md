# LFG Phase 2: Matching Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pair people in the LFG pool (solo with family, solo with solo) by games each side owns that the other wants, show each side an anonymous match card in the inbox, and reveal Discord handle and Steam link only after both accept.

**Architecture:** Pure matching rules in `src/lib/lfg-match.ts`. A daily job (`POST /api/cron/lfg`, called by a systemd timer on CT 104 like `/api/cron/snapshots`) refreshes Steam data, expires old matches and creates new `lfg_matches` rows. Each new match creates one inbox item per side (`match_offer`); Accept / Pass happen on the site; when both accept the match becomes `matched` and each side gets a `match_revealed` item. The bot's existing inbox DM poller sends a generic pointer for the new item types.

**Tech Stack:** Next.js 16 App Router, TypeScript, Supabase (`steamfam` schema), `node:test` via `node --experimental-strip-types`, `discord.js` v14 (bot).

**Specs:** `docs/superpowers/specs/2026-12-09-lfg-and-onboarding-design.md` (sections 3 and 4: pool and matching rules) and `docs/superpowers/specs/2026-12-11-waitlists-and-inbox-design.md` (the inbox). Where they conflict, the "Decisions made for this plan" section below wins.

## Decisions made for this plan

Mario has not reviewed these; they are Claude's calls, made to fit the inbox that shipped as v1.4.0. Say so if any is wrong.

- **Cards live in the inbox, not in Discord DM buttons.** The LFG spec had the bot DM Accept / Pass cards. The inbox is now the record, so the card is an inbox item and the DM only points to it ("You have a new LFG match on SteamFT"). Discord buttons can come later.
- **Only `active` profiles match.** `paused` and `dm_blocked` do not (as in the LFG spec), even though the inbox could reach a `dm_blocked` person. Revisit if people with DMs off should still match.
- **Shareability is checked on the gains, not on whole libraries.** Phase 1 saved every owned app ID (`owned_appids` is not filtered). Filtering a 2,000-game library would take about 25 store calls per person; the gains lists (their wishlist intersected with the other side's library) are tiny, so only those app IDs are checked. A game counts only if it is not free and not Family-Sharing-excluded, per `app_price_cache` region `us`. A game whose store data can't be fetched does not count (conservative).
- **Allowed pairs** (LFG spec): same `country`; both `active`; solo and family only when the solo's `seeking` is `join_family` or `either` and the family has a seat free now or unlocking within 60 days; solo and solo only when both are `start_family` or `either`; never family and family. Minimum one shareable game each way. Score = geometric mean of the two gain counts.
- **Caps** (LFG spec): at most 3 new matches per profile per day, and a profile may hold at most 3 open (`notified`) matches at once. Best score first.
- **Expiry:** a match still `notified` after 7 days becomes `expired` and both inbox items close. A passed or expired pair is never suggested again (the pair row stays).
- **After both accept:** a solo profile is set `paused` with reason `matched`; a family stays listed. Each side gets a `match_revealed` item showing the other side's Discord username and Steam profile link (for a family, the owner's). The solo side's item has a **Keep looking** button that resumes the profile.
- **A pass tells nobody who passed.** The other side's offer item simply closes.
- **A profile that goes private at refresh** is set `paused` with reason `private`. Telling the person is deferred (no inbox type for it yet).
- **Matching runs only in the daily job.** The LFG spec also matched a new profile the moment it was created. This plan skips that: it keeps the first version small, and a new person waits at most about a day for a first match. Matching on sign-up is an easy follow-up (call `runMatching` from the profile and listing routes).
- **Out of scope:** the `/lfg` slash command, the `#lfg` channel, joining a waitlist through a match, and listing full (6/6) families. The waitlist spec assumed matches with full families, but LFG only lists families with at least one open seat. Whether full families should be listable is a product question for Mario, not decided here.

## Global Constraints

- Read `node_modules/next/dist/docs/` before writing route or page code (`AGENTS.md`).
- No em-dashes in any UI or DM text.
- Light theme: explicit `text-[#FFFFFF]` on colored elements, never `.text-white`, unless the element is `bg-bt-red` or has `data-keep-white`.
- Nobody sees another person's Discord username, Steam profile, avatar or wishlist before both accept. A `match_offer` view contains only: country, kind (solo or family), seat info for a family, gain counts and up to 5 example game names each way.
- Every inbox and match route is scoped to the signed-in Steam account; never trust an ID from the request body for identity.
- DM text is generic: no names, no game titles.
- Migrations are applied by hand on VM 110 (`ssh pve`, then `qm guest exec 110 ...`, then PostgREST reload `NOTIFY pgrst, 'reload schema'`). Shipping needs Mario's go-ahead and Tailscale on.
- The bot token stays on CT 104. Do not refactor `src/app/api/cron/snapshots/route.ts`.

## Review Focus

- The same pair is never suggested twice, including after a pass or expiry (Task 5, `lfg_matches_pair_unique` plus the matcher skipping existing pairs).
- The 3 per day and 3 open caps hold on both sides of a pair, not just one (Task 1, `selectNewMatches`).
- Two accepts arriving at the same moment produce exactly one `matched` transition and one pair of reveal items (Task 1, `decideResponse`; Task 6, guarded update).
- A match offer view never carries a Discord name, Steam ID or profile link; a pass reveals nothing to the other side (Task 7).
- A match whose profile was deleted or paused before the person responds is closed cleanly instead of erroring (Task 6).
- Free and Family-Sharing-excluded games never count toward gains (Task 3, `shareableGains`).

---

### Task 1: Pure matching rules

**Files:**
- Create: `src/lib/lfg-match.ts`
- Test: `src/lib/lfg-match.test.ts`
- Modify: `package.json` (add the test file to the `test` script)

**Interfaces:**
- Produces:
  - `interface MatchProfile { id: string; kind: "solo" | "family"; country: string; status: "active" | "paused" | "dm_blocked"; seeking: LfgSeeking | null; openSeats: OpenSeat[] | null; ownedAppids: number[]; wishlistAppids: number[] }` (import `LfgSeeking`, `OpenSeat` from `src/lib/lfg.ts`)
  - `isPairAllowed(a: MatchProfile, b: MatchProfile, today: string): boolean`
  - `gainsFor(giverOwned: number[], receiverWishlist: number[]): number[]` (sorted intersection)
  - `scoreMatch(aGains: number, bGains: number): number` (0 when either is below 1, else `Math.sqrt(a * b)`)
  - `orderPair(x: string, y: string): [string, string]` (lower string first; matches the `a_profile_id < b_profile_id` constraint)
  - `interface Candidate { aId: string; bId: string; score: number }`
  - `selectNewMatches(args: { candidates: Candidate[]; openCount: Map<string, number>; createdToday: Map<string, number>; dailyCap: number; openCap: number }): Candidate[]` (best score first; a candidate is taken only if both profiles are under both caps, and taking it counts against both)
  - `type MatchStatus = "notified" | "matched" | "passed" | "expired"`; `type Side = "a" | "b"`; `type Response = "accept" | "pass"`
  - `decideResponse(args: { status: MatchStatus; side: Side; response: Response; aResponse: Response | null; bResponse: Response | null }): { ok: false; reason: "closed" | "already_answered" } | { ok: true; nextStatus: MatchStatus; revealNow: boolean }`

- [ ] **Step 1: Write the failing tests** in `src/lib/lfg-match.test.ts` (dynamic-import pattern of `src/lib/inbox.test.ts`):
  - `isPairAllowed`: solo `join_family` with a family seat free now is allowed; a seat unlocking in 59 days is allowed and in 61 days is not; family with family is never allowed; different countries are not; a `paused` side is not; solo `start_family` with solo `either` is allowed and solo `join_family` with solo `join_family` is not; solo `start_family` with a family is not.
  - `gainsFor([1,2,3,4],[3,4,5])` is `[3,4]`; no overlap is `[]`.
  - `scoreMatch(0, 5)` is 0 and `scoreMatch(4, 9)` is 6.
  - `orderPair("b","a")` is `["a","b"]`.
  - `selectNewMatches`: with `dailyCap` 3, a profile appearing in 4 candidates is taken in at most 3; a candidate whose other side is already at the cap is skipped; higher scores win; `openCount` at `openCap` blocks.
  - `decideResponse`: pass on a `notified` match gives `passed` with `revealNow` false; accept when the other side already accepted gives `matched` with `revealNow` true; accept first gives `notified`, `revealNow` false; a second answer from the same side gives `already_answered`; any answer on `matched`, `passed` or `expired` gives `closed`.
- [ ] **Step 2: Run** `node --experimental-strip-types --test src/lib/lfg-match.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** the types and functions in `src/lib/lfg-match.ts` (no runtime imports except types).
- [ ] **Step 4: Run** the same command. Expected: all PASS.
- [ ] **Step 5: Commit** `feat(lfg): pure matching rules`

### Task 2: Migration `012_lfg_matching_inbox.sql`

**Files:**
- Create: `supabase/migrations/012_lfg_matching_inbox.sql`

**Interfaces:**
- Depends on `2026-12-11-lfg-replacement-listings.md` shipping first (its migration `011` added `'replacement_notice'` to the type CHECK). The recreated constraint here must keep it: allowed types become `'waitlist_added'`, `'replacement_notice'`, `'match_offer'`, `'match_revealed'`.
- Produces: `inbox_items.type` also allows `'match_offer'` and `'match_revealed'`; `inbox_items.ref_type` also allows `'match'`. Drop and recreate the two CHECK constraints (`inbox_items_type_check`, `inbox_items_ref_type_check`; confirm the real names with `\d steamfam.inbox_items` before writing). Add `idx_lfg_matches_status_created ON steamfam.lfg_matches(status, created_at)`. No other schema change (`lfg_matches` already has the response, notified and message columns).

- [ ] **Step 1: Write the migration** (idempotent: `DROP CONSTRAINT IF EXISTS`, then `ADD CONSTRAINT`).
- [ ] **Step 2: Read it against `010_inbox_items.sql`** for syntax. It is applied in Task 10.
- [ ] **Step 3: Commit** `feat(lfg): allow match items in the inbox`

### Task 3: Shareable games lookup

**Files:**
- Create: `src/lib/lfg-games.ts`
- Test: `src/lib/lfg-games.test.ts`
- Modify: `package.json`

**Interfaces:**
- Consumes: `parseStoreBrowseItem`, `StoreBrowseItem` from `src/lib/steam.ts` (exported); `SteamFamDb` from `src/lib/family-access.ts`.
- Produces:
  - `interface AppInfo { name: string | null; shareable: boolean }`
  - `shareableGains(appids: number[], info: Map<number, AppInfo>): number[]` (pure: keeps only app IDs whose info exists and is `shareable`)
  - `lookupAppInfo(db: SteamFamDb, appids: number[]): Promise<Map<number, AppInfo>>` (reads `app_price_cache` region `us` for fresh rows, fetches the rest from `IStoreBrowseService/GetItems/v1` in batches of 80 with `include_basic_info: true` (this returns `name`), upserts them into `app_price_cache` with the name, and treats a failed fetch as "unknown": the app ID is simply absent from the map). `shareable` means `!is_free && !family_sharing_excluded`.

- [ ] **Step 1: Write the failing tests** for `shareableGains`: an app ID missing from the map is dropped; `shareable: false` is dropped; the rest keep input order.
- [ ] **Step 2: Run** `node --experimental-strip-types --test src/lib/lfg-games.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** both functions. Do not edit `steam.ts`; its price-cache helpers are private and do not capture names, so `lookupAppInfo` does its own small fetch.
- [ ] **Step 4: Run** the test, then `npx next typegen && npx tsc --noEmit`. Expected: PASS, no type errors.
- [ ] **Step 5: Commit** `feat(lfg): shareable-game lookup for match gains`

### Task 4: Match store

**Files:**
- Create: `src/lib/lfg-match-store.ts`

**Interfaces:**
- Consumes: `MatchProfile`, `Candidate`, `MatchStatus`, `Side`, `Response` (Task 1); `SteamFamDb`.
- Produces:
  - `loadActiveProfiles(db: SteamFamDb): Promise<Array<MatchProfile & { contactSteamId64: string; discordUserId: string }>>` (all `active` rows; `contactSteamId64` is the solo's `steam_id64` or the family owner's `owner_steam_id64`)
  - `loadPairKeys(db: SteamFamDb): Promise<Set<string>>` (every existing `${a_profile_id}:${b_profile_id}` including passed and expired)
  - `loadMatchLoad(db: SteamFamDb): Promise<{ openCount: Map<string, number>; createdToday: Map<string, number> }>` (open = `notified`; today = `created_at` on the current UTC date)
  - `insertMatch(db: SteamFamDb, m: { aId: string; bId: string; score: number; aGains: { count: number; appids: number[] }; bGains: { count: number; appids: number[] } }): Promise<string | null>` (returns the new id; a unique violation `23505` returns `null`; sets `status: "notified"`, `a_notified_at`, `b_notified_at`)
  - `loadMatchForResponse(db: SteamFamDb, matchId: string): Promise<{ id: string; status: MatchStatus; aResponse: Response | null; bResponse: Response | null; a: SideInfo; b: SideInfo } | null>` where `SideInfo = { profileId: string; kind: "solo" | "family"; contactSteamId64: string; discordUserId: string }`
  - `recordResponse(db: SteamFamDb, matchId: string, side: Side, response: Response): Promise<boolean>` (sets only that side's response column, guarded by `status = 'notified'` and that column `IS NULL`; true when a row changed)
  - `finalizeMatch(db: SteamFamDb, matchId: string, next: "matched" | "passed"): Promise<boolean>` (`UPDATE ... SET status = next WHERE id = ? AND status = 'notified'`; true only for the caller that actually changed it, so only that caller creates reveal items)
  - `expireOldMatches(db: SteamFamDb, olderThanIso: string): Promise<string[]>` (sets `expired` on `notified` matches created before the cutoff; returns their ids)

- [ ] **Step 1: Implement** in the style of `src/lib/inbox-store.ts` (private `fail()` helper).
- [ ] **Step 2: Run** `npx next typegen && npx tsc --noEmit`. Expected: no errors.
- [ ] **Step 3: Commit** `feat(lfg): match store`

### Task 5: Matcher, refresh job and cron route

**Files:**
- Create: `src/lib/lfg-matcher.ts`
- Create: `src/lib/cron-auth.ts`
- Create: `src/app/api/cron/lfg/route.ts`

**Interfaces:**
- Consumes: Tasks 1 to 4; `createMatchItems` from Task 7 (create the match inbox items there, called here); `fetchLfgSteamSnapshot` from `src/lib/lfg-steam.ts`; `setProfileStatus` from `src/lib/lfg-store.ts`.
- Produces:
  - `isCronAuthorized(req: NextRequest): boolean` in `src/lib/cron-auth.ts` (same Bearer and `CRON_SECRET` / service-role-key logic as `src/app/api/cron/snapshots/route.ts`; copy it, do not refactor that route)
  - `refreshProfiles(db: SteamFamDb, apiKey: string, opts: { maxCalls: number }): Promise<{ refreshed: number; pausedPrivate: number }>`: re-snapshots the oldest `data_refreshed_at` active profiles; a family counts as its member count against `maxCalls` (default 25 in the route); a profile that is no longer `allPublic` is set `paused` with reason `private`; otherwise owned and wishlist app IDs and `data_refreshed_at` are updated.
  - `runMatching(db: SteamFamDb, today: string): Promise<{ created: number }>`: for each country, for each pair passing `isPairAllowed` and not already in `loadPairKeys`, compute `gainsFor` both ways, drop non-shareable app IDs through `lookupAppInfo` / `shareableGains` (only on the gains), score, then `selectNewMatches` with caps 3 and 3, `insertMatch`, then `createMatchItems`.
  - `POST /api/cron/lfg`: 401 without the Bearer secret; otherwise runs `refreshProfiles`, then `expireOldMatches` (7 days, closing their inbox items), then `runMatching`, and returns the counts as JSON.

- [ ] **Step 1: Implement** the three files.
- [ ] **Step 2: Run** `npx next typegen && npx tsc --noEmit && npm run lint`. Expected: clean.
- [ ] **Step 3: Verify the guard by hand** with `npm run dev`: `curl -i -X POST http://localhost:3000/api/cron/lfg` returns 401.
- [ ] **Step 4: Commit** `feat(lfg): daily refresh and matching job`

### Task 6: Respond route

**Files:**
- Create: `src/app/api/me/matches/respond/route.ts`

**Interfaces:**
- Consumes: Tasks 1 and 4; `createRevealItems`, `closeMatchItems` from Task 7; `setProfileStatus` from `src/lib/lfg-store.ts`.
- Produces: `POST /api/me/matches/respond` with body `{ matchId: string; response: "accept" | "pass" }`. 401 when signed out; 400 on a non-UUID `matchId` or other `response`; 404 `match_not_found` when the match or either profile is gone, or the caller is not the contact of either side (also closes the caller's stale item); 409 `closed` when `decideResponse` says so. Otherwise: `recordResponse`; re-read; if the other side passed or this is a pass, `finalizeMatch(..., "passed")` and `closeMatchItems`; if both accepted and `finalizeMatch(..., "matched")` returned true, create reveal items for both sides, pause the solo profile(s) with reason `matched`, and close both offer items. Returns `{ ok: true, status }`. Rate limit 10 per minute per IP.

- [ ] **Step 1: Implement** the route, deriving the side from the signed-in Steam ID (compare to each side's `contactSteamId64`), never from the body.
- [ ] **Step 2: Run** `npx next typegen && npx tsc --noEmit && npm run lint`. Expected: clean.
- [ ] **Step 3: Verify the guards by hand:** signed-out POST returns 401; a non-UUID `matchId` returns 400 (needs a session, so check the 401 only and cover the rest through Task 1's tests).
- [ ] **Step 4: Commit** `feat(lfg): accept and pass route`

### Task 7: Inbox items for matches

**Files:**
- Modify: `src/lib/inbox.ts`, `src/lib/inbox-store.ts`, `src/lib/inbox.test.ts`
- Modify: `discord-bot/src/inbox-dm.ts`, `discord-bot/src/inbox-dm.test.ts`

**Interfaces:**
- Produces in `src/lib/inbox.ts`: widen `InboxItemType` to `"waitlist_added" | "match_offer" | "match_revealed"`; make `InboxItemView` a discriminated union on `type`:
  - `waitlist_added`: unchanged (`family: { id; name }`).
  - `match_offer`: `{ match: { id: string; country: string; otherKind: "solo" | "family"; seats: OpenSeat[] | null; youGain: { count: number; examples: string[] }; theyGain: { count: number; examples: string[] } } }` and nothing else about the other side.
  - `match_revealed`: `{ match: { id: string; country: string; contactDiscord: string | null; steamProfileUrl: string; canResume: boolean } }`.
  - `inboxDmText(type)` returns generic text per type: `match_offer`: `"You have a new LFG match on SteamFT. Open the site to see it and answer: https://steamft.com"`; `match_revealed`: `"Both of you said yes on SteamFT. Open the site to see how to reach each other: https://steamft.com"`.
- Produces in `src/lib/inbox-store.ts`: `createMatchItems(db, matchId, recipients: [string, string]): Promise<void>` (two `match_offer` items, ref_type `match`); `createRevealItems(db, matchId, recipients: [string, string]): Promise<void>`; `closeMatchItems(db, matchId): Promise<void>` (sets both sides' open items for that match `done` and retires pending DMs); `listInboxItems` also loads match items: for `match_offer` build the card from the match row and `lookupAppInfo` names (use the viewer's side to orient `youGain` / `theyGain`), drop items whose match is no longer `notified`; for `match_revealed` include the other side's Discord username (`discord_links.discord_username` by `discord_user_id`) and `https://steamcommunity.com/profiles/<other contactSteamId64>`; set `canResume` only for a solo viewer.
- Bot: `buildInboxDm(type)` handles all three types with the same strings; `PendingInboxDm.type` and the poller's `listPending` mapping read the real `type` column instead of the constant `"waitlist_added"`.

- [ ] **Step 1: Write the failing tests:** `inboxDmText` for each new type equals its exact string, contains `https://steamft.com`, has no em-dash and no digits-only IDs; the bot's `buildInboxDm` returns the identical strings; a pure helper `orientCard(viewerSide, aGains, bGains)` (add to `src/lib/inbox.ts`) returns `youGain` from the viewer's own gains and never includes the other side's identifiers (assert the returned object has exactly the keys `youGain` and `theyGain`).
- [ ] **Step 2: Run** `node --experimental-strip-types --test src/lib/inbox.test.ts` and `cd discord-bot && npx tsx --test src/inbox-dm.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the types, helper, store functions and bot changes.
- [ ] **Step 4: Run** both test commands, `npx next typegen && npx tsc --noEmit`, `cd discord-bot && npx tsc --noEmit`. Expected: PASS, no errors.
- [ ] **Step 5: Commit** `feat(lfg): match offers and reveals in the inbox`

### Task 8: Bell UI for matches

**Files:**
- Modify: `src/components/InboxBell.tsx`

**Interfaces:**
- Consumes: `InboxItemView` (Task 7); `POST /api/me/matches/respond` (Task 6); `PATCH /api/lfg/profile` with `{ action: "resume" }` (exists).
- Produces: the panel renders three item kinds. `match_offer`: `A player in {country}` or `A family with {n} open seat(s) in {country}`, "You'd unlock {n} games on your wishlist" with up to 5 titles, "They'd unlock {n} on theirs", and **Accept** (primary) and **Pass** buttons that call the respond route, then drop the item and show the result. `match_revealed`: the other side's Discord username (or "Discord username not available"), a link to their Steam profile, and for `canResume` a **Keep looking** button that PATCHes resume. Keep the existing `waitlist_added` rendering. On a 409 or 404 from respond, drop the item and show "This match closed." Use the existing `btn` / `primaryBtn` classes, no em-dashes, explicit white text on red buttons.

- [ ] **Step 1: Implement** the three renderers (split into small subcomponents inside the file or a sibling file if the bell exceeds about 300 lines).
- [ ] **Step 2: Run** `npx tsc --noEmit && npm run lint && npm run build`. Expected: clean.
- [ ] **Step 3: Visual check** with a throwaway harness page that mocks `/api/me/inbox` (as was done for the v1.4.0 bell; delete it afterward and do not commit it) at 390px and 1440px in the dark and `daylight-clean` themes: nothing clipped, both buttons visible, readable in light.
- [ ] **Step 4: Commit** `feat(lfg): match cards in the bell`

### Task 9: Copy, privacy, changelog

**Files:**
- Modify: `src/app/privacy/page.tsx`, `CHANGELOG.md`, `package.json` (version `1.6.0`)
- Modify: the LFG done screen copy in `src/components/lfg/FindFamilyWizard.tsx` (it says matching opens in a later release), and `src/components/lfg/SeatListingCard.tsx` if it has the same line
- Modify: `docs/superpowers/specs/2026-12-09-lfg-and-onboarding-design.md` (add a dated note under Non-goals: the on-site inbox is no longer a non-goal and match cards live there)

- [ ] **Step 1: Edit** the privacy LFG section so it matches reality: match history (who was suggested to whom and each answer) is kept as ids and timestamps; handles are revealed only after both accept; matches expire after 7 days.
- [ ] **Step 2: Add** the `## [v1.6.0] - <date>` changelog section (Added: matching, match cards in the inbox, daily refresh; Notes: caps of 3 new matches per day, matches expire after 7 days) and bump `package.json`.
- [ ] **Step 3: Run** `npm test`, `npm run lint`, `npx tsc --noEmit`, `npm run build`. Expected: all clean (this includes `scripts/changelog.test.mjs`).
- [ ] **Step 4: Commit** `docs: LFG matching copy, privacy and changelog`

### Task 10: Ship (needs Mario's go-ahead and Tailscale on)

- [ ] **Step 1: Ask Mario.** Then apply `012_lfg_matching_inbox.sql` on VM 110 (`ssh pve`, `qm guest exec 110 --pass-stdin 1 -- docker exec -i supabase-db psql -U postgres -v ON_ERROR_STOP=1 -1 -f -`, append `NOTIFY pgrst, 'reload schema';`) and check the new CHECK constraints.
- [ ] **Step 2: Merge to `main` and push**; confirm the Vercel deploy is `READY` and `get_runtime_errors` is empty (use the Vercel connector; `curl` from the Main PC fails its certificate check).
- [ ] **Step 3: CT 104:** `git pull --ff-only`, `npm run build` in `discord-bot`, `systemctl restart steamfam-bot`; add a daily `steamfam-lfg.service` and `.timer` modeled on `steamfam-snapshots.*` that POSTs `https://steamft.com/api/cron/lfg` with the same Bearer secret; run it once by hand and read the JSON counts.
- [ ] **Step 4: `npm run release`** for `v1.6.0` (dry run first).
- [ ] **Step 5: Live check with Mario:** two test accounts in one country, one solo and one family with an open seat, both fully public, each wanting something the other owns: the cron creates a match, both see the card in the bell, both Accept, and each sees the other's Discord name and Steam link.
