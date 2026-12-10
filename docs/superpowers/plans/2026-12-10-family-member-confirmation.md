# Family Member Confirmation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stop strangers from adding someone's Steam ID to a family and locking them out of LFG or of creating their own family, by requiring each active member to confirm through an invite link before a family can list open seats.

**Architecture:** Tracking stays open (the owner can still add any Steam ID to the roster). A new `family_member_confirmations` table records who consented, keyed by `(family_id, steam_id64)` because the family PUT route deletes and re-inserts every `family_members` row. The owner is implicitly confirmed. A secret per-family invite token lets a roster member sign in with Steam on `/join/[token]` and confirm themselves. A member can also decline (remove themselves from) a family they did not agree to. LFG gating counts only confirmed memberships.

**Tech Stack:** Next.js 16.4.6 (read the relevant guide in `node_modules/next/dist/docs/` before writing routes or pages, see `AGENTS.md`), React 19, Tailwind 4, Supabase (`steamfam` schema, service role), `node --test` with `--experimental-strip-types`.

**Spec:** No separate spec. Binding authority is the "Gap found" decision in the vault note `work/active/Steam Family Tracker.md` (2026-12-10): tracking stays open, LFG requires every member to confirm through an invite link, done before LFG phase 2. Parent design: `docs/superpowers/specs/2026-12-09-lfg-and-onboarding-design.md`.

## Global Constraints

- No em-dashes (`—`) in any UI copy, API error text, or commit message.
- No Claude attribution in commits (no `Co-Authored-By`, no session lines).
- Tracker features must keep working for unconfirmed members; only LFG enforces confirmation.
- Confirmation never creates a membership: the invite link only confirms a Steam account that is already an active (non-waitlist) roster member with a resolved `steam_id64`.
- The owner (`families.owner_steam_id64`) counts as confirmed without a row.
- Waitlist members do not need to confirm.
- Join dates are mandatory for every active member (owner included) when creating or saving a family; waitlist members are exempt. Format `YYYY-MM-DD`, a real calendar date, not in the future. A manually added row starts blank. The only allowed default is today, when a waitlisted member is promoted into an active seat.
- One shared `JoinDateGuide` component explains where to find join dates, and is used wherever a join date or a seat unlock date is requested.
- The Discord announcement (`.github/workflows/discord-release.yml`) fires only on `release: published`. A version bump or a git tag alone announces nothing.
- Invite tokens are secret: 32 random bytes, base64url, never logged, never returned to anyone but the owner.
- New tables follow the existing pattern: `ENABLE ROW LEVEL SECURITY`, revoke from `anon, authenticated`, grant all to `service_role`. Migration must be idempotent.
- All new API responses use `Cache-Control: no-store` (reuse `lfgJson` / `lfgError` from `src/lib/lfg-api.ts`).
- Do not backfill confirmations for existing families: consent cannot be inferred.
- The `test` script in `package.json` is the gate; append every new test file to it.

## Review Focus

1. **Roster edit wipes or revives consent:** the family PUT deletes and re-inserts members. A member kept in the roster must stay confirmed, a member removed must lose confirmation (so re-adding them later needs a fresh yes). Pinned in Task 2 (`pruneConfirmations` test) and Task 3 (prune after PUT).
2. **Stranger confirms on someone else's behalf or joins via the link:** confirm must fail for a Steam account not on the roster, for waitlisted accounts, and for an unknown or rotated token (an old token matches no family, so `decideConfirm` receives `family: null`). Pinned in Task 2 (`decideConfirm` tests).
3. **Locked-out person has no way out:** a non-owner on a roster they never agreed to can remove themselves, and the owner cannot be removed this way. Pinned in Task 2 (`decideDecline` tests).
4. **Unresolved member (no `steam_id64`) holds the listing hostage:** such a member can never confirm, so listing must fail with a clear "pending" message naming them instead of silently passing. Pinned in Task 2 (`splitByConfirmation` null-id test).
5. **Existing families with blank join dates, and impossible dates:** a family saved before this change has blank dates and cannot save anything until they are filled in; a typed date like `2026-02-30` or one in the future must be rejected, not stored. Pinned in Task 7 (`validateJoinDates` tests); the editor must show which members are missing a date instead of a bare error.

## Decisions and Out of Scope

