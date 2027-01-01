# SteamFT Discord bot

Standalone Discord bot for **SteamFT** built with `discord.js` v14, `@supabase/supabase-js`, and the SteamFT Next.js API. Supports both **Guild Install** (servers) and **User Install** (DMs and private group chats).

## Commands

| Command | What it does |
| --- | --- |
| `/link` | Gives you your own address to sign in with Steam. Only connections confirmed this way count (`discord_links.verified_at`). |
| `/unlink` | Disconnects your Steam account. |
| `/family board` | Who carries the family, and what it has together. Buttons: spin the wheel (opens the Activity) and open the board. |
| `/family monthly` | The last monthly count compared with the month before. |
| `/family simulate <remove_name> <add_name>` | What changes if someone leaves and someone from the waiting list joins. |
| `/family waitlist` | Who is waiting and when each seat opens. |
| `/owes` | Who still has to buy what after the last spins. "I bought mine" looks in your Steam library and ticks it off. |
| `/leaderboard [who] [by]` | The best players or families. "Where am I?" shows your own place, only to you. |
| `/kos` | Kill on sight: whoever brings the least to the family. |
| `/check <game>` | What a game costs, if it can be shared and who in your family has it. |
| `/profile [user] [steam] [region]` | What someone is like on Steam: the title they wear on SteamFT (or the one that fits them) and three facts about how they play. Prices in another country, and a button to compare. |
| `/wrapped [mode]` | The year on Steam of your family or one player. |

Commands about a family take an optional `family` name for people who are in more than one.

## Pictures

The site draws every picture (`/api/bot/card`) and answers what only it knows (`/api/bot/leaderboards`, `/api/bot/purchases`). The bot signs these requests with `DISCORD_LINK_SECRET`, so nobody else can use them. When a picture fails, the same message is sent in words. What a picture says is decided in `src/cards.ts`.

## Prerequisites

1. Apply all Supabase migrations (at least up to `025`) from `supabase/migrations/`.
2. Ensure your SteamFT Next.js app is reachable at `STEAMFAM_API_URL` and shares the same `DISCORD_LINK_SECRET`.
3. Create a Discord Application & Bot in the [Discord Developer Portal](https://discord.com/developers/applications):
   - Copy the **Application ID** (`DISCORD_CLIENT_ID`) and **Bot Token** (`DISCORD_TOKEN`).
   - No privileged gateway intents are required — only `GatewayIntentBits.Guilds` and slash commands (`applications.commands`).
   - Enable both **Guild Install** and **User Install** under *Installation* if you want users to run commands in DMs and private channels.

## Setup & Run

```bash
cd discord-bot
npm install
cp .env.example .env
```

Fill in `.env`:

- `DISCORD_TOKEN` — Bot token
- `DISCORD_CLIENT_ID` — Application client ID
- `DISCORD_GUILD_ID` — *(Optional)* Server ID for instant guild-level command registration during development
- `STEAMFAM_API_URL` — Base URL of your SteamFT web app (e.g. `https://steamft.com` or `http://localhost:3000`)
- `DISCORD_LINK_SECRET` — Shared HMAC secret matching the web app's `DISCORD_LINK_SECRET`
- `SUPABASE_URL` — Your Supabase URL
- `SUPABASE_SERVICE_ROLE_KEY` — Service role key (for `steamfam.discord_links` and family lookups)

Register slash commands:

```bash
npm run register
```

Run in development (watch mode):

```bash
npm run dev
```

Or build and run in production:

```bash
npm run build
npm start
```
