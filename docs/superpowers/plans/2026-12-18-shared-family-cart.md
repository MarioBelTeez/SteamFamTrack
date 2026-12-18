# Shared Family Cart Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Game Checker's spin cart becomes one list per saved family, stored server-side, visible to every active member, surviving refresh, shown in a **Cart (n)** tab.

**Architecture:** A `steamfam.family_cart_items` table behind `GET/PUT/DELETE /api/families/[slug]/cart`, authorised by the same Steam session cookie and `family.userRole` as the other family routes. A client hook loads it for saved families and refetches on tab focus and every 20 s; unsaved/anonymous use falls back to `localStorage`. Pure helpers in `src/lib/family-cart.ts` carry the testable logic.

**Tech Stack:** Next.js 16 route handlers, Supabase (`steamfam` schema), React 19, `node --test` with `--experimental-strip-types`.

**Spec:** `docs/superpowers/specs/2026-12-18-shared-family-cart-design.md`

## Global Constraints

- Only `userRole` `"owner"` or `"active"` may read or write the cart; `"waitlist"` and signed-out get 403/401.
- Poll interval 20 s plus refetch on `visibilitychange` to visible. No websockets, no Supabase realtime.
- One row per (family, appid); cart capped at 50 items.
- The spin stays local: `runBatchSpin` reads the cart at click time and is not synced.
- Work in `C:\Users\rayan\Projects\SteamFamTrack-winter` (branch `look-pass`). Files mix CRLF and LF: edit with the Edit tool, not scripted replacements. Do not push; commits stay local until Mario says so.

## Review Focus

- A waitlisted or signed-out caller must get 403/401 and the UI must not show an error banner for the local fallback.
- Two people adding the same game at once leaves exactly one row (upsert on the unique key).
- A malformed `game` JSON from the API or `localStorage` is dropped by the parser, never crashes the page.
- The 51st item is rejected with a clear message, not silently dropped.
- DB not configured (503) or network failure keeps the last known cart and falls back to local storage.
- A poll arriving while the spin modal is open must not change the running batch (the batch is built from a snapshot at click time).

---

### Task 1: Pure cart helpers

**Files:**
- Create: `src/lib/family-cart.ts`
- Test: `src/lib/family-cart.test.ts`
- Modify: `package.json` (append `src/lib/family-cart.test.ts` to the `test` script)

**Interfaces:**
- Produces:
  - `export const CART_MAX_ITEMS = 50`
  - `export interface FamilyCartItem { game: EnrichedStoreGame; addedByName: string; addedAt: string }`
  - `export function canEditFamilyCart(role: "owner" | "active" | "waitlist" | undefined): boolean`
  - `export function parseCartItems(raw: unknown): FamilyCartItem[]` (drops invalid entries, dedupes by `game.appid`, caps at `CART_MAX_ITEMS`)
  - `export function toggleCartItem(items: FamilyCartItem[], game: EnrichedStoreGame, addedByName: string, now?: string): { items: FamilyCartItem[]; added: boolean; rejected?: "full" }`
- Consumes: `EnrichedStoreGame` from `src/lib/steam-check.ts`.

- [ ] **Step 1: Write the failing tests** in `family-cart.test.ts`, using the dynamic-import style of `inbox.test.ts`:
  - `canEditFamilyCart`: `"owner"` and `"active"` true; `"waitlist"` and `undefined` false.
  - `parseCartItems`: valid entry kept; entry with no numeric `game.appid` dropped; duplicate appid kept once; non-array input returns `[]`; 60 valid entries return 50.
  - `toggleCartItem`: adds when absent (`added: true`); removes when present (`added: false`); at 50 items adding a new appid returns the unchanged list with `rejected: "full"`.
