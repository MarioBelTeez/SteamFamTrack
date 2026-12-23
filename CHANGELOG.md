# Changelog — SteamFamTrack (`steamft.com`)

All notable releases of **SteamFamTrack** (Web App, Discord Activity, and `SteamFT` Discord Bot) are documented here.

## [v1.7.0] - 2026-12-23
### Added
- **Shared Family Cart & Spin Wheel:** Add games to one shared family cart, see who added each game, and spin an odds-sized wheel with profile pictures and live odds shifts between games.
- **Event Mode & 50% Budget Cap:** Turn on Event Mode for sale nights so each member sets their own budget (in $5 steps) and can add games up to 50% of their budget contribution ($100 → $50, $25 → $12.50), keeping half the pot protected. Per-member remaining allowances show live in the cart bar with a bottom-right alert and shake feedback if a pick goes over cap.
- **Live Synced Wheel Spins (Discord Activity Exclusive):** Launch SteamFT as a Discord Activity in a voice channel so everyone in the family watches the exact same wheel spin, respin, and claim live together.
- **Kick + Lock Cooldown Seats:** Remove a kicked member from active contributions and libraries while keeping their 1-year Steam Family locked seat visible in the roster, seat count (6/6), and LFG open-seat checks until it unlocks.
- **Replace Multiple Members in LFG:** Full families can now list to replace several members at once.

### Changed
- **Faster, Try-First Start Screen:** First-time visitors now see the start screen on first paint and can paste profiles to preview their family right away without signing in first.
- **Consistent SteamFT Branding & Discord Activity Auth:** Streamlined naming to **SteamFT** across the site, and Discord Activity launches now re-verify the active Discord participant on every launch.

## [v1.6.1] - 2026-12-12
### Changed
- **Family listings no longer wait on every member:** Only the owner has to be fully public to list open seats. Members who haven't confirmed through the invite link, or whose game details are private, keep their seat but their games are left out of the family's library until they confirm and go public. Unconfirmed members' libraries are never read.

### Fixed
- **Privacy check names the member:** On the family listing card, the Steam privacy box now says whose settings it describes instead of reading as if it were about you.

## [v1.6.0] - 2026-12-11
### Added
- **LFG matching:** Solo players and families with open seats in the same country are paired by shareable games each side owns that the other wants.
- **Match cards in the inbox:** Each new match lands in your inbox bell (with a generic Discord DM heads-up). Both sides see only country, seat info, and wishlist overlap until both accept, when Discord username and Steam profile link are revealed.
- **Daily refresh & expiry:** Active LFG profiles are refreshed daily (pausing profiles that go private), and unanswered matches expire after 7 days.

### Notes
- Profiles receive at most 3 new matches per day and hold at most 3 open matches at once. Passed or expired pairs are never suggested again.

## [v1.5.0] - 2026-12-11
### Added
- **Replace a member:** A full family (6 of 6) can now list on LFG to replace one member. The owner picks who, with the lowest contributor suggested, and the app works out when the seat unlocks (a year after that member joined). Only the owner can see who it is.
- **Tell them, if you want:** The owner can tick "Tell them" so the member being replaced gets a notice in their inbox, with a Dismiss button. It is off by default, and the Discord message that points to it never mentions replacing anyone.

### Changed
- **Join dates are optional when you save a family.** They are now needed only to list on LFG. This reverses the v1.3.1 rule that every member needed one just to save. A date you do fill in must still be a real date that is not in the future.
- Listing on LFG, with open seats or to replace a member, needs every member's join date, and the card tells you who is missing.

## [v1.4.0] - 2026-12-11
### Added
- **Inbox:** A bell in the page header shows things that need your answer, with a badge for new items. Opening it marks them as seen.
- **Told when you're put on a waitlist:** If a family owner adds your Steam account to their waitlist, you now get a notice in your inbox with a **Remove me from it** button. Removing yourself takes you off that waitlist right away.
- **Discord heads-up:** If you linked Discord and joined the BelTeez Studio server, the `SteamFT` bot sends one short DM saying you have a new inbox item. It never names the family or the owner.

### Notes
- Owners can still add any Steam account to a waitlist. Saving the same roster again does not send a second notice, and neither do your own account or accounts that already hold a seat.

## [v1.3.1] - 2026-12-10
### Added
- **Member confirmation for LFG:** Every member of a family now confirms they're in it through the family's private invite link before the family can list open seats. Owners copy the link from the dashboard and can make a new one at any time; the old link stops working.
- **"Remove me from it":** If someone added your Steam account to a family you're not in, your home page and the LFG page show it and let you remove yourself, so a stranger can no longer lock you out of LFG or out of creating your own family.
- **"Where do I find join dates?":** A short guide next to every join date and seat unlock date field.

### Changed
- **Join dates are now required** for every active member when you create or save a family (the waitlist is exempt). Families saved without them need the dates filled in before the next roster save. New rows start blank instead of today's date.
- Owners can still add any Steam account to a roster, and unconfirmed members count everywhere except LFG.
- If your account is on a family roster you haven't confirmed, you need to confirm it (with the owner's invite link) or remove yourself before joining the LFG pool.
- Existing families are not confirmed automatically. Send the invite link to your members before listing open seats.

