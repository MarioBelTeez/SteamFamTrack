# LFG Matcher + Two-Door Onboarding: Design

Date: 2026-12-09. Status: draft, awaiting Mario's approval. Builder-check questions answered (see "Builder-check answers").

## Intent and why

Two problems, one feature set:

1. **People want to find a Steam Family, not just track one.** `u/SaamyyM` asked for it unprompted on r/SteamFamilySharing (2026-12-09): match owned shareable games against wishlists within the same Steam store country. Nothing on steamft.com does this today, and it gives SteamFT a reason to exist for people who don't have a family yet (a much bigger audience than people who already do).
2. **The homepage is too busy.** A friend of Mario's said it has "too much elements": the LIVE STEAM TELEMETRY tag, jargon copy ("raw value", "overlap heatmap", "swap sim") and the three numbered capability boxes all compete with the one thing a first-time visitor should do.

Success: a new visitor understands in one glance that SteamFT either finds them a family or tracks the one they have, picks one, and gets through setup without help. Solo players and families with open seats get matched with people in their country who own what they want, and they only see each other's handles after both say yes.

## Goals

- Two-door start screen for anyone without a saved family, leading to two short guided setups.
- One shared LFG pool (Supabase) used by both `steamft.com/lfg` and `/lfg` in the Discord bot.
- Both match directions: **solo player ↔ family with open seats**, and **solo ↔ solo** (to start a family together).
- Matching only within the same Steam store country, scored on wishlist ↔ owned overlap in both directions.
- Double opt-in **Accept / Pass** DM cards from the bot; handles and Steam links revealed only after both accept.
- A dedicated `#lfg` channel in BelTeez Studio where the bot posts anonymised listings with a **Match me** button.

## Non-goals (v1)

> **Note (2026-12-11):** An on-site inbox is no longer a non-goal (shipped in v1.4.0); LFG match cards and reveal details live in the inbox bell, with Discord DMs pointing to them.

- An on-site inbox or chat. Discord is the only notification and contact channel.
- Cross-country matching.
- Creating or managing the actual Steam Family on Steam (impossible via API; users do it on Steam after matching).
- Premium / paid LFG features.
- Push delivery (`LISTEN/NOTIFY` or Supabase Realtime). v1 polls; push is a later upgrade.

## Anti-goals (failure even if it works)

- Revealing anyone's Discord username, Steam profile or wishlist before both sides accept.
- Spamming DMs (getting the bot flagged by Discord or annoying users into blocking it).
- Making the homepage busier. The start screen must stay at two buttons plus one small proof visual.
- Gating existing tracker features behind Discord. Only LFG requires Discord.

## Constraints

- **Store country is not readable from Steam.** No Web API exposes it. `GetPlayerSummaries.loccountrycode` is the optional, user-set profile location. It may prefill the country, but the user must confirm it. The existing `region` (`ma/us/eu/gb/br/jp`) is a pricing bucket, not a country, and must not be used for matching.
- **Steam Families rules:** 6 members max; a vacated seat is locked until 1 year after the departing member originally joined; adults who leave can't join another family until 1 year after they joined. `family_members.join_date` already exists and drives seat-unlock dates.
- **Data visibility (hard requirement for LFG, decided by Mario):** every Steam account in the pool must be **fully public**: profile Public, Game details Public, and wishlist visible. No exceptions: a solo player can't enter the pool, and a family can't list seats, until this is true for every account involved. The tracker itself keeps working with partly private members as today; only LFG enforces this. Owned games need "Game details" public; wishlists need the wishlist visible. Both fetchers exist (`GetOwnedGames` path in `src/lib/steam.ts`, `IWishlistService/GetWishlist` in `src/lib/steam-check.ts`). Only Family-Sharing-eligible games count (category 62 / `app_price_cache.family_sharing_excluded`, free games excluded), same rules as `checkSteamGame`.
- **Discord:** bot must share a guild with a user to DM them reliably, so LFG requires membership in BelTeez Studio (`1330555292806811648`). Single-member lookups (`guild.members.fetch(id)`) work with the current `Guilds` intent. DM failures return error `50007`.
- **Bot token stays on CT 104.** It must not be added to Vercel.
- **Deploy realities:** migrations are applied on VM 110 by hand (`qm guest exec 110`, then PostgREST reload); the bot on CT 104 needs `git pull --ff-only`, `npm run build`, `systemctl restart steamfam-bot`, and command re-registration when commands change.
- This repo's Next.js has breaking changes vs. common knowledge; read `node_modules/next/dist/docs/` before writing route/page code (see `AGENTS.md`).
- Copy style: no em-dashes in any UI text.