- **No grandfathering (decided by Mario, 2026-12-10):** existing rosters are not treated as confirmed. Every family confirms through the invite link before it can list seats.
- **Follow-up plan, not in this one: Waitlists tab and "join now or join a waitlist" in LFG.** (a) A dashboard tab listing the families whose waitlist you are on, using the `waitlistedIn` data that `/api/me/families` already returns, plus the owner's own waitlist. (b) LFG gains an intent choice, "join a family now" (needs a free seat) or "join a waitlist" (for people who want a better family and accept waiting), so the Swap Simulator has real waitlisted people to compare. Delivery decided by Mario, 2026-12-10: a **website inbox** is the record (every waitlist request, match and confirmation prompt is a database row shown when signed in, so it works with DMs off), and the **Discord bot sends a short DM** pointing to it (reuse the `dm_blocked` handling). No Steam bot: a Steam bot can generally only message its friends and a new account is limited until it has spent about $5, so strangers could not be reached. The confirmation invite could later also surface in the inbox. Still needs its own design pass: owner approval of waitlist requests, and what library data a waitlisted person exposes. It builds on this plan's confirmation rules and on LFG phase 2 matching.

---

### Task 1: Migration `009_family_member_confirmations.sql`

**Files:**
- Create: `supabase/migrations/009_family_member_confirmations.sql`

**Interfaces:**
- Produces:
  - `steamfam.families.invite_token TEXT` with a unique partial index `WHERE invite_token IS NOT NULL`.
  - `steamfam.family_member_confirmations(family_id UUID NOT NULL REFERENCES steamfam.families(id) ON DELETE CASCADE, steam_id64 TEXT NOT NULL, confirmed_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (family_id, steam_id64))`, plus an index on `steam_id64`.

- [ ] **Step 1: Write the migration** idempotently (`IF NOT EXISTS` everywhere) with RLS and grants per Global Constraints.
- [ ] **Step 2: Review against `008_lfg.sql` conventions** (no local Postgres is assumed). Expected: same RLS and grant lines, no syntax errors.
- [ ] **Step 3: Commit** `git add supabase/migrations/009_family_member_confirmations.sql && git commit -m "feat(family): add invite token and member confirmations table"`

Applying it on VM 110 happens in Task 9.

---

### Task 2: Pure confirmation logic

**Files:**
- Create: `src/lib/family-confirmation.ts`, `src/lib/family-confirmation.test.ts`
- Modify: `package.json` (append `src/lib/family-confirmation.test.ts` to the `test` script)

**Interfaces:**
- Produces in `family-confirmation.ts`:
  - `export function generateInviteToken(): string` (32 random bytes via `node:crypto`, base64url).
  - `export function isInviteTokenShape(v: unknown): v is string` (string of exactly 43 base64url characters).
  - `export interface RosterMember { steamId64: string | null; name: string }`
  - `export function splitByConfirmation(args: { ownerSteamId64: string | null; members: RosterMember[]; confirmedSteamIds: string[] }): { confirmed: RosterMember[]; pending: RosterMember[] }` (owner and any id in `confirmedSteamIds` are confirmed; a member with `steamId64 === null` is always pending).
  - `export function decideConfirm(args: { family: { ownerSteamId64: string | null } | null; viewerSteamId64: string; activeSteamIds: string[]; waitlistSteamIds: string[] }): { ok: true } | { ok: false; code: "invalid_link" | "not_on_roster" | "waitlisted"; error: string }`.
  - `export function decideDecline(args: { ownerSteamId64: string | null; viewerSteamId64: string; activeSteamIds: string[] }): { ok: true } | { ok: false; code: "not_a_member" | "is_owner"; error: string }`.
  - `export function pruneConfirmations(confirmedSteamIds: string[], activeSteamIds: string[]): string[]` (returns the ids to delete: confirmed ids that are no longer active members).

- [ ] **Step 1: Write failing tests** in `src/lib/family-confirmation.test.ts` (same import style as `lfg.test.ts`):
  - `generateInviteToken`: two calls differ; each passes `isInviteTokenShape`; `isInviteTokenShape("short")` and `isInviteTokenShape(42)` are false.
  - `splitByConfirmation` with owner `"1"`, members `[1, 2, 3, null]`, confirmed `["2"]`: `confirmed` is members 1 and 2, `pending` is member 3 and the null-id member.
  - `decideConfirm`: `family: null` gives `invalid_link`; viewer in neither list gives `not_on_roster`; viewer in `waitlistSteamIds` only gives `waitlisted`; viewer in `activeSteamIds` gives `{ ok: true }`; viewer is the owner and in `activeSteamIds` gives `{ ok: true }`.
  - `decideDecline`: viewer not in `activeSteamIds` gives `not_a_member`; viewer equals owner gives `is_owner`; otherwise `{ ok: true }`.
  - `pruneConfirmations(["1","2","3"], ["2"])` gives `["1","3"]`; `pruneConfirmations([], ["2"])` gives `[]`.
