# Inbox Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give signed-in people an inbox bell on steamft.com, with a short Discord DM pointer, and use it so anyone an owner types onto a waitlist is told and can remove themselves in one click.

**Architecture:** One new table `steamfam.inbox_items` holds a row per prompt (who, what type, which family, state, DM state). Pure rules live in `src/lib/inbox.ts`; database access in `src/lib/inbox-store.ts`; three small API routes under `/api/me`; one `InboxBell` component. The family create and update routes record "newly added to a waitlist" items. The bot on CT 104 polls pending rows and DMs a generic pointer, copying the claim-first pattern of `discord-bot/src/lfg-welcome.ts`.

**Tech Stack:** Next.js 16 App Router, TypeScript, Supabase (`steamfam` schema, `service_role` only), `node:test` via `node --experimental-strip-types` for web tests, `tsx --test` for the bot, `discord.js` v14.

**Spec:** `docs/superpowers/specs/2026-12-11-waitlists-and-inbox-design.md` (this plan is its rollout phase 1 only).

**Branching:** work in a worktree branch from `origin/main` (previous features used `feat/<name>`), e.g. `feat/inbox-foundation`.

## Global Constraints

- Read `node_modules/next/dist/docs/` before writing route or page code (`AGENTS.md`): this Next.js has breaking changes.
- No em-dashes in any UI text or DM text.
- Light theme: use explicit `text-[#FFFFFF]` on colored (red) elements, never `.text-white`, unless the element is `bg-bt-red` or has `data-keep-white`.
- New table: RLS on, `REVOKE ALL ... FROM anon, authenticated`, `GRANT ALL ... TO service_role` (same as `009_family_member_confirmations.sql`).
- Inbox state never lives on `family_members` (the family PUT deletes and re-inserts every row).
- Inbox items are scoped strictly to the signed-in Steam account (`getSteamUserFromRequest`); a user can never read or change someone else's item.
- DM text is generic: it must not name the family, the owner, or any library data.
- The bot token stays on CT 104. Never add it to Vercel.
- Migrations are applied by hand on VM 110 (`qm guest exec 110`, then PostgREST reload). Shipping needs Mario's go-ahead.

## Out of scope (later phases of the spec)

LFG waitlist join, seat offers, ownership handover, the Waitlists tab, and the membership-confirmation inbox item. The `type` column allows only `waitlist_added` now; later phases widen the CHECK constraint in their own migrations.

## Review Focus

- The owner saves the roster again with an unchanged waitlist: no second item for the same person (Task 1, `newWaitlistSteamIds`).
- A waitlist entry whose Steam ID did not resolve (null): no item (Task 1).
- The owner puts their own Steam ID on their own waitlist: no item (Task 1).
- The owner later removes someone who still has an unread item: the item disappears from their inbox instead of offering a Remove me that does nothing (Task 1, `filterRelevantItems`).
- A person with no linked Discord, or not in BelTeez Studio, or with DMs blocked: no DM retry loop, row ends in `skipped` or `blocked` (Task 7).

---

### Task 1: Pure inbox rules

**Files:**
- Create: `src/lib/inbox.ts`
- Test: `src/lib/inbox.test.ts`
- Modify: `package.json` (add `src/lib/inbox.test.ts` to the `test` script)

**Interfaces:**
- Produces:
  - `type InboxItemType = "waitlist_added"`
  - `type InboxState = "new" | "seen" | "done"`
  - `interface InboxItemView { id: string; type: InboxItemType; state: InboxState; createdAt: string; family: { id: string; name: string } }`
  - `newWaitlistSteamIds(args: { previousWaitlistIds: string[]; nextWaitlistIds: Array<string | null>; ownerSteamId64: string | null; activeSteamIds: string[] }): string[]` (deduped, order kept)
  - `filterRelevantItems<T extends { familyId: string }>(items: T[], waitlistedFamilyIds: Set<string>): { keep: T[]; stale: T[] }`
  - `inboxDmText(type: InboxItemType): string`

