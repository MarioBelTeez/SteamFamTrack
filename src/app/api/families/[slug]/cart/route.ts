import { NextRequest, NextResponse } from "next/server";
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
  listCartItems,
  removeCartRows,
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
    return NextResponse.json({
      items: await listCartItems(access.db, access.familyId),
    });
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

  try {
    const result = await setCartRow(
      access.db,
      access.familyId,
      mutation.game,
      mutation.inCart,
      access.steamId64,
      access.personaName
    );
    if (result.rejected === "full") {
      return NextResponse.json(
        { error: `Cart is full (${CART_MAX_ITEMS} games).` },
        { status: 409 }
      );
    }
    return NextResponse.json({
      items: await listCartItems(access.db, access.familyId),
    });
  } catch (error) {
    console.error("[family-cart] toggle failed:", error);
    return NextResponse.json({ error: "Could not update the cart." }, { status: 500 });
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
    return NextResponse.json({
      items: await listCartItems(access.db, access.familyId),
    });
  } catch (error) {
    console.error("[family-cart] clear failed:", error);
    return NextResponse.json({ error: "Could not clear the cart." }, { status: 500 });
  }
}
