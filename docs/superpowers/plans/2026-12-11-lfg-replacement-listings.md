# LFG Replacement Listings and Optional Join Dates Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a full (6/6) family list on LFG to replace one member, with the owner choosing whether to tell that member, and stop requiring join dates when saving a family (require them only when listing on LFG).

**Architecture:** The seat a replacement opens is computed from the replaced member's join date (Steam locks a seat until one year after the departing member joined), stored in the existing `open_seats` JSON so the phase 2 matcher needs no change. Which member is being replaced is private: a new column on the family's `lfg_profiles` row, never in any public view. If the owner opts in, the member gets an informational inbox item (`replacement_notice`) with the usual generic Discord DM pointer.

**Tech Stack:** Next.js 16 App Router, TypeScript, Supabase (`steamfam` schema), `node:test` via `node --experimental-strip-types`, `discord.js` v14 (bot).

**Specs:** `docs/superpowers/specs/2026-12-09-lfg-and-onboarding-design.md` (family listing, section 2) and `docs/superpowers/specs/2026-12-11-waitlists-and-inbox-design.md` (the inbox). Where they conflict, "Decisions made" below wins.

**Order:** this plan ships before `2026-12-11-lfg-phase2-matching.md` (its migration is `011`; phase 2's is `012` and must keep this plan's `replacement_notice` type in its CHECK).

## Decisions made

Mario decided the first three; the rest are Claude's calls.

- **Mario:** full families can list "looking to replace one member". The owner picks which member.
- **Mario:** the owner chooses whether to tell that member (a checkbox, off by default). The others will probably tell them anyway.
- **Mario:** join dates stop being required when creating or saving a family (this reverses part of v1.3.1, where they were mandatory for every active member). They are required only to list on LFG.
- **Join dates at listing:** every active member needs a valid join date to list, for both kinds of listing (open seats and replacement). Saving with some dates filled and some blank is fine; a filled date must still be a real date not in the future. Families saved before this change keep working.
- **Seat unlock date for a replacement:** replaced member's join date plus one year. If that date is today or earlier, the seat is "free now" (`unlocksOn: null`), matching `parseOpenSeats`.
- **Default pick:** the owner sees the member with the lowest contribution share pre-selected, taken from the family's latest `monthly_snapshots.member_breakdown` (`sharePercent`, matched by `steamId64`). No snapshot or fewer than two members with a share means no default. The owner can change it.
- **The replaced member is never named in any public or match view.** Only the owner and, if the owner opted in, the member see it.
- **A replacement listing is removed** when the owner deletes the listing (existing DELETE) or switches to open-seats mode; the member's notice then closes by itself.
- **Out of scope:** matching changes (phase 2 plan), a Waitlists tab, automatic detection that the member actually left Steam.

## Global Constraints

- Read `node_modules/next/dist/docs/` before writing route or page code (`AGENTS.md`).
- No em-dashes in any UI or DM text. Light theme: explicit `text-[#FFFFFF]` on colored elements.
- DM text is generic: it must not mention replacing, the family, or the owner.
- Only the family owner can create, change or delete a listing. The replaced member's Steam ID is returned only to the owner.
- Migrations are applied by hand on VM 110 (`ssh pve`, `qm guest exec 110 ...`, then `NOTIFY pgrst, 'reload schema'`). Shipping needs Mario's go-ahead and Tailscale on.
- Do not change `src/app/api/cron/snapshots/route.ts`.

## Review Focus

- Saving a roster with all join dates blank succeeds; a filled but invalid or future date is still rejected (Task 2).
- Listing (either kind) with any active member's join date missing is refused and names who is missing (Task 3).
- A replacement listing with fewer than 6 members, or naming someone who is not an active member, is refused (Task 1, Task 3).
- The replaced member's identity never appears in the GET response for a non-owner, in any inbox item for anyone but that member, or in the DM text (Task 3, Task 4).
- If the owner did not opt in, nobody is notified (Task 3).
- A member whose notice is open and whose family drops the replacement listing sees the notice disappear instead of a stale message (Task 4).

---

### Task 1: Pure rules

**Files:**
- Create: `src/lib/lfg-replace.ts`
- Test: `src/lib/lfg-replace.test.ts`
- Modify: `package.json` (add the test file to the `test` script)