- [ ] **Step 2: Run** `npm test`. Expected: the new tests FAIL (module not found).
- [ ] **Step 3: Implement** the functions above in `src/lib/family-confirmation.ts` (pure, no I/O besides `node:crypto`; error strings are plain sentences without em-dashes).
- [ ] **Step 4: Run** `npm test`. Expected: all tests PASS, including existing ones.
- [ ] **Step 5: Commit** `git add src/lib/family-confirmation.ts src/lib/family-confirmation.test.ts package.json && git commit -m "feat(family): add pure member confirmation logic"`

---

### Task 3: Store, owner invite endpoint, roster-edit pruning

**Files:**
- Create: `src/lib/family-confirmation-store.ts`, `src/app/api/families/[slug]/invite/route.ts`
- Modify: `src/app/api/families/[slug]/route.ts` (PUT handler, after the member rows are inserted successfully)

**Interfaces:**
- Consumes: Task 2 `generateInviteToken`, `pruneConfirmations`; `SteamFamDb` from `src/lib/family-access.ts`.
- Produces in `family-confirmation-store.ts`:
  - `export async function getConfirmedSteamIds(db: SteamFamDb, familyId: string): Promise<string[]>`
  - `export async function addConfirmation(db: SteamFamDb, familyId: string, steamId64: string): Promise<void>` (upsert, idempotent)
  - `export async function removeConfirmations(db: SteamFamDb, familyId: string, steamIds: string[]): Promise<void>`
  - `export async function getOrCreateInviteToken(db: SteamFamDb, familyId: string): Promise<string>`
  - `export async function rotateInviteToken(db: SteamFamDb, familyId: string): Promise<string>` (single UPDATE that overwrites the token)
  - `export async function findFamilyByInviteToken(db: SteamFamDb, token: string): Promise<{ id: string; name: string; ownerSteamId64: string | null } | null>`
- Produces route `/api/families/[slug]/invite`: `GET` returns `{ token }` (creating one on first call), `POST` rotates and returns `{ token }`. Both require the signed-in Steam user to be the family owner (401 not signed in, 403 not owner, 404 unknown slug).

- [ ] **Step 1: Implement the store functions** above with the same `fail(action, message)` error style as `lfg-store.ts`.
- [ ] **Step 2: Implement the invite route** using `getSteamUserFromRequest` and the owner check pattern from the family `DELETE` handler, with `Cache-Control: no-store`.
- [ ] **Step 3: Prune on roster edit.** In the family PUT handler, after a successful member insert, load confirmed ids, compute `pruneConfirmations(confirmed, newActiveSteamIds)` and call `removeConfirmations`. A prune failure must be logged and must not fail the save.
- [ ] **Step 4: Verify** `npm run lint && npx tsc --noEmit && npm test`. Expected: no errors, tests pass.
- [ ] **Step 5: Commit** `git add src/lib/family-confirmation-store.ts "src/app/api/families/[slug]/invite/route.ts" "src/app/api/families/[slug]/route.ts" && git commit -m "feat(family): invite tokens, confirmation store, prune on roster edit"`

---

### Task 4: Confirm through the invite link

**Files:**
- Create: `src/app/api/invites/[token]/route.ts`, `src/app/join/[token]/page.tsx`

**Interfaces:**
- Consumes: Task 2 `decideConfirm`, `isInviteTokenShape`; Task 3 `findFamilyByInviteToken`, `addConfirmation`, `getConfirmedSteamIds`; `getLfgContext`, `lfgJson`, `lfgError` from `src/lib/lfg-api.ts`.
- Produces `/api/invites/[token]`:
  - `GET` returns `{ family: { name: string }, signedIn: boolean, onRoster: boolean, confirmed: boolean }`. Unknown or malformed token returns 404 `invalid_link`. `onRoster` and `confirmed` are only computed for a signed-in viewer.
  - `POST` (signed in) returns 200 `{ confirmed: true, familyName }` after `decideConfirm` passes and `addConfirmation` runs. `decideConfirm` codes map to 404 (`invalid_link`) and 403 (`not_on_roster`, `waitlisted`). Signed out returns 401 `not_signed_in`.