- [ ] **Step 1: Write the failing tests** in `src/lib/inbox.test.ts` (`describe`/`it` from `node:test`, `assert/strict`):
  - `newWaitlistSteamIds` returns only ids not in `previousWaitlistIds` (previous `["1"]`, next `["1","2"]` gives `["2"]`).
  - unchanged waitlist returns `[]`.
  - `null` entries are dropped; duplicates in `nextWaitlistIds` collapse to one.
  - the owner's own id and any id in `activeSteamIds` are excluded.
  - `filterRelevantItems` puts items whose `familyId` is not in the set into `stale` and the rest in `keep`.
  - `inboxDmText("waitlist_added")` equals the exact string chosen in Step 3, contains `https://steamft.com`, and contains no em-dash (`—`).
- [ ] **Step 2: Run** `node --experimental-strip-types --test src/lib/inbox.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** the three functions and types in `src/lib/inbox.ts`. DM text for `waitlist_added`: `"Someone added you to a Steam Family waitlist on SteamFT. Open the site to review it or remove yourself: https://steamft.com"`.
- [ ] **Step 4: Run** the same command. Expected: all PASS.
- [ ] **Step 5: Commit** `git add src/lib/inbox.ts src/lib/inbox.test.ts package.json && git commit -m "feat(inbox): pure rules for waitlist-added items"`

### Task 2: Migration `010_inbox_items.sql`

**Files:**
- Create: `supabase/migrations/010_inbox_items.sql`

**Interfaces:**
- Produces table `steamfam.inbox_items` with columns: `id UUID PK DEFAULT gen_random_uuid()`, `recipient_steam_id64 TEXT NOT NULL`, `type TEXT NOT NULL CHECK (type IN ('waitlist_added'))`, `ref_type TEXT NOT NULL CHECK (ref_type IN ('family'))`, `ref_id UUID NOT NULL`, `state TEXT NOT NULL DEFAULT 'new' CHECK (state IN ('new','seen','done'))`, `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`, `seen_at TIMESTAMPTZ`, `done_at TIMESTAMPTZ`, `dm_status TEXT NOT NULL DEFAULT 'pending' CHECK (dm_status IN ('pending','claimed','sent','skipped','blocked'))`, `dm_attempts INT NOT NULL DEFAULT 0`, `dm_sent_at TIMESTAMPTZ`.
- Indexes: partial unique `uq_inbox_items_open ON (recipient_steam_id64, type, ref_id) WHERE state <> 'done'`; `idx_inbox_items_recipient ON (recipient_steam_id64, state)`; `idx_inbox_items_dm_pending ON (created_at) WHERE dm_status = 'pending'`.

- [ ] **Step 1: Write the migration** with the table, indexes, `ENABLE ROW LEVEL SECURITY`, `REVOKE ALL ... FROM anon, authenticated`, `GRANT ALL ... TO service_role`, header comment in the style of `009`.
- [ ] **Step 2: Check the SQL** by reading it against `009` for syntax (applying it on VM 110 is Task 9).
- [ ] **Step 3: Commit** `feat(inbox): inbox_items migration`

### Task 3: Inbox store

**Files:**
- Create: `src/lib/inbox-store.ts`

**Interfaces:**
- Consumes: `SteamFamDb` from `src/lib/family-access.ts`; `filterRelevantItems`, `InboxItemView`, `InboxItemType`, `InboxState` from Task 1.
- Produces:
  - `createWaitlistAddedItems(db: SteamFamDb, familyId: string, steamIds: string[]): Promise<void>`: inserts one row per id (`type: "waitlist_added"`, `ref_type: "family"`, `ref_id: familyId`); a unique violation (`error.code === "23505"`) means an open item already exists and is ignored; any other error throws `Failed to create inbox items: ...`.
  - `listInboxItems(db: SteamFamDb, steamId64: string): Promise<InboxItemView[]>`: loads non-`done` rows for the recipient, newest first; loads the family names; loads the recipient's `family_members` rows with `is_waitlist = true`; marks stale items (family gone or person no longer on that waitlist) `done` and omits them; returns the rest.
  - `markInboxSeen(db: SteamFamDb, steamId64: string, ids?: string[]): Promise<void>`: sets `state = 'seen'`, `seen_at = now()` on the caller's `new` rows (all, or only `ids`).
  - `completeWaitlistItems(db: SteamFamDb, steamId64: string, familyId: string): Promise<void>`: sets `state = 'done'`, `done_at = now()` for the caller's open `waitlist_added` rows for that family.

- [ ] **Step 1: Implement** the four functions in the style of `src/lib/family-confirmation-store.ts` (a private `fail(action, message)` helper, `.from("inbox_items")`).
- [ ] **Step 2: Run** `npx next typegen && npx tsc --noEmit`. Expected: no errors.
- [ ] **Step 3: Commit** `feat(inbox): inbox store`

### Task 4: Inbox API routes

**Files:**
- Create: `src/app/api/me/inbox/route.ts`
- Create: `src/app/api/me/inbox/seen/route.ts`
- Create: `src/app/api/me/waitlist/leave/route.ts`

**Interfaces:**
- Consumes: Task 3 store functions; `getSteamUserFromRequest` (`src/lib/family-access.ts`); `lfgError`, `lfgJson`, `readJsonBody` (`src/lib/lfg-api.ts`); `checkRateLimit`, `getClientIp` (`src/lib/rate-limit.ts`); `getSteamFamDb` (`src/lib/supabase.ts`).
- Produces:
  - `GET /api/me/inbox` returns `{ items: InboxItemView[], unreadCount: number }` (`unreadCount` = items in state `new`). Signed out returns `{ items: [], unreadCount: 0 }` with status 200. Rate limit 30 per minute per IP like `/api/me/memberships`.
  - `POST /api/me/inbox/seen` body `{ ids?: string[] }`; 401 when signed out; returns `{ ok: true }`. `ids`, when present, must be an array of UUID strings, else 400 `invalid_input`.
  - `POST /api/me/waitlist/leave` body `{ familyId: string }` (UUID, else 400 `invalid_input`); 401 when signed out; deletes only rows where `family_id = familyId`, `steam_id64 = caller`, `is_waitlist = true` (never an active seat); 404 `not_on_waitlist` when no row was deleted; then calls `completeWaitlistItems`; returns `{ ok: true }`. Rate limit 10 per minute per IP.

- [ ] **Step 1: Implement** the three routes following `src/app/api/me/memberships/route.ts` and `decline/route.ts` for guards and error shapes.
- [ ] **Step 2: Run** `npx tsc --noEmit` and `npm run lint`. Expected: clean.
- [ ] **Step 3: Verify the guards by hand** with `npm run dev`: `curl -i http://localhost:3000/api/me/inbox` returns 200 with empty items; `curl -i -X POST http://localhost:3000/api/me/waitlist/leave -H "content-type: application/json" -d '{"familyId":"x"}'` returns 401 (no cookie).
- [ ] **Step 4: Commit** `feat(inbox): inbox and waitlist-leave routes`

