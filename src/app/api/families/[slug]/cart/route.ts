import { NextRequest, NextResponse } from "next/server";
import {
  decideCartAdd,
  parseBudgetPatch,
  parsePickedForSteamId64,
} from "@/lib/cart-budget";
import {
  getSteamUserFromRequest,
  loadFamilyRecord,
} from "@/lib/family-access";
import {
  canEditFamilyCart,
  canRemoveCartItem,
  CART_MAX_ITEMS,
  parseCartMutation,
} from "@/lib/family-cart";
import {
  clearCartBudgets,
  listCartBudgets,
  listCartItems,
  listCartPickMembers,
  removeCartRows,
  setCartBudget,
  setCartRow,
} from "@/lib/family-cart-store";
import { checkRateLimit } from "@/lib/rate-limit";
import { getSteamFamDb } from "@/lib/supabase";

interface RouteContext {
  params: Promise<{ slug: string }>;
}

type Resolved =
  | { error: NextResponse }
  | {
      db: NonNullable<ReturnType<typeof getSteamFamDb>>;
      familyId: string;
      userRole: "owner" | "active";
      steamId64: string;
      personaName: string;
    };

/** Shared by every verb: DB present, signed in, family exists, caller may edit its cart. */
async function resolveCartAccess(
  req: NextRequest,
  context: RouteContext
): Promise<Resolved> {
  const db = getSteamFamDb();
  if (!db) {
    return {
      error: NextResponse.json(
        { error: "Database is not configured on this server." },
        { status: 503 }
      ),
    };
  }

  const user = getSteamUserFromRequest(req);
  if (!user) {
    return {
      error: NextResponse.json(
        { error: "Sign in with Steam to use the family cart." },
        { status: 401 }
      ),
    };
  }

  const { slug } = await context.params;
  const family = await loadFamilyRecord(db, { slug }, user.steamId64);
  if (!family) {
    return {
      error: NextResponse.json(
        { error: "Family group not found." },
        { status: 404 }
      ),
    };
  }

  if (!canEditFamilyCart(family.userRole)) {
    return {
      error: NextResponse.json(
        { error: "Only members of this family can use its cart." },
        { status: 403 }
      ),
    };
  }

  return {
    db,
    familyId: family.id,
    userRole: family.userRole as "owner" | "active",
    steamId64: user.steamId64,
    personaName: user.personaName,
  };
}

function rateLimited(steamId64: string, slug: string): NextResponse | null {
  const rl = checkRateLimit(`family-cart:${steamId64}:${slug}`, 120, 10 * 60 * 1000);
  if (rl.allowed) return null;
  return NextResponse.json(
    { error: `Too many cart changes. Try again in ${rl.resetInSeconds}s.` },
    { status: 429, headers: { "Retry-After": String(rl.resetInSeconds) } }
  );
}