- Produces page `/join/[token]`: client page that loads GET, shows the family name and a confirm button, a "Sign in with Steam" button (returning to `/join/[token]`, same `returnTo` mechanism as `/lfg`) when signed out, and a success state with a link to the home page.

Fixed copy: headline `Confirm your spot`; body `Someone added you to the Steam Family "{name}" on SteamFT. Confirm that this is you and that you are in this family.`; button `Yes, I'm in this family`; not-on-roster message `This Steam account isn't on that family's roster.`; invalid link message `This invite link is no longer valid. Ask the family owner for a new one.`

- [ ] **Step 1: Implement the API route**, loading members from `family_members` (`steam_id64`, `is_waitlist`) for the family found by token and feeding `decideConfirm`.
- [ ] **Step 2: Implement the page** following `src/app/lfg/page.tsx` (read it first for the sign-in and `returnTo` pattern).
- [ ] **Step 3: Verify** `npm run lint && npx tsc --noEmit && npm run build`. Expected: build succeeds and lists `/join/[token]`.
- [ ] **Step 4: Commit** `git add "src/app/api/invites/[token]/route.ts" "src/app/join/[token]/page.tsx" && git commit -m "feat(family): confirm membership through an invite link"`

---

### Task 5: Decline, and LFG gating on confirmation

**Files:**
- Create: `src/app/api/me/memberships/decline/route.ts`
- Modify: `src/lib/lfg-store.ts`, `src/app/api/lfg/profile/route.ts`, `src/app/api/lfg/family-listing/route.ts`, `src/app/api/lfg/check/route.ts`

**Interfaces:**
- Consumes: Task 2 `decideDecline`, `splitByConfirmation`; Task 3 `getConfirmedSteamIds`, `removeConfirmations`, `getOrCreateInviteToken`.
- Produces:
  - `POST /api/me/memberships/decline` with body `{ familyId: string }`: the signed-in user removes their own active `family_members` rows in that family and any confirmation row. `decideDecline` codes map to 404 (`not_a_member`) and 403 (`is_owner`). Returns 200 `{ ok: true }`.
  - In `lfg-store.ts`: `export async function listUnconfirmedMemberships(db: SteamFamDb, steamId64: string): Promise<Array<{ familyId: string; familyName: string }>>` (active roster rows for the account in families it does not own and has not confirmed) and `export async function isConfirmedFamilyMember(db: SteamFamDb, steamId64: string): Promise<boolean>` (owner, or active member with a confirmation row). LFG decisions use `isConfirmedFamilyMember` instead of `isActiveFamilyMember`; remove `isActiveFamilyMember` if nothing else uses it.
  - `POST /api/lfg/profile`: the `already_in_family` 409 fires only for confirmed membership. The check endpoint and the profile route responses include `unconfirmedFamilies: Array<{ familyId: string; familyName: string }>`.
  - `GET /api/lfg/family-listing`: each entry in `members[]` gains `confirmed: boolean` (from `splitByConfirmation`), and the response gains `invite: { token: string }`.
  - `POST /api/lfg/family-listing`: after the Discord checks and before the Steam visibility checks, reject with 412 `members_not_confirmed` and `{ pendingMembers: string[] }` (names) when any active member is pending. Message: `Every member must confirm they're in this family before you can list open seats.`

- [ ] **Step 1: Implement** `listUnconfirmedMemberships` and `isConfirmedFamilyMember` in `lfg-store.ts`, and switch both LFG routes and the check route to them.
- [ ] **Step 2: Implement the decline route**, using `getLfgContext` for the rate limit and deleting the caller's rows only.
- [ ] **Step 3: Gate the family listing POST and extend the GET** as specified.
- [ ] **Step 4: Verify** `npm run lint && npx tsc --noEmit && npm test`. Expected: no errors, tests pass. Then `grep -rn "isActiveFamilyMember" src` returns only intended uses.
- [ ] **Step 5: Commit** the files above by explicit path: `git commit -m "feat(lfg): require confirmed membership, add decline and listing gate"`

---

### Task 6: UI: invite link, pending badges, decline prompt

**Files:**
- Modify: `src/components/lfg/SeatListingCard.tsx`, `src/components/FamilyDashboard.tsx` (roster area only), the wizard component that renders the `already_in_family` state (find it with `grep -rn already_in_family src`), `CHANGELOG.md`, `package.json` (version `1.3.1`)