### Task 5: Create items when someone is newly waitlisted

**Files:**
- Modify: `src/app/api/families/route.ts` (after the member insert succeeds, around line 180)
- Modify: `src/app/api/families/[slug]/route.ts` (after the member re-insert succeeds, before the confirmation prune, around line 207)

**Interfaces:**
- Consumes: `newWaitlistSteamIds` (Task 1), `createWaitlistAddedItems` (Task 3). In the PUT, `previousRows` already holds the old rows (`steam_id64`, `is_waitlist`); the new waitlist ids are `resolvedWaitlist.map(w => w.steamId64)`; active ids are `resolvedActive` ids. In the POST, `previousWaitlistIds` is `[]`.

- [ ] **Step 1: Wire both routes**: compute `newWaitlistSteamIds({ previousWaitlistIds, nextWaitlistIds, ownerSteamId64: user.steamId64, activeSteamIds })` and call `createWaitlistAddedItems(db, family.id, ids)` inside a `try/catch` that logs `"[families PUT] inbox items failed"` (and `"[families POST] ..."`) and never fails the save, the same way the confirmation prune is guarded.
- [ ] **Step 2: Run** `npx tsc --noEmit`, `npm run lint`, `npm test`. Expected: clean, all tests pass.
- [ ] **Step 3: Commit** `feat(inbox): tell people an owner put them on a waitlist`