## [v1.3.0] - 2026-12-09
### Added
- **New start screen:** First-time visitors now see one question, "Got a Steam Family yet?", with two buttons: **Not yet, find me one** and **Yes, let's track it**. The feature list and FAQ moved below the fold.
- **Looking for a Family (`steamft.com/lfg`):** A short guided signup puts you in the LFG pool: confirm your Steam store country, pass the profile check, pick what you're after (join a family, start one, or either), and connect Discord. Matching opens in the next release; the pool fills now.
- **List your open seats:** Family owners with fewer than 6 members can list open seats (free now or with the unlock date from Steam) from the dashboard.
- **Welcome DM:** The `SteamFT` bot DMs everyone who joins the pool, and the site tells you if your DMs are turned off.
- **Guided Track flow:** "Yes, let's track it" signs you in and walks you through adding members and join dates.

### Requirements
- LFG requires a **fully public** Steam profile: profile, game details and wishlist (with at least one game). For family listings, every member must be fully public. The tracker itself still works with private members.
- LFG requires a linked Discord account and membership in the BelTeez Studio Discord server, so the bot can DM you matches.

## [v1.2.0] — 2026-11-29
### Added
- **`/profile` Flex Card v2 (`/api/og/profile`):** Real Steam header art next to every Top 5 Valuable and Most Played game, with a CDN fallback chain (Fastly → Cloudflare → capsule) and a branded monogram tile when art can't load. New `view` parameter (`overview`, `value`, `played`): the spotlight views show the #1 game as a hero with a share-of-catalog / share-of-playtime meter. Bundled Bebas Neue + Barlow Condensed (OFL) for BelTeez Studio typography, plus a `STEAMFT.COM` footer watermark.
- **Interactive `/profile` in Discord:** View buttons (Overview / Most Valuable / Most Played) and a region switcher (MA, US, EU, GB, BR, JP) re-render the card in place. **Compare with Me** shows any `/link`ed clicker a private side-by-side stat diff with a verdict. Also adds a **Launch Activity** button and a `steamft.com` link.

### Security
- Only the user who ran `/profile` can change that card. Others get a private notice instead. Re-renders have per-user cooldowns (4s for edits, 20s for compare) plus an in-flight lock per message, and controls expire after 1 hour. Card state lives in strictly validated component IDs, so controls survive bot restarts and tampered IDs are rejected.
- The card renderer only fetches images from Steam's own HTTPS CDNs, with per-image timeouts and size caps.

## [v1.1.0] — 2026-11-27
### Added
- **Family Trophy Cabinet & Achievement Tracker:** Replaced the volume-heavy Hall of Fame cards with 10–11 balanced trophies across **Skill/Rate** (`High Roller`, `Purist`, `Crown Jewel`), **Playtime** (`No-Lifer`, `One-Trick`), **Squad** (`Team Player`, `Target Locked`, `Bench MVP`), and **Volume** (`Biggest Whale`, `Library King`, `Exclusive Dealer`), complete with a clickable Member Trophy Rack and 2nd-place runner-up tracking.
- **Interactive Power Rankings & Head-to-Head:** Added Top-3 Power Podium, earned member badges, `ALL`/`ACTIVE`/`WAITLIST` filter pills, sortable columns (`Excl. %`, `Avg/Game`, etc.), Power Score breakdown bars, and a collapsible 2-member Head-to-Head comparator.
- **`/profile` Flex Command & PNG Card:** Added `/profile [user?] [steam?] [region?]` to the `SteamFT` Discord bot, powered by `/api/steam/profile` and `/api/og/profile` (custom PNG flex card with Steam Level, catalog value, shareable count, total playtime hours, Top 5 Valuable Games, and Top 5 Most Played Games).
- **Account-Synced Region & Theme:** Pricing region and theme selection now persist to your Steam account (`steamfam.steam_preferences` via `/api/me/preferences`) and sync across web and Discord Activity.
- **Automated Release Announcements:** Added `.github/workflows/discord-release.yml` and `scripts/announce-release.mjs` to post versioned changelogs straight to `#steamft-updates`.

### Fixed
- **Discord Activity Steam Sign-In:** Clicking **Sign in with Steam** inside the Discord Activity now opens `https://steamft.com/api/auth/steam?discord_link=...` externally via `sdk.commands.openExternalLink` instead of navigating the Activity iframe to Steam OpenID (which caused a white screen).

## [v1.0.0] — 2026-11-26
### Launched
- Live on **`https://steamft.com`** with Discord Embedded Activity, `SteamFT` Discord Bot (`/link`, `/family`, `/check`, `/kos`), 8 Themes Studio palettes, Monthly/Weekly Deltas with buy/dry streaks, Multi-Swap & 2-Family Fair Splitter, Discount & Shared Wishlist Tracker, and AGPL-3.0 open-source release.