**Interfaces:**
- Consumes: Task 5 response fields (`members[].confirmed`, `invite.token`, `members_not_confirmed`, `unconfirmedFamilies`), Task 3 `POST /api/families/[slug]/invite` (rotate), Task 5 decline endpoint.

- [ ] **Step 1: SeatListingCard.** Show a `Waiting for confirmation` badge on each pending member, a `Copy invite link` button (`{origin}/join/{token}`) and a `New link` button that rotates the token. Disable submit while any member is pending, with the copy `Send the invite link to each pending member. They sign in with Steam and confirm.`
- [ ] **Step 2: Decline prompt.** Where the wizard says the account is already in a family, if `unconfirmedFamilies` is non-empty show `Someone added you to "{familyName}". Not your family?` with a `Remove me from it` button that calls the decline endpoint and re-runs the check.
- [ ] **Step 3: Dashboard roster hint.** Owner only, a muted line under members that are not confirmed: `Not confirmed yet. Needed only for LFG.` No tracker behavior changes.
- [ ] **Step 4: Release notes.** Add a `1.3.1` entry to `CHANGELOG.md` and bump `version` in `package.json`.
- [ ] **Step 5: Verify** `npm run lint && npx tsc --noEmit && npm test && npm run build`. Expected: all green.
- [ ] **Step 6: Visual check** with `npm run dev`: open `/lfg` signed out and `/join/not-a-token`. Expected: the sign-in prompt and the invalid-link message render with no console errors.
- [ ] **Step 7: Commit** the files above by explicit path: `git commit -m "feat(lfg): invite link, pending badges and decline prompt"`

---

### Task 7: Mandatory join dates and the "where do I find them" guide

**Files:**
- Create: `src/lib/join-dates.ts`, `src/lib/join-dates.test.ts`, `src/components/JoinDateGuide.tsx`
- Modify: `package.json` (append `src/lib/join-dates.test.ts` to the `test` script), `src/app/api/families/route.ts` (POST), `src/app/api/families/[slug]/route.ts` (PUT), `src/components/FamilyLaunchpad.tsx`, `src/components/MemberEditorModal.tsx`, `src/components/lfg/SeatListingCard.tsx`, `CHANGELOG.md` (add to the `1.3.1` entry)

**Interfaces:**
- Produces:
  - `export function validateJoinDates(members: Array<{ name: string; joinDate?: string | null }>, today: string): { ok: true } | { ok: false; error: string; names: string[] }` (`names` lists every member that is blank or invalid; `today` is `YYYY-MM-DD`).
  - `export function JoinDateGuide(): JSX.Element` (a collapsed-by-default "Where do I find join dates?" panel, no props).
  - API: `POST /api/families` and `PUT /api/families/[slug]` (only when `members` is present) respond 400 `{ error, code: "invalid_join_dates", names }` for active members only.

- [ ] **Step 1: Write failing tests** in `src/lib/join-dates.test.ts`: all valid gives `{ ok: true }`; `undefined`, `null`, `""` and `"   "` each fail and appear in `names`; `"2026-02-30"`, `"2026-13-40"` and `"26-01-05"` fail; `"2027-01-01"` with `today = "2026-12-10"` fails; `"2026-12-10"` (today) passes; two bad members out of four returns exactly those two names; `error` contains the names and no em-dash.
- [ ] **Step 2: Run** `npm test`. Expected: the new tests FAIL (module not found).
- [ ] **Step 3: Implement `validateJoinDates`** in `src/lib/join-dates.ts` (pure). Error text: `Add a join date for every member: {names}. You can find them in Steam under Family Management.`
- [ ] **Step 4: Run** `npm test`. Expected: all tests PASS.
- [ ] **Step 5: Enforce on the server.** Call `validateJoinDates` on the active members in both family handlers (waitlist exempt), before any write, using `todayIso()` from `src/lib/lfg-api.ts` or an equivalent `new Date().toISOString().slice(0, 10)`.
- [ ] **Step 6: Enforce in the UI.** In `FamilyLaunchpad.tsx` and `MemberEditorModal.tsx`: change the "Join dates (optional)" copy to required, start manually added rows blank (remove the `today` prefill on add; keep `today` only where a waitlisted member is promoted to an active seat), mark the Join Date column required, disable Save while any active member is blank or invalid, and show the member names that need a date. A legacy family opening the editor with blank dates sees those members highlighted.
- [ ] **Step 7: The guide.** Build `JoinDateGuide` with this fixed copy and render it directly above the Join Date column in both editors and above the unlock-date inputs in `SeatListingCard.tsx`. Title `Where do I find join dates?`. Steps: `1. Open Steam (the app or store.steampowered.com) and sign in.` `2. Click your account name, top right, then Account details.` `3. Open Family Management, then History.` `4. Copy each member's join date into the Join Date column.` Before finalising the wording, open the real Steam page and make the step labels match what is on screen exactly; if a label differs from the above, the real page wins.
- [ ] **Step 8: Verify** `npm run lint && npx tsc --noEmit && npm test && npm run build`. Expected: all green. Then `npm run dev` and check by eye that a new row is blank, Save is disabled until every active member has a date, and the guide opens and closes.
- [ ] **Step 9: Commit** the files above by explicit path: `git commit -m "feat(family): require join dates and add a find-them guide"`