### Task 6: Inbox bell UI

**Files:**
- Create: `src/components/InboxBell.tsx`
- Modify: `src/components/FamilyDashboard.tsx` (signed-in header cluster, before the Discord link block near line 870)
- Modify: the Launchpad header in `src/components/FamilyLaunchpad.tsx`, in whichever signed-in cluster shows the user (a person who is only waitlisted has no family and lands on the Launchpad, so they must see the bell there too)

**Interfaces:**
- Consumes: `GET /api/me/inbox`, `POST /api/me/inbox/seen`, `POST /api/me/waitlist/leave` (Task 4); `InboxItemView` (Task 1).
- Produces: `export function InboxBell(props: { className?: string; onChanged?: () => void })`. It fetches the inbox on mount, shows a bell icon (`Bell` from `lucide-react`) with an unread count badge (hidden at 0, `9+` above 9), and a panel on click. Opening the panel calls `/api/me/inbox/seen`. Each `waitlist_added` item reads `You were added to the waitlist of "{family.name}".` with a **Remove me from it** button that calls `/api/me/waitlist/leave`, then refetches and calls `onChanged`. Empty panel text: `Nothing new.` Errors show a one-line message in the panel. Match the button classes of `UnconfirmedSeatsNotice` (`btn`, `primaryBtn`), keep the bell to one small header element, and make the panel keyboard-closable (Escape) with a visible focus ring.

- [ ] **Step 1: Implement `InboxBell`** as above.
- [ ] **Step 2: Mount it** in both headers.
- [ ] **Step 3: Run** `npx tsc --noEmit`, `npm run lint`, `npm run build`. Expected: clean.
- [ ] **Step 4: Visual check** with the dev server and a signed-in session at 1440px, 390px and one light theme: bell visible, badge correct, panel not clipped on mobile, text readable in light mode.
- [ ] **Step 5: Commit** `feat(inbox): bell and panel`

### Task 7: Bot DM pointer

**Files:**
- Create: `discord-bot/src/inbox-dm.ts`
- Test: `discord-bot/src/inbox-dm.test.ts`
- Modify: `discord-bot/src/index.ts` (start the poller next to `startLfgWelcomePoller(readyClient)`)
- Modify: `discord-bot/package.json` (add `src/inbox-dm.test.ts` to the `test` script)

**Interfaces:**
- Consumes: `getSupabaseClient` from `discord-bot/src/config.ts`; `DmResult` from `discord-bot/src/lfg-welcome.ts`. The bot has its own copy of the DM text: `buildInboxDm(type: "waitlist_added"): string` with the exact string from Task 1.
- Produces:
  - `interface PendingInboxDm { id: string; steamId64: string; type: "waitlist_added"; attempts: number }`
  - `interface InboxDmDeps { listPending(limit: number): Promise<PendingInboxDm[]>; resolveRecipient(steamId64: string): Promise<{ discordUserId: string } | null>; claim(id: string): Promise<boolean>; release(id: string): Promise<void>; markSent(id: string): Promise<void>; markSkipped(id: string): Promise<void>; markBlocked(id: string): Promise<void>; sendDm(discordUserId: string, content: string): Promise<DmResult> }`
  - `createInboxDmTicker(deps: InboxDmDeps): () => Promise<{ sent: number; skippedItems: number; blocked: number; failed: number; skipped: boolean }>` (`skipped` = the tick was skipped because another was running)
  - `startInboxDmPoller(client: Client, intervalMs = 30_000): void`
  - `MAX_INBOX_DM_ATTEMPTS = 5`