**Interfaces:**
- Produces:
  - `replacementSeat(joinDate: string, today: string): OpenSeat` (`{ unlocksOn: null }` when join date plus one year is on or before `today`, else `{ unlocksOn: <that ISO date> }`; `OpenSeat` is from `src/lib/lfg.ts`)
  - `missingJoinDates(members: Array<{ name: string; joinDate?: string | null }>, today: string): string[]` (names whose date is blank or not a valid date up to `today`; reuse `isValidJoinDate` from `src/lib/join-dates.ts`)
  - `suggestWeakest(breakdown: Array<{ steamId64?: string | null; sharePercent?: number | null }>, activeSteamIds: string[]): string | null` (lowest `sharePercent` among active members with a number; null when fewer than two have one; ties go to the first in `activeSteamIds` order)
  - `parseReplacementInput(raw: unknown, args: { activeMembers: Array<{ steamId64: string | null }> }): { replaceSteamId64: string; notify: boolean } | { error: string }` (requires exactly 6 active members, `replaceSteamId64` a string equal to one member's `steamId64`, `notify` a boolean defaulting to false)

- [ ] **Step 1: Write the failing tests** (dynamic-import pattern of `src/lib/inbox.test.ts`):
  - `replacementSeat("2026-06-01", "2026-12-11")` is `{ unlocksOn: "2027-06-01" }`; `replacementSeat("2025-12-11", "2026-12-11")` is `{ unlocksOn: null }`; `replacementSeat("2025-12-12", "2026-12-11")` is `{ unlocksOn: "2026-12-12" }`.
  - `missingJoinDates`: blank, `null`, `"nope"` and a future date are all reported by name; valid ones are not.
  - `suggestWeakest`: picks the lowest share; ignores entries whose `steamId64` is not in `activeSteamIds`; returns `null` for one entry or none.
  - `parseReplacementInput`: 5 members gives an error; a Steam ID not on the roster gives an error; `notify` omitted gives `false`; a valid input returns the ID.
- [ ] **Step 2: Run** `node --experimental-strip-types --test src/lib/lfg-replace.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** the four functions.
- [ ] **Step 4: Run** the same command. Expected: all PASS.
- [ ] **Step 5: Commit** `feat(lfg): pure rules for replacement listings`

### Task 2: Join dates optional on save, required at listing

**Files:**
- Modify: `src/lib/join-dates.ts`, `src/lib/join-dates.test.ts`
- Modify: `src/app/api/families/route.ts`, `src/app/api/families/[slug]/route.ts`
- Modify: `src/components/MemberEditorModal.tsx`, `src/components/FamilyLaunchpad.tsx` (and `SaveFamilyModal.tsx` if it blocks on dates)

**Interfaces:**
- Produces in `join-dates.ts`: `validateFilledJoinDates(members: Array<{ name: string; joinDate?: string | null }>, today: string): { ok: true } | { ok: false; error: string; names: string[] }` (blank or missing dates pass; a filled date must satisfy `isValidJoinDate`; the error text says "Check the join date for: ..."). Keep `validateJoinDates` unchanged for the listing check; update the file's header comment to say dates are optional on save and required to list on LFG.
- Consumes: the two save routes switch from `validateJoinDates` to `validateFilledJoinDates` (same `invalid_join_dates` code); the two editors stop blocking save on blank dates but still block on a filled invalid date, and their copy says dates are optional but needed to list on LFG. Keep `JoinDateGuide`.

- [ ] **Step 1: Write the failing tests** in `join-dates.test.ts`: blank, `null` and missing dates pass `validateFilledJoinDates`; a malformed date and a future date still fail with their names; the existing `validateJoinDates` tests still pass unchanged.
- [ ] **Step 2: Run** `node --experimental-strip-types --test src/lib/join-dates.test.ts`. Expected: FAIL (`validateFilledJoinDates` missing).
- [ ] **Step 3: Implement** the function, switch the two routes, and relax the two editors.
- [ ] **Step 4: Run** `npm test`, `npx next typegen && npx tsc --noEmit`, `npm run lint`. Expected: clean.
- [ ] **Step 5: Commit** `feat: join dates are optional on save and required to list on LFG`

### Task 3: Migration and family listing API

**Files:**
- Create: `supabase/migrations/011_lfg_replacement.sql`
- Modify: `src/app/api/lfg/family-listing/route.ts`, `src/lib/lfg-store.ts`

**Interfaces:**
- Migration: `ALTER TABLE steamfam.lfg_profiles ADD COLUMN IF NOT EXISTS replace_member_steam_id64 TEXT;` and widen `inbox_items` CHECK constraints so `type` also allows `'replacement_notice'` (drop and recreate `inbox_items_type_check`; confirm its real name with `\d steamfam.inbox_items`). Idempotent.
- `lfg-store.ts`: `LfgProfileRow` gains `replaceMemberSteamId64: string | null`; `upsertFamilyListing` accepts an optional `replaceMemberSteamId64` and writes it (null clears it).
- Family listing route: `loadOwnedFamily` also selects each member's `join_date` and returns it as `joinDate`.
  - `GET` additionally returns, for the owner only: each member's `joinDate`, `suggestedReplaceSteamId64` (from `suggestWeakest` over the latest `monthly_snapshots.member_breakdown` row for the family), and the listing's `replaceMemberSteamId64`.
  - `POST` body gains `mode: "open_seats" | "replace_member"` (default `open_seats`), `replaceSteamId64?: string`, `notify?: boolean`. For both modes, refuse with 412 `join_dates_missing` and `{ missing: string[] }` when `missingJoinDates` is non-empty. For `replace_member`: use `parseReplacementInput`, compute `[replacementSeat(joinDate, todayIso())]` for the chosen member and store it as `open_seats`, and store `replaceMemberSteamId64`; the existing country, Discord, membership-confirmation, member-public and rate-limit checks all still apply. For `open_seats`: unchanged except it writes `replaceMemberSteamId64: null`. After a successful `replace_member` save with `notify` true and the chosen member not being the owner, call `createReplacementNotice` (Task 4) inside a try/catch that logs and never fails the save.

- [ ] **Step 1: Write the migration** and read it against `010_inbox_items.sql`. It is applied in Task 7.
- [ ] **Step 2: Implement** the store and route changes.
- [ ] **Step 3: Run** `npx next typegen && npx tsc --noEmit && npm run lint && npm test`. Expected: clean.
- [ ] **Step 4: Commit** `feat(lfg): replacement listings for full families`

### Task 4: Replacement notice in the inbox

**Files:**
- Modify: `src/lib/inbox.ts`, `src/lib/inbox.test.ts`, `src/lib/inbox-store.ts`
- Create: `src/app/api/me/inbox/dismiss/route.ts`
- Modify: `discord-bot/src/inbox-dm.ts`, `discord-bot/src/inbox-dm.test.ts`

**Interfaces:**
- `inbox.ts`: widen `InboxItemType` to include `"replacement_notice"`; add its view `{ type: "replacement_notice"; id; state; createdAt; family: { id: string; name: string } }`; `inboxDmText("replacement_notice")` returns `"You have a new notice about your Steam Family on SteamFT. Open the site to read it: https://steamft.com"`.
- `inbox-store.ts`: `createReplacementNotice(db: SteamFamDb, familyId: string, memberSteamId64: string): Promise<void>` (one `replacement_notice` item, ref_type `family`, unique-violation ignored); `listInboxItems` includes these items and treats one as stale (closes it) unless the family's `lfg_profiles` row still has `replace_member_steam_id64` equal to the recipient; `dismissInboxItem(db: SteamFamDb, steamId64: string, id: string): Promise<void>` (sets the caller's own item `done`).
- Route `POST /api/me/inbox/dismiss` body `{ id: string }` (UUID, else 400); 401 signed out; scoped to the caller; returns `{ ok: true }`; rate limit 30 per minute per IP.
- Bot: `buildInboxDm` and the poller's type mapping accept the new type with the same string.

- [ ] **Step 1: Write the failing tests:** `inboxDmText("replacement_notice")` equals the exact string, contains `https://steamft.com`, has no em-dash, and does not contain the words "replace" or "family name"; the bot's `buildInboxDm("replacement_notice")` returns the identical string.
- [ ] **Step 2: Run** `node --experimental-strip-types --test src/lib/inbox.test.ts` and `cd discord-bot && npx tsx --test src/inbox-dm.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the types, store functions, route and bot change.
- [ ] **Step 4: Run** both test commands, `npx next typegen && npx tsc --noEmit`, and `cd discord-bot && npx tsc --noEmit`. Expected: PASS, no errors.
- [ ] **Step 5: Commit** `feat(inbox): replacement notice for the replaced member`

### Task 5: Listing card and bell UI

**Files:**
- Modify: `src/components/lfg/SeatListingCard.tsx`, `src/components/InboxBell.tsx`

**Interfaces:**
- Consumes: the Task 3 `GET` and `POST` shapes; `POST /api/me/inbox/dismiss` (Task 4).
- Produces: in the card, when the family has 6 active members, show a **Replace a member** mode instead of the open-seats editor: a member picker (the suggested weakest pre-selected and labelled "lowest contribution"), a "Tell them" checkbox (off by default, helper text: they will see a notice in their inbox), and the computed result ("Seat opens on {date}" or "Seat is free now") from the chosen member's join date. When any active member's join date is missing, show "Add join dates to list: {names}" with a link to the roster editor and disable the save button; this applies to the open-seats mode too. In the bell, render `replacement_notice` as `The owner of "{family.name}" is looking for someone to take your seat.` with a **Dismiss** button that calls the dismiss route and drops the item. No em-dashes; explicit white text on red buttons.

- [ ] **Step 1: Implement** the card changes and the bell renderer.
- [ ] **Step 2: Run** `npx tsc --noEmit && npm run lint && npm run build`. Expected: clean.
- [ ] **Step 3: Visual check** with a throwaway harness page that mocks the APIs (delete it afterward, do not commit) at 390px and 1440px in the dark and `daylight-clean` themes: picker, checkbox, computed date and Dismiss all visible and readable.
- [ ] **Step 4: Commit** `feat(lfg): replace-a-member mode and notice in the UI`

### Task 6: Copy, privacy, changelog

**Files:**
- Modify: `src/app/privacy/page.tsx`, `CHANGELOG.md`, `package.json` (version `1.5.0`), and any UI copy that says join dates are required (the join-date guide intro, editor labels)

- [ ] **Step 1: Edit** the privacy LFG section: a family can list to replace a member; who is replaced is visible only to the owner and, if the owner chooses, that member; it is never shown in matches.
- [ ] **Step 2: Add** `## [v1.5.0] - <date>` to the changelog: Added: replace-a-member listings for full families; Changed: join dates are optional when saving a family and required only to list on LFG (a deliberate reversal of v1.3.1's "required" rule).
- [ ] **Step 3: Run** `npm test`, `npm run lint`, `npx tsc --noEmit`, `npm run build`. Expected: all clean (includes `scripts/changelog.test.mjs`).
- [ ] **Step 4: Commit** `docs: replacement listings and optional join dates`

### Task 7: Ship (needs Mario's go-ahead and Tailscale on)

- [ ] **Step 1: Ask Mario.** Then apply `011_lfg_replacement.sql` on VM 110 (`ssh pve`, `qm guest exec 110 --pass-stdin 1 -- docker exec -i supabase-db psql -U postgres -v ON_ERROR_STOP=1 -1 -f -`, append `NOTIFY pgrst, 'reload schema';`) and check the column and the new CHECK.
- [ ] **Step 2: Merge to `main` and push**; confirm the Vercel deploy is `READY` and `get_runtime_errors` is empty (use the Vercel connector; `curl` from the Main PC fails its certificate check).
- [ ] **Step 3: CT 104, immediately after Step 2:** `git pull --ff-only`, `npm run build` in `discord-bot`, `systemctl restart steamfam-bot`; confirm both pollers start. CT 104 can only get the new bot code from `main`, so Steps 2 and 3 run back to back. Until the bot is restarted the old bot would send the waitlist DM for a replacement notice, so do not use or announce the feature before this step is done. Migration 011 (Step 1) must already be applied, or the family listing routes fail.
- [ ] **Step 4: `npm run release`** for `v1.5.0` (dry run first).
- [ ] **Step 5: Live check with Mario:** a 6/6 family owner lists to replace a member with "Tell them" on; the member sees the notice in the bell and can dismiss it; with "Tell them" off nothing appears for the member; saving a family with blank join dates works, and listing without them is refused with the names.