- [ ] **Step 2: Run** `node --experimental-strip-types --test src/lib/family-cart.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** the signatures above in `src/lib/family-cart.ts`. A game counts as valid when `typeof game.appid === "number"` and `typeof game.name === "string"`.
- [ ] **Step 4: Run** the same command. Expected: all PASS.
- [ ] **Step 5: Commit** `feat: pure helpers for the shared family cart`.

### Task 2: Table, store and API route

**Files:**
- Create: `supabase/migrations/014_family_cart.sql`, `src/lib/family-cart-store.ts`, `src/app/api/families/[slug]/cart/route.ts`

**Interfaces:**
- Consumes: `FamilyCartItem`, `parseCartItems`, `canEditFamilyCart`, `toggleCartItem`, `CART_MAX_ITEMS` (Task 1); `getSteamFamDb`, `getSteamUserFromRequest`, `loadFamilyRecord`, `checkRateLimit`, `getClientIp` (existing).
- Produces:
  - `listCartItems(db: SteamFamDb, familyId: string): Promise<FamilyCartItem[]>`
  - `toggleCartRow(db: SteamFamDb, familyId: string, game: EnrichedStoreGame, steamId64: string, addedByName: string): Promise<{ added: boolean; rejected?: "full" }>`
  - `clearCartRows(db: SteamFamDb, familyId: string): Promise<void>`
  - HTTP: `GET /api/families/[slug]/cart` → `{ items: FamilyCartItem[] }`; `PUT` body `{ game: EnrichedStoreGame }` → `{ added: boolean, items }`, 409 `{ error: "Cart is full (50 games)." }` when full; `DELETE` → `{ items: [] }`. 401 signed-out, 403 non-editor, 503 no DB, 404 unknown family.

- [ ] **Step 1: Migration `014_family_cart.sql`**: table `steamfam.family_cart_items(family_id uuid references steamfam.families(id) on delete cascade, appid integer, game jsonb not null, added_by_steam_id64 text not null, added_by_name text not null, added_at timestamptz not null default now(), primary key (family_id, appid))`. Mirror the grants/RLS lines of `010_inbox_items.sql`.
- [ ] **Step 2: Store** (`family-cart-store.ts`): `listCartItems` selects rows ordered by `added_at` and maps through `parseCartItems`. `toggleCartRow` deletes the row if it exists, else counts rows (reject `"full"` at 50) and upserts on `(family_id, appid)` so a concurrent double-add stays one row.
- [ ] **Step 3: Route**: follow the auth shape of `src/app/api/families/[slug]/route.ts` GET (503 / 401 / `loadFamilyRecord` / 404), then 403 unless `canEditFamilyCart(family.userRole)`. Rate-limit PUT/DELETE with `checkRateLimit` keyed on steamId64. Validate the PUT body's `game.appid` is a number.
- [ ] **Step 4: Verify** `npx tsc --noEmit` and `npm run lint` pass with no new errors.
- [ ] **Step 5: Commit** `feat: family cart table and API`.

### Task 3: Client hook (shared with local fallback)

**Files:**
- Create: `src/components/useFamilyCart.ts`

**Interfaces:**
- Consumes: Task 1 helpers; Task 2 HTTP API.
- Produces: `useFamilyCart(opts: { familySlug?: string; role?: "owner" | "active" | "waitlist"; userName?: string }): { items: FamilyCartItem[]; games: EnrichedStoreGame[]; shared: boolean; error: string | null; toggle: (game: EnrichedStoreGame) => void; remove: (appid: number) => void; clear: () => void }`

- [ ] **Step 1: Implement.** `shared` is true when `familySlug` is set and `canEditFamilyCart(role)`. Shared: load on mount, refetch on `visibilitychange` (visible) and every 20 s; `toggle`/`remove`/`clear` update state optimistically then call PUT/DELETE and replace state with the server's `items`; on 409 set `error` to the server message; on 401/403/503/network failure keep the last known items and fall back to the local path without setting `error` for 401/403/503. Local: same storage pattern as `loadStarredFromStorage` in `GameCheckerCard.tsx` with key `steamft-cart-v1`, parsed through `parseCartItems`.
- [ ] **Step 2: Verify** `npx tsc --noEmit` passes.
- [ ] **Step 3: Commit** `feat: useFamilyCart hook with local fallback`.

### Task 4: Cart tab and wiring

**Files:**
- Modify: `src/components/GameCheckerCard.tsx` (props near line 97, `BrowserTab` at line 63, `cart` state near line 485, `toggleCart` near line 1018, tab buttons near line 1730, Starred tab near line 2033, `CartBar` usage near line 2090); `src/components/FamilyDashboard.tsx:1842`

**Interfaces:**
- Consumes: `useFamilyCart` (Task 3).
- Produces: `GameCheckerCardProps` gains `familySlug?: string` and `familyRole?: "owner" | "active" | "waitlist"`.

- [ ] **Step 1: Pass props.** In `FamilyDashboard.tsx` give `GameCheckerCard` `familySlug={activeSavedFamily?.slug}` and `familyRole={activeSavedFamily?.userRole}`.
- [ ] **Step 2: Replace cart state.** Remove `useState<EnrichedStoreGame[]>([])` for `cart`; use `const { items: cartItems, games: cart, toggle: toggleCart, remove: removeFromCart, clear: clearCart, shared: cartShared, error: cartError } = useFamilyCart({ familySlug, role: familyRole, userName: currentUserName })`. Keep `cartAppIds`, `runBatchSpin`, `cartHeaderImages` working off `cart`. `CartBar` `onClear`/`onRemove` call `clearCart`/`removeFromCart`.
- [ ] **Step 3: Add the tab.** Extend `BrowserTab` with `"cart"`. Add a **Cart (n)** button after Starred in the same style (`ShoppingCart` icon, count `cart.length`). The tab body lists each item with header image, name, price, "added by {addedByName}", a remove button, a total, and the Spin button (calls `runBatchSpin`). Show `cartError` above the list when set, and "Shared with your family" when `cartShared`, else "Saved on this device".
- [ ] **Step 4: Clear after claims.** In `saveBatchClaims` call `clearCart()` after claims are written.
- [ ] **Step 5: Verify** `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run build` all pass. Then run the dev server and check by hand: add games, refresh (still there), open a second browser as another member (appears within 20 s), signed-out view (local cart, no error banner).
- [ ] **Step 6: Commit** `feat: Cart tab backed by the shared family cart`.
