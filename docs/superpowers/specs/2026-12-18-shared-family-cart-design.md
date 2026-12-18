# Shared family cart (design)

Approved by Mario on 2026-12-18 in chat.

## Intent and why
The Game Checker's spin cart lives in component state, so it vanishes on refresh,
and each person only sees their own. Families buy together, so the cart should be
one list the whole family shares and that survives a refresh.

## Goals
- One cart per saved family, visible to every active member.
- Survives refresh and closing the page.
- A **Cart (n)** tab beside Family Wishlists and Starred.
- Unsaved / pasted-profile use keeps a local cart that now also survives refresh.

## Non-goals
- Live-synced spinning. The spin stays a screenshare.
- Websockets or Supabase realtime.
- Bundles and the flashier wheel: separate designs, later. The cart row shape must
  not block bundles (a row is "one purchasable thing with a price").

## Anti-goals
- Waitlisted friends editing the cart.
- Anything that lets someone outside the family read or change the cart.

## Approaches considered
1. **Server table per family, polled** (chosen): fits the existing private,
   Steam-login family model; no new infrastructure.
2. Supabase realtime: live updates but new moving parts for a feature that is
   screenshared anyway.
3. Keep it in `localStorage`: not shared, which defeats the purpose.

## Design
- Migration `014_family_cart.sql`: table `steamfam.family_cart_items`
  (family_id, appid, game jsonb snapshot of `EnrichedStoreGame`, added_by_steam_id64,
  added_at), unique on (family_id, appid).
- `GET/PUT /api/families/[slug]/cart`, same auth as the family routes: Steam session
  cookie, active members only (`family.userRole` is a member, not waitlist).
  PUT says explicitly whether a game is in the cart (`inCart: true|false`), so a stale screen cannot flip it back; DELETE with no body clears, with `{ appids }` removes only those. Game JSON is rebuilt from known fields and restricted to Steam URLs (`normalizeGame`).
- Client: cart state loads from the API for saved families, from `localStorage` for
  unsaved ones. Refetch on tab focus and every ~20s. Two people adding at once merge
  because rows are per appid.
- UI: **Cart (n)** tab shows each game, who added it, remove, and the Spin button.
  "Save claims" removes only the claimed games from the cart.

## Left to the builder
- Exact table/column names, rate limiting (reuse `checkRateLimit`), the poll
  implementation, tab styling matching the existing tabs.