export async function GET(req: NextRequest, context: RouteContext) {
  const access = await resolveCartAccess(req, context);
  if ("error" in access) return access.error;

  try {
    const [items, budgets] = await Promise.all([
      listCartItems(access.db, access.familyId),
      listCartBudgets(access.db, access.familyId),
    ]);
    return NextResponse.json({ items, budgets });
  } catch (error) {
    console.error("[family-cart] list failed:", error);
    return NextResponse.json({ error: "Could not load the cart." }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, context: RouteContext) {
  const access = await resolveCartAccess(req, context);
  if ("error" in access) return access.error;

  const { slug } = await context.params;
  const limited = rateLimited(access.steamId64, slug);
  if (limited) return limited;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    body = null;
  }
  // Says outright whether to add or remove, so a stale screen cannot flip a change back.
  const mutation = parseCartMutation(body);
  if (!mutation) {
    return NextResponse.json(
      { error: "Send a Steam game and whether it is in the cart." },
      { status: 400 }
    );
  }

  // Picks are charged to whoever is signed in (the session cookie: web Steam or Discord login,
  // or the Discord Activity participant). Only the owner may name another member, for
  // someone who isn't signed in; resolveCartPickActor refuses it for everyone else.
  const pickedFor = parsePickedForSteamId64(body);
  if (!pickedFor.ok) {
    return NextResponse.json(
      { error: "pickedForSteamId64 must be a 17-digit SteamID64." },
      { status: 400 }
    );
  }

  try {
    // Who the pick is recorded as added by (and whose 50% cap it counts against).
    let actor = { steamId64: access.steamId64, name: access.personaName };
    if (mutation.inCart) {
      const [currentItems, budgets, members] = await Promise.all([
        listCartItems(access.db, access.familyId),
        listCartBudgets(access.db, access.familyId),
        listCartPickMembers(access.db, access.familyId),
      ]);
      const decision = decideCartAdd({
        requester: {
          steamId64: access.steamId64,
          name: access.personaName,
          isOwner: access.userRole === "owner",
        },
        pickedForSteamId64: pickedFor.steamId64,
        members,
        items: currentItems,
        budgets,
        game: mutation.game,
      });
      if (!decision.ok) {
        return NextResponse.json(
          { error: decision.error, rejected: decision.rejected },
          { status: decision.status }
        );
      }
      actor = { steamId64: decision.steamId64, name: decision.name };
    } else if (access.userRole !== "owner") {
      const existing = (await listCartItems(access.db, access.familyId)).find(
        (item) => item.game.appid === mutation.game.appid
      );
      if (
        existing &&
        !canRemoveCartItem(existing, { steamId64: access.steamId64, isOwner: false })
      ) {
        // 409, not 403: the cart screen reads 403 as "no access" and leaves the shared cart.
        return NextResponse.json(
          {
            error: `${existing.addedByName} added this game. Only they or the family owner can remove it.`,
            rejected: "not-yours",
          },
          { status: 409 }
        );
      }
    }

    const result = await setCartRow(
      access.db,
      access.familyId,
      mutation.game,
      mutation.inCart,
      actor.steamId64,
      actor.name,
      access.userRole === "owner" ? undefined : access.steamId64
    );
    if (result.rejected === "full") {
      return NextResponse.json(
        { error: `Cart is full (${CART_MAX_ITEMS} games).` },
        { status: 409 }
      );
    }
    const [items, budgets] = await Promise.all([
      listCartItems(access.db, access.familyId),
      listCartBudgets(access.db, access.familyId),
    ]);
    return NextResponse.json({ items, budgets });
  } catch (error) {
    console.error("[family-cart] toggle failed:", error);
    return NextResponse.json({ error: "Could not update the cart." }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest, context: RouteContext) {
  const access = await resolveCartAccess(req, context);
  if ("error" in access) return access.error;

  const { slug } = await context.params;
  const limited = rateLimited(access.steamId64, slug);
  if (limited) return limited;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    body = null;
  }

  if (
    body &&
    typeof body === "object" &&
    (body as { clearBudgets?: unknown }).clearBudgets === true
  ) {
    if (access.userRole !== "owner") {
      return NextResponse.json(
        { error: "Only the family owner can reset everyone's budgets." },
        { status: 403 }
      );
    }
    try {
      await clearCartBudgets(access.db, access.familyId);
      const [items, budgets] = await Promise.all([
        listCartItems(access.db, access.familyId),
        listCartBudgets(access.db, access.familyId),
      ]);
      return NextResponse.json({ items, budgets });
    } catch (error) {
      console.error("[family-cart] clear budgets failed:", error);
      return NextResponse.json({ error: "Could not reset budgets." }, { status: 500 });
    }
  }

  const patch = parseBudgetPatch(body);
  if (!patch) {
    return NextResponse.json(
      { error: "Send a valid budget amount in cents." },
      { status: 400 }
    );
  }

  const targetSteamId64 = patch.steamId64 ?? access.steamId64;
  if (targetSteamId64 !== access.steamId64 && access.userRole !== "owner") {
    return NextResponse.json(
      { error: "Only the family owner can edit another member's budget." },
      { status: 403 }
    );
  }

  try {
    await setCartBudget(access.db, access.familyId, targetSteamId64, patch.budgetCents);
    const [items, budgets] = await Promise.all([
      listCartItems(access.db, access.familyId),
      listCartBudgets(access.db, access.familyId),
    ]);
    return NextResponse.json({ items, budgets });
  } catch (error) {
    console.error("[family-cart] budget update failed:", error);
    return NextResponse.json({ error: "Could not save the budget." }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, context: RouteContext) {
  const access = await resolveCartAccess(req, context);
  if ("error" in access) return access.error;

  const { slug } = await context.params;
  const limited = rateLimited(access.steamId64, slug);
  if (limited) return limited;

  // No body clears the cart; a body with `appids` removes only those games. Either way members
  // only take out games they added, and the owner can take out any. The one exception is
  // `claimed`: saving a spin's result takes the claimed games out for whoever added them.
  let appids: number[] | undefined;
  let claimed = false;
  const text = await req.text().catch(() => "");
  if (text.trim()) {
    let parsed: { appids?: unknown; claimed?: unknown } | null = null;
    try {
      parsed = JSON.parse(text) as { appids?: unknown; claimed?: unknown };
    } catch {
      parsed = null;
    }
    const list = parsed?.appids;
    if (
      !Array.isArray(list) ||
      list.length > CART_MAX_ITEMS ||
      !list.every((id) => typeof id === "number" && Number.isInteger(id) && id > 0)
    ) {
      return NextResponse.json(
        { error: "Send a list of game ids to remove." },
        { status: 400 }
      );
    }
    appids = list as number[];
    claimed = parsed?.claimed === true;
  }

  try {
    await removeCartRows(access.db, access.familyId, {
      appids,
      onlyAddedBy:
        access.userRole === "owner" || claimed ? undefined : access.steamId64,
    });
    const [items, budgets] = await Promise.all([
      listCartItems(access.db, access.familyId),
      listCartBudgets(access.db, access.familyId),
    ]);
    return NextResponse.json({ items, budgets });
  } catch (error) {
    console.error("[family-cart] clear failed:", error);
    return NextResponse.json({ error: "Could not clear the cart." }, { status: 500 });
  }
}
