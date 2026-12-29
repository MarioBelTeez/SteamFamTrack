# SteamFT rework, part 1: menu, look and Buy together

Date: 2026-12-29. Status: approved 2026-12-29.

## Why

New visitors get lost in two places: the menu, and the cart, budgets and spin. The spin is also slow, and in Discord it shows no profile pictures, so the last family spin was done over screen share instead. The goals, in order: new families understand the site without help, the site looks like BelTeez, and a family spin is fun enough to share.

The rework has three parts, built one after the other. This document covers part 1 only.

1. **Menu, look and Buy together** (this document)
2. Setup page: one box to paste a link, instead of four ways to start and six empty fields
3. Reach and money: sharing the receipt as a picture, deal links

## What people will see

**Menu.** Seven tabs become five. Nothing is deleted.

| New | Holds today's |
|---|---|
| Family | Contribution Board, Monthly Deltas |
| Games | Overlap & Catalog |
| Buy together | Game & Discount Checker, cart, budgets, spin |
| Ranking | Family Leaderboard |
| More | Waitlist & Swap Simulator, Themes, and a link to Find a family (on the start screen today) |

Same names and order on computer and phone. On a phone they are the bottom bar.

**Buy together.** One path with four steps, always visible at the top: Cart, Budgets, Spin, Receipt.

- People can go back to any step. Spin opens once the cart has a game. Budgets can be skipped.
- Pasting a Steam link into the cart keeps working as it does now.
- Each step has one main button.

**Spin.** As in the approved mockup:

- Game art behind the wheel, everyone's picture on their slice, and a panel with each person's money left and chance.
- The winner slash crosses the wheel. In the panel, `-$25.99` pops up on the winner's row, their money counts down and their bar drains.
- Without budgets, the row shows what each person has been given to buy so far. There is no bar.
- The three most expensive games get a long spin (5.8 s). The rest are short (up to 2.1 s, less for big carts), so up to about 20 games takes around a minute.
- The wheel speeds up, then slows gently. The next spin starts from where the last one stopped.
- Skip stays available. Reduced motion shows results without the long spins.

**Receipt.** Who buys what, with totals per person. Today's claim and copy actions stay.

**Look.** BelTeez: one red, black, white, Bebas Neue titles, slanted cuts. The red theme becomes the default. Anyone who already picked a theme keeps it, and steam blue stays in the list. Colours come from the theme, so every theme still works, including the light ones.

## Rules for the odds

- With budgets, only people who can afford the game are on the wheel.
- "Skip owners" stays a setting, as today.
- With budgets in **Fairness** mode: chance = money left × a contribution factor. The factor is 1 for the lowest contributor and falls evenly to 0.25 for the highest. If everyone has contributed the same, it is 1 for all.
- With budgets in **Equal** mode: chance = money left only.
- Without budgets: unchanged.
- Free games when nobody has money left: equal chances.

The page says this in one sentence next to the wheel.

## Live spin everywhere

One person starts the spin, and every signed-in family member with Buy together open sees the same wheel, on the website or in Discord. Late joiners land on the current game. Closing it hides that spin for you only.

It needs a saved family with a shared cart, as today. Everyone else gets the same spin on their own screen.

## Approaches

1. **Rework inside the current app, screen by screen (picked).** Keeps the cart, budgets, live spin and tests that already work. Trade-off: old and new screens sit side by side on the branch until it is finished, so nothing goes live halfway.
2. **Rebuild the front end from scratch.** Cleaner code, but it means redoing months of fixed edge cases before anyone sees a benefit.
3. **Only restyle.** Fastest, but leaves the menu and the crowded cart page, which are what lose people.

## How it is built

- **Odds:** `src/lib/batch-spin.ts`. `baseDelta` already carries the contribution and is 0 for everyone in Equal mode, so `budgetOdds` can use it without new data.
- **Timing:** one shared function gives each game's length from its position and the cart size. The wheel and late-join sync (`computeSyncedGameIndex`, which assumes 6 s per game today) both use it, so they can't drift apart.
- **Live spin:** `GameCheckerCard.tsx` drops the Discord-only condition in `liveSpinEnabled`. The spin API already accepts any signed-in family member. `parseMember` in `src/lib/live-spin.ts` drops `budgetCents`, so it must be kept for viewers to see the money countdown. Older saved spins without it must still load.
- **Polling:** every 1.5 s only while Buy together is open and the tab is visible.
- **Pictures in Discord:** the wheel draws them inside an SVG, which Discord's address rewriting skips. A helper rewrites Steam avatar addresses when running in Discord. Avatar hosts that aren't mapped fall back to the initial.
- **Smooth wheel:** turn the whole SVG with a generated `linear()` easing instead of the current curve.
- **File sizes:** `GameCheckerCard.tsx` is 3,015 lines. The four steps become their own files as they are touched. No other clean-up.
- Next.js 16 differs from older versions: read `node_modules/next/dist/docs/` before changing Next code.

## Order

1. Odds, timing and live data, with tests
2. Wheel and spin screen, then the receipt
3. Cart and budgets as steps
4. Live spin on the website, pictures in Discord
5. New menu, default red theme
6. Check on phone, 1440 and 2560 wide, in red, blue and one light theme

## Done when

- All existing tests pass, with new ones for odds, timing, late joining and old saved spins.
- Two browsers signed in to one family show the same game and winner at the same time.
- A spin inside Discord shows the pictures.
- Every feature in today's seven tabs can be reached from the new menu.
- On a phone nothing scrolls sideways and no button covers the list.
- The owner has tried a preview link and said yes. Only then does it go live.

## Not in this part

Setup page, front page redesign, shareable picture, deal links, new accounts or sign-in, database changes, Discord bot changes.

## Must not happen

- Someone is given a game over their budget.
- Existing families lose a cart, budget, saved spin or theme.
- The site gets louder but not clearer. If a new visitor can't say what the next step is, it failed.

## Decided without asking

- Fairness reduces the top contributor's chance by at most 75%, the number used in the mockup.
- Everyone watching a live spin sees the money countdown, so family members see each other's budgets there.
