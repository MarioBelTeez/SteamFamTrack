# Changelog — SteamFamTrack (`steamft.com`)

All notable releases of **SteamFamTrack** (Web App, Discord Activity, and `SteamFT` Discord Bot) are documented here.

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
