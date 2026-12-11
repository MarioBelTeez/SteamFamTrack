# Waitlists and Inbox: Design

Date: 2026-12-11. Status: draft, awaiting Mario's approval.

Verified against `origin/main` at `8b95b5d` (2026-12-11). Branch from `origin/main`. The LFG pieces that exist there are phase 1 only: the `/lfg` wizard, `008_lfg.sql` (including an empty `lfg_matches` table), the welcome-DM poller, and the family listing. There is no matching, no Accept / Pass cards and no `/lfg` bot command yet.

## Intent and why

Today a waitlist is a list of names the family owner types in. Nobody on it agreed to be there, and the Swap Simulator compares whatever Steam IDs the owner pasted. The member-confirmation fix (v1.3.1) already closed the same consent hole for active seats. This work closes it for waitlists and gives the whole site one place to ask people to agree to things.

Two linked goals:

1. **Real waitlisted people.** People found through LFG can end up on a family's waitlist with both sides agreeing, so the Swap Simulator compares real libraries.
2. **An inbox on steamft.com** as the record for every "someone needs to answer this" prompt, with a short Discord DM that only points to it. Discord is not the record, because DMs can be blocked, lost or ignored.

Success: Sara (solo, Italy) is matched with Mario's full family, both accept, Sara appears on the waitlist with her real library, the Swap Simulator uses her numbers, and when a seat opens Mario picks from the waitlist in his inbox and the chosen person accepts. Nobody ends up on a roster or waitlist without a recorded yes, or a one-click way out.

## Goals