- [ ] **Step 1: Write the failing tests** (copy the fake-deps shape from `lfg-welcome.test.ts`) asserting:
  - a row whose `resolveRecipient` returns `null` is claimed then `markSkipped`, with no `sendDm` call.
  - claim returning `false` means no send.
  - `sendDm` returning `"ok"` calls `markSent` once.
  - `"blocked"` calls `markBlocked`.
  - `"error"` calls `release` while `attempts + 1 < MAX_INBOX_DM_ATTEMPTS`, and `markBlocked` at the limit.
  - the order is claim, then `resolveRecipient`, then send.
  - a tick that starts while another runs returns `{ skipped: true }`.
  - `buildInboxDm("waitlist_added")` contains `https://steamft.com` and no em-dash.
- [ ] **Step 2: Run** `cd discord-bot && npx tsx --test src/inbox-dm.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `createInboxDmTicker` and `startInboxDmPoller`. The real deps use `inbox_items` for list/claim/release/mark* (`claim` is `UPDATE ... SET dm_status='claimed' WHERE id=? AND dm_status='pending'` returning whether a row changed; `release` sets `pending` and increments `dm_attempts`; `markSent` also sets `dm_sent_at`). `resolveRecipient` reads `discord_links` by `steam_id64` and returns the Discord user id only when `belteez_member === true`, else `null`. `sendDm` is the same `client.users.fetch(...).send(...)` with `50007` mapped to `"blocked"` as in `lfg-welcome.ts`. A row left `claimed` after a crash is never re-sent (accepted: no double DMs).
- [ ] **Step 4: Run** `cd discord-bot && npm test && npx tsc --noEmit`. Expected: all PASS, no type errors.
- [ ] **Step 5: Commit** `feat(bot): DM pointer for new inbox items`

### Task 8: Privacy page, changelog and version

**Files:**
- Modify: `src/app/privacy/page.tsx` (add what the inbox stores: recipient Steam ID, item type, the family it points to, timestamps, DM delivery state; items are deleted when the family is deleted or you leave, and `done` items are kept only as timestamps)
- Modify: `CHANGELOG.md` and `package.json` `version` to `1.4.0` (follow the existing `CHANGELOG.md` format and `scripts/changelog.test.mjs`)

- [ ] **Step 1: Edit** the privacy page and changelog; bump the version.
- [ ] **Step 2: Run** `npm test` (includes `scripts/changelog.test.mjs`), `npm run lint`, `npx tsc --noEmit`, `npm run build`. Expected: all clean.
- [ ] **Step 3: Commit** `docs: privacy and changelog for the inbox`

### Task 9: Ship (needs Mario's go-ahead for each step)

- [ ] **Step 1: Ask Mario** before touching production. Then apply `010_inbox_items.sql` on VM 110 via `qm guest exec 110` and reload PostgREST; check with a query that `steamfam.inbox_items` exists and that `anon` is denied.
- [ ] **Step 2: Fast-forward `origin/main`** (Vercel deploys on push); check `https://steamft.com/api/health` returns `ok: true`.
- [ ] **Step 3: Update CT 104:** `git pull --ff-only`, `npm run build` in `discord-bot`, `systemctl restart steamfam-bot`; confirm the log shows the inbox poller started. No command re-register needed.
- [ ] **Step 4: Live two-account check with Mario:** owner adds the second account to a waitlist, the second account sees the bell badge and the DM pointer (if Discord is linked and in BelTeez Studio), clicks **Remove me from it**, and disappears from the owner's waitlist.
- [ ] **Step 5: `npm run release`** to publish `v1.4.0` and post the Discord announcement.