---

### Task 8: Make the Discord release announcement actually fire

**Files:**
- Create: `scripts/changelog.mjs`, `scripts/changelog.test.mjs`, `scripts/publish-release.mjs`
- Modify: `scripts/announce-release.mjs` (use the shared helper), `package.json` (add `"release": "node scripts/publish-release.mjs"`, append `scripts/changelog.test.mjs` to the `test` script)

**Interfaces:**
- Produces:
  - `scripts/changelog.mjs`: `export function extractChangelogSection(raw: string, version: string): string` (version with or without a leading `v`; returns the text under `## [vX.Y.Z]` up to the next `## [`, trimmed, or `""` when absent).
  - `npm run release`: reads `version` from `package.json`, extracts its changelog section, and runs `gh release create v{version} --target main --title "SteamFamTrack v{version}" --notes-file <temp file>`. It refuses to run when the changelog section is empty, the tag already exists, the working tree is dirty, or `HEAD` is not on `origin/main`.

Cause being fixed: `gh release list` returns nothing; v1.2.0 and v1.3.0 were committed with changelog entries but never published as GitHub releases, and the workflow triggers only on `release: published`.

- [ ] **Step 1: Write failing tests** in `scripts/changelog.test.mjs` using the real shape of `CHANGELOG.md`: `extractChangelogSection(raw, "v1.3.0")` returns the 1.3.0 text only and stops before `## [v1.2.0]`; `"1.3.0"` and `"v1.3.0"` give the same result; an unknown version gives `""`; the last section in the file (no following header) is returned fully.
- [ ] **Step 2: Run** `npm test`. Expected: the new tests FAIL (module not found).
- [ ] **Step 3: Implement `extractChangelogSection`** by moving the logic out of `announce-release.mjs` (`readLatestChangelogSection`), and make `announce-release.mjs` import it.
- [ ] **Step 4: Run** `npm test`. Expected: all tests PASS.
- [ ] **Step 5: Implement `scripts/publish-release.mjs`** with the guards above, printing the release URL on success and the exact reason when it refuses.
- [ ] **Step 6: Dry check** `node scripts/publish-release.mjs --dry-run` (add this flag: print the tag, title and notes, create nothing). Expected: prints `v1.3.1` and the changelog text.
- [ ] **Step 7: Commit** `git add scripts package.json && git commit -m "feat(release): publish a GitHub release so the Discord announcement fires"`

---

### Task 9: Ship

**Files:** none (operational).

- [ ] **Step 1:** Apply `009_family_member_confirmations.sql` on VM 110 (same procedure used for `008_lfg.sql`; the exact command is in the vault note `work/active/Steam Family Tracker.md`) before the web deploy, because the new routes read the table.
- [ ] **Step 2:** Push `main` and confirm the Vercel deploy is green.
- [ ] **Step 3: Live check.** As the owner, open the listing card: the owner shows as confirmed and any other member as pending. Open the invite link from a second Steam account and confirm. The pending badge clears.
- [ ] **Step 4: Announce.** Run `npm run release` for `v1.3.1`, then `gh run list --workflow "Discord Release Announcement" --limit 1`. Expected: `completed success`, and the embed appears in `#steamft-updates`. Optional backfill, owner's call: publish a `v1.3.0` release (tag at `51c0021`) so the LFG launch gets announced too; skip `v1.2.0` (too stale).
- [ ] **Step 5:** Update the vault note with the result, and record that phase 2 matching must only treat families with every member confirmed as listable.

Steps 1, 2 and 4 touch production and shared state (the VM, the live deploy, a public Discord post), so stop and ask the owner before running them.