## Approaches considered

The common part of every option: each pool member's shareable owned games and wishlist are cached in Supabase (refreshed on join and daily), and matching compares cached lists within a country. The choice was who computes matches and who sends DMs.

1. **Bot owns all DMs via an outbox (chosen).** Web computes matches and writes `pending` rows; the bot polls every ~30s, sends Accept/Pass cards, handles clicks, retries/flags failures. One place for Discord logic, token stays off Vercel, respects bot-wide DM rate limits. Cost: ~30s delay, removable later with push.
2. **Web sends DMs directly with the bot token.** Instant, but splits Discord logic across two codebases, puts the token on Vercel, two uncoordinated senders share one rate-limit bucket, and serverless can't hold retries (so a queue table gets built anyway). The bot still has to be up for button clicks, so it doesn't remove the uptime dependency.
3. **Daily digest.** Least spammy, but a new user waits up to a day for a first match.

Mario asked whether 2 was better long term; after the trade-offs above he chose 1.

## Decided design

### 1. Start screen (option "B: question + proof")

Shown at `/` to anyone **not signed in, or signed in without a saved family** (owning one, or appearing as an active member of one by `steam_id64`, both count as "has a family"; builder's-call default). Signed-in users with a family go straight to their dashboard (current behaviour).

```
GOT A STEAM FAMILY YET?          ┌ WHO'S CARRYING? ┐
[ NOT YET, FIND ME ONE → ]       │ Mario ████ 42%  │
[ YES, LET'S TRACK IT →  ]       │ Sara  ██   26%  │
Free. Sign in with Steam/Discord └ Kevin ▏     5%  ┘
```

- "Not yet, find me one" is the primary (crimson) button; "Yes, let's track it" secondary.
- The "who's carrying" visual is a static sample (same made-up family as the link preview image), not live data.
- Removed from above the fold: LIVE STEAM TELEMETRY tag, the long description, the 01/02/03 capability boxes, the account-access card. Existing feature content, FAQ (keep its JSON-LD) and Wrapped promo move below the fold.

### 2. Guided setups (one step per screen, progress dots, back button)

**Find me one** (route `/lfg/start` or a wizard on `/lfg`, builder's call):
1. Sign in with Steam (existing OpenID flow, `returnTo` back into the wizard).
2. **Country:** searchable list of countries, prefilled from `loccountrycode` when present, user confirms.
3. **Profile check (blocking):** live test that the profile, owned games and wishlist are all public. The step says plainly up front: "Your Steam profile must be fully public to be matched." If anything is private, show exactly which part, a short visual guide (Steam > Edit Profile > Privacy Settings > My profile: Public, Game details: Public), and a Re-check button. The user can't continue until all three pass.
4. **What you're after:** Join an existing family / Team up to start one / Either.
5. **Discord:** Link Discord (existing OAuth, now also requesting the `guilds.members.read` scope). The web checks BelTeez Studio membership itself with the user's token (`GET /users/@me/guilds/{guild.id}/member`) and shows a Join button (server invite link) if missing, with a Re-check. The test DM is sent **by the bot**, not the web: the web writes the profile, the bot's poll picks up new profiles and sends a welcome DM ("You're in the SteamFT LFG pool"), and records success or `dm_blocked`. The wizard shows "Check your DMs" and polls the profile status, flipping to a tick or to a "turn on DMs from server members" hint. (Claude's call, accepted by Mario.)
6. Done: "You're in the pool", showing current matches / status and Pause / Leave controls.

**Track it:**
1. Sign in with Steam.
2. **Add members:** pick from Steam friends list (`/api/steam/friends` exists) or paste profile links.
3. **Join dates (optional):** per member, powers seat-unlock dates.
4. Dashboard. If the family has fewer than 6 active members, show a **List your open seats** card that runs the family listing flow (country confirm, Discord link for the owner, **all active members' profiles fully public** (checked per member, listing which ones are private with the same guide; the owner can't list until all pass), **open seats entered by hand**: how many are open and, for each, "free now" or the unlock date copied from Steam's family management page, which shows them) and puts the family in the pool. (Decided by Mario: manual entry, since SteamFT doesn't keep departed members and Valve's dates are authoritative.)

### 3. LFG pool and matching

Migration `008_lfg.sql` (RLS on, service_role only, like the other tables):

- `steamfam.lfg_profiles`: one row per pool entry.
  - `kind`: `solo` | `family`.
  - `steam_id64` (solo) or `family_id` (family; contact = family owner `owner_steam_id64`).
  - `discord_user_id` of the contact (required).
  - `country` (ISO 3166-1 alpha-2, user-confirmed).
  - `seeking` (solo only): `join_family` | `start_family` | `either`.
  - `owned_appids INT[]` (shareable only), `wishlist_appids INT[]`; for a family, the union across active members.
  - Family only: `open_seats JSONB`, a list of `{ "unlocks_on": date | null }` (null = free now), entered by the owner.
  - `status`: `active` | `paused` | `dm_blocked`; `paused_reason` (`user` | `matched` | `private`); `welcome_dm_at`; `data_refreshed_at`, timestamps.
  - For a family, owned/wishlist unions cover every active member (all must be public to list).
- `steamfam.lfg_matches`: one row per suggested pair.
  - `a_profile_id`, `b_profile_id` (unique pair, order-normalised), `score`, `a_gains`, `b_gains` (counts and up to ~5 example appids each way).
  - `status`: `pending` → `notified` → `matched` | `passed` | `expired`; `a_response`, `b_response`; per-side `a_notified_at` / `b_notified_at`, DM message ids, `dm_error`. A match counts as `notified` only once both sides have the card.
  - A pair that was passed or expired is never suggested again.

Matching rules:
- Same `country` only. Both profiles `active`.
- The daily refresh re-checks visibility. If any account in a profile has gone private, the profile is set to `paused` with `paused_reason = private`, gets no new cards, and the contact gets a DM explaining what to make public and a Re-check button.
- Allowed pairs: solo↔family when the solo's `seeking` is `join_family` or `either` and the family has an `open_seats` entry that is free now or unlocks within 60 days. Solo↔solo when both are `start_family` or `either`. Never family↔family.
- `a_gains` = B's owned ∩ A's wishlist; `b_gains` = A's owned ∩ B's wishlist. Score favours two-way value (e.g. geometric mean of the two counts) so lopsided pairs rank low. Thresholds are the builder's call; a reasonable start is at least 1 game each way.
- Computed by the web app: when a profile is created or refreshed (match against the pool), plus a daily cron (pattern of `/api/cron/snapshots`) that refreshes Steam data and catches new arrivals.
- Cap: at most **3 new match cards per profile per day**; extra candidates wait for the next day, best score first.

### 4. DM delivery and responses (bot)

- Bot polls `lfg_matches` with `status = pending` every ~30s, respecting the daily cap, and DMs both contacts an anonymised card: country, kind (solo / family with N seats, unlock dates), "they'd unlock X games on your wishlist (e.g. A, B, C)", "you'd unlock Y on theirs". Buttons: **Accept** / **Pass**.
- Both Accept → `matched`; bot DMs each side the other's Discord `@username` and Steam profile link. A Pass closes the match; the other side is only told "this match closed", never who passed.
- No response within 7 days → `expired`.
- **After `matched` (decided by Mario):** a solo profile is set to `paused` with `paused_reason = matched`, and the bot sends a "Want to keep looking?" DM with a **Resume** button. A family stays listed; the owner's reveal DM includes an **Update your seats** button (links to the listing editor) so filled seats get removed. Paused profiles get no new cards, and the daily cap counts open (`pending`/`notified`) matches too.
- `50007` on send → profile `dm_blocked`, match back to `pending` for that side; the web shows a "turn on DMs" banner. Unblocking (re-running the DM test) reactivates.
- Button customIds follow the existing validated `pf:` style (e.g. `lfg:<action>:<matchId>`), so they survive restarts.

### 5. `/lfg` in Discord

- Every subcommand first checks the Discord link and BelTeez Studio membership; if missing, an ephemeral prompt with Link / Join buttons.
- `/lfg join country:<autocomplete> looking_for:<choice>`: creates or updates a solo profile from Discord (needs linked Steam and a fully public profile; if not, an ephemeral reply lists what's private and how to fix it). Family listings are web-only (they need the family owner and seat data).
- `/lfg status`, `/lfg pause`, `/lfg resume`, `/lfg leave` (leave deletes the profile and open matches).
- The bot never computes matches itself: it calls a web endpoint (e.g. `POST /api/lfg/...`) authenticated with a short-lived bot HMAC token, the same pattern Family Wrapped uses.

### 6. `#lfg` channel

- New channel in BelTeez Studio (Mario creates it; ID goes in bot config).
- When a profile enters the pool (or once a week per active profile, builder's call on cadence), the bot posts an anonymised listing: country flag, solo or family with N seats and unlock dates, number of shareable games, 3 example titles they own. No usernames, no wishlist.
- **Match me** button: if the clicker is in the pool, same country, and the pair is allowed, create a `pending` match (normal double opt-in follows); otherwise an ephemeral reply pointing to `/lfg join` or `steamft.com/lfg`.

### 7. Privacy

- Update `/privacy` for LFG data: country, Discord ID/username, owned + wishlist appids, match history.
- Leave = delete profile and its pending/notified matches. Matched history kept only as the pair ids and timestamps.

## Rollout order (each phase shippable on its own)

1. **Start screen + both guided setups.** "Find me one" saves an `lfg_profiles` row and lands on "You're in the pool, matching opens soon", so the pool fills before matching ships. Includes `008_lfg.sql`, the `guilds.members.read` scope, and the one bot piece needed for the wizard: polling new profiles and sending the welcome DM.
2. **Matching + bot DMs + `/lfg`.**
3. **`#lfg` channel listings.**

## Builder-check answers

- **Membership check / test DM without the bot token on Vercel:** `guilds.members.read` scope for the web check; welcome DM sent by the bot via its poll (Claude's call, accepted).
- **Seat availability:** owner enters open seats and unlock dates by hand (Mario).
- **After a match:** solo auto-pauses with a Resume DM; family stays listed with an Update-seats prompt (Mario).
- **Public profiles:** LFG requires every account involved to be fully public (profile, game details, wishlist); checked at signup and on every daily refresh (Mario).
- Minor, settled as defaults above: per-side notification state, "has a family" includes non-owner members.

## Left to the builder

- Exact route layout for the wizard; component split of `FamilyLaunchpad.tsx` (2,000 lines; extracting the start screen and wizards into their own components is encouraged).
- Score formula and thresholds, refresh cadence, poll interval tuning.
- Country list source and flag rendering.
- `#lfg` posting cadence and card visuals (keep BelTeez crimson, Bebas Neue / Barlow Condensed).
- Test coverage: matching rules and scoring are pure functions and must be unit-tested; bot customId parsing tested like `profile-state.test.ts`.