- A single `inbox_items` table and a bell on steamft.com showing a signed-in person their open items, each with its own action buttons.
- The bot on CT 104 sends one short Discord DM per new item ("You have 1 new item", with a link). The inbox is the record; the DM is a nudge.
- **Waitlist join through LFG:** when a solo or family match ends with a family that has no free seat now, "Accept" from both sides puts the solo person on that family's waitlist as themselves.
- **Full reveal on accept (decided by Mario, option A):** once both accept, the family sees the waitlisted person's name, avatar and library, and the Swap Simulator uses their real games.
- **Owner-added waitlist entries** (typed in by hand, today's behaviour) also create an inbox item for the added person with a **Remove me** button, same spirit as the v1.3.1 confirmation fix.
- **Seat offers (owner picks, decided by Mario):** when a seat opens, the owner's inbox shows "Seat open, N waiting", listing each waitlisted person with the Swap Simulator's numbers. The owner picks one; that person gets an offer in their inbox and accepts or declines.
- **Ownership handover (decided by Mario):** the owner can hand the family record to a confirmed active member. The member gets an inbox offer and ownership changes only when they accept. The owner can cancel a pending offer. The old owner stays in the family as a normal member.
- A **Waitlists tab** for the signed-in person: the families whose waitlist they are on, with a Leave button. (`/api/me/families` already returns `waitlistedIn`.)

## Non-goals

- A Steam-side bot or any Steam messaging (a new bot account can only message its friends).
- Chat or free-text messages between users. Inbox items are structured prompts with fixed buttons.
- Members requesting ownership from an absent owner. **Decided: owner-initiated only for v1.** Revisit if an abandoned family actually shows up.
- Automatic first-in-line seat assignment. The owner always chooses.
- Changing anything on Steam itself. Seat opening and ownership are records on steamft.com only; the app cannot read or change Steam's real family.
- Email or push notifications.

## Anti-goals (failure even if it works)

- Anyone ending up on a waitlist, or being handed ownership, without having said yes (or having a one-click Remove me for owner-typed entries).
- A member taking control of someone else's family.
- Revealing a person's library to a family before that person accepted a match with that family (this is why full reveal happens on accept, not before).
- Spamming Discord DMs. One DM per item, no reminder loops, and the existing 50007 (DMs blocked) handling applies.
- Making the signed-in dashboard busier. The bell is one small element.

## Constraints

- **Existing data model.** `steamfam.family_members` holds active members and waitlist rows (`is_waitlist`). The family PUT (`src/app/api/families/route.ts`) deletes and re-inserts every member row on save, so inbox state and consent must live in their own tables, never on `family_members` (the lesson from `family_member_confirmations`). A Steam account can be an active member of one family only (`uq_active_member_steam_id64`) but may be on many waitlists. The waitlist is capped at 6 per family in the PUT today.
- **LFG rules still apply.** LFG matching only pairs people in the same country and requires fully public profiles. The LFG spec (`docs/superpowers/specs/2026-12-09-lfg-and-onboarding-design.md`) lists "on-site inbox" as a v1 non-goal and Discord as the only channel; this design reverses that. That spec should get a note pointing here, and LFG phase 2's Accept / Pass cards should live in the inbox too, with the DM as the pointer.
- **Waitlisted people must be fully public** to appear in the Swap Simulator with real numbers, same visibility rule as LFG. The tracker keeps working with partly private members as today; a private waitlisted person simply shows without numbers.
- **Seat open is entered by the owner by hand** (same as the LFG family listing: "free now" or an unlock date copied from Steam). There is no automatic seat detection.
- **The bot token stays on CT 104**, not Vercel. The web writes inbox rows; the bot polls them (the welcome-DM poller in `discord-bot` is the pattern: atomic claim, 5-attempt cap, `50007` = DMs blocked).
- **Deploy realities:** migrations are applied on VM 110 by hand (`qm guest exec 110`, then PostgREST reload); the bot on CT 104 needs `git pull --ff-only`, `npm run build`, `systemctl restart steamfam-bot`, and command re-registration only if commands change. Ship steps need Mario's go-ahead.
- This repo's Next.js has breaking changes vs. common knowledge; read `node_modules/next/dist/docs/` before writing route or page code (`AGENTS.md`).
- Copy style: no em-dashes in UI text. Light theme: use explicit `text-[#FFFFFF]` on colored elements, not `.text-white`.

## Approaches considered

1. **One `inbox_items` table (chosen).** Every prompt is a row: recipient Steam ID, type, a reference to the real record (match, seat offer, ownership offer, confirmation), and state (new, seen, done). The bell reads it; the bot polls it for the DM pointer. Offers and matches keep their own tables as the source of truth; the inbox points to them. Trade-off: one new table and a small "create item" helper every feature calls, in exchange for one DM path, one read state and one bell.
2. **No new table, derive the inbox from existing tables.** Less to store, but seat offers and ownership offers still need tables, and "seen" and "was the DM sent" have no home, so it ends up rebuilt as option 1, worse.
3. **A table and UI per feature.** Least up-front design, but every feature repeats the same plumbing and the bot polls several tables.

Mario picked option 1.

## Decided design

### Inbox

- `steamfam.inbox_items` (RLS on, `service_role` only, like the other tables): `id`, `recipient_steam_id64`, `type`, `ref_type` / `ref_id` (points to the real record), `state` (`new` | `seen` | `done` | `expired`), `created_at`, `seen_at`, `done_at`, and DM tracking (`dm_status`, `dm_attempts`, `dm_sent_at`, `dm_error`) shaped like the LFG welcome-DM fields.
- Types in v1: `waitlist_added` (owner-typed; action: Remove me), `waitlist_joined` (via LFG; informational), `seat_open` (to owner; action: pick), `seat_offer` (to chosen person; Accept / Decline), `ownership_offer` (Accept / Decline), plus the existing membership-confirmation prompt as an inbox item as well as the existing notice.
- The bell shows an unread count and a panel. Opening an item marks it `seen`; acting on it marks it `done`. Items are scoped strictly to the signed-in Steam account.
- DM rule: one DM per new item to people with a linked Discord, only if the person is a BelTeez Studio member (same reliability rule as LFG). People without Discord just see the bell.

### Waitlist join through LFG

- Applies to matches where the family side has no seat free now. Both sides Accept (the family's contact is the owner). Result: a `family_members` waitlist row for the solo person, with `steam_id64` set, created by a server path that does not go through the family PUT, plus a `waitlist_joined` item for the owner.
- Because the family PUT deletes and re-inserts waitlist rows, an LFG-joined waitlist person must survive an owner save. The builder decides how (for example a `source` / `consent` record in a new table keyed `(family_id, steam_id64)`, mirroring `family_member_confirmations`, that the PUT preserves).
- Leaving: a waitlisted person can leave from the Waitlists tab or from the inbox item at any time.

### Owner-typed waitlist entries

- Behaviour stays (the owner can still type any Steam ID onto a waitlist). New: the person gets a `waitlist_added` inbox item with **Remove me**, and a DM pointer if they have Discord. Removing deletes their waitlist row for that family.

### Seat offers

- The owner marks a seat as open (manually, like the LFG listing). The owner's inbox gets `seat_open`: the waitlisted people with the Swap Simulator's numbers (what each would add to the family, cooldown status). The owner picks one.
- The picked person gets `seat_offer`. **Accept:** they are promoted from waitlist to active member of that family, subject to the one-active-family rule (if they already have another active family the accept is refused with an explanation). **Decline:** the offer closes and the owner's inbox gets the choice back. An offer that is not answered expires after a set time (builder's call, suggest 7 days to match LFG matches).

### Ownership handover

- The owner picks a **confirmed active member** and sends an `ownership_offer`. Only that member can accept. On accept, `owner_steam_id64` on the family record changes; the previous owner stays as a normal member. The owner can cancel while pending; an unanswered offer expires. This is the same offer-and-accept mechanism as seat offers, one code path.
- Owner-initiated only (see Non-goals).

### Waitlists tab

- A tab for the signed-in person listing the families whose waitlist they are on (from `waitlistedIn`), with leave controls.

## Rollout order (each phase shippable on its own)

1. **Inbox foundation:** `inbox_items` migration, bell and panel, bot DM pointer, and owner-typed waitlist entries creating `waitlist_added` items with Remove me. This alone closes the consent hole for waitlists.
2. **Waitlist join through LFG** and the Waitlists tab (depends on LFG phase 2 matching existing; if phase 2 is not shipped yet, build only the receiving side).
3. **Seat offers** (owner picks, accept / decline, promotion).
4. **Ownership handover** (reuses the offer mechanism from phase 3).

## Settled after the builder check (Claude's calls, for Mario to check)

- **LFG phase 2 is not shipped.** `lfg_profiles` and `lfg_matches` exist (`008_lfg.sql`) but no matching or Accept / Pass flow does. Phase 2 of this work builds only the receiving side: a function that, given an accepted match with a family that has no free seat, creates the waitlist row and the `waitlist_joined` item. `ref_id` for LFG-related items points at `lfg_matches.id`. Standing up LFG matching is a separate project.
- **Seat open as data:** a per-family record of open seats (count, plus per seat "free now" or an unlock date), reusing the LFG listing's `open_seats` shape where one exists. Marking a seat open creates one `seat_open` item for the owner, even with an empty waitlist (it then says nobody is waiting). It is created once per open event: closing and reopening creates a new one.
- **One-active-family rule on offers:** the owner's picker shows each waitlisted person as "may be unavailable" if they already have an active family elsewhere, without saying which family. If they accept anyway, the accept is refused with an explanation and the offer stays pending until it expires or they decline.
- **Seat cap:** accept refuses when the family already has 6 active members. The 6-person waitlist cap applies to LFG joins too (a join over the cap is refused with a clear message to both sides).
- **Typed Steam IDs who never signed in:** the item waits until they sign in, and their Remove me works whenever they do. That is acceptable; there is no other way to reach them. A `waitlist_added` item is created only when a person is newly added, not on every owner save.
- **Leaving removes the reveal:** library numbers are always computed live, never stored in an inbox item, so a person who leaves vanishes from the Swap Simulator and from any open `seat_open` picker straight away.
- **Confirmation prompt:** the v1.3.1 notice stays unchanged and is the DM-free path. The inbox shows the same item, and acting on either marks both done (same underlying record). No extra DM is sent for that type, to avoid double DMs.
- **Offer concurrency:** at most one pending offer per family per kind (seat, ownership). When ownership changes, pending seat offers for that family are cancelled and the new owner's inbox gets a fresh `seat_open` if a seat is open.
- Assumed defaults: offers expire after 7 days, the bot polls every 30 to 60 seconds, seat and ownership offers share one `offers` table, and a `waitlist_consents` table keyed `(family_id, steam_id64)` records LFG joins and survives the family PUT.

## Left to the builder

- Exact table shapes, `type` / `ref` encoding, and whether offers share one `offers` table or stay in per-feature tables.
- How LFG-joined waitlist people survive the family PUT's delete-and-reinsert.
- Offer expiry durations, bell and panel visual design (keep BelTeez crimson, Bebas Neue / Barlow Condensed, one small element), poll interval.
- Test coverage: offer state machines and the "one active family" refusal are pure logic and must be unit-tested; bot customId parsing tested like `profile-state.test.ts`.
- Privacy page update for inbox data.
