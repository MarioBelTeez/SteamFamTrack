import { NextRequest, NextResponse } from "next/server";
import {
  canAddGameUnderBudget,
  parseBudgetPatch,
  parsePickedForSteamId64,
  resolveCartPickActor,
} from "@/lib/cart-budget";
import {
  getSteamUserFromRequest,
  loadFamilyRecord,
} from "@/lib/family-access";
import {
  canEditFamilyCart,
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

  // Optional: a member adding picks for someone else on a sale night ("Picking for").
  const pickedFor = parsePickedForSteamId64(body);
  if (!pickedFor.ok) {
    return NextResponse.json(
      { error: "pickedForSteamId64 must be a 17-digit SteamID64." },
      { status: 400 }
    );
  }

  try {
    // Whose 50% cap the pick is charged to, and who it is recorded as added by.
    let actor = { steamId64: access.steamId64, name: access.personaName, pickedForOther: false };
    if (mutation.inCart && pickedFor.steamId64) {
      const resolved = resolveCartPickActor({
        requesterSteamId64: access.steamId64,
        requesterName: access.personaName,
        pickedForSteamId64: pickedFor.steamId64,
        members: await listCartPickMembers(access.db, access.familyId),
      });
      if (!resolved.ok) {
        return NextResponse.json(
          { error: resolved.error, rejected: "not-a-member" },
          { status: resolved.status }
        );
      }
      actor = resolved;
    }

    if (mutation.inCart) {
      const [currentItems, budgets] = await Promise.all([
        listCartItems(access.db, access.familyId),
        listCartBudgets(access.db, access.familyId),
      ]);
      const check = canAddGameUnderBudget(
        currentItems,
        budgets,
        actor.steamId64,
        mutation.game,
        actor.name
      );
      if (!check.allowed) {
        const whose = actor.pickedForOther ? `${actor.name}'s` : "your";
        const message =
          check.reason === "no-budget"
            ? actor.pickedForOther
              ? `${actor.name} has no wheel budget yet. Set it before adding paid games for them.`
              : "Set your wheel budget contribution first before adding paid games."
            : `Exceeds ${whose} 50% wheel cap (${(check.capCents / 100).toFixed(2)} max on ${(check.budgetCents / 100).toFixed(2)} budget — ${(check.remainingCents / 100).toFixed(2)} left).`;
        return NextResponse.json(
          { error: message, rejected: check.reason },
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
      actor.name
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

  // No body clears the whole cart. A body with `appids` removes only those games.
  let appids: number[] | undefined;
  const text = await req.text().catch(() => "");
  if (text.trim()) {
    let parsed: { appids?: unknown } | null = null;
    try {
      parsed = JSON.parse(text) as { appids?: unknown };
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
  }

  try {
    await removeCartRows(access.db, access.familyId, appids);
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
