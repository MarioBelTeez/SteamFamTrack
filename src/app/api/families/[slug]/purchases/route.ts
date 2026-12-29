import { NextRequest, NextResponse } from "next/server";
import {
  getSteamUserFromRequest,
  loadFamilyRecord,
  resolveMembersWithSteamIds,
} from "@/lib/family-access";
import { canEditFamilyCart } from "@/lib/family-cart";
import { getLiveSpin, updateLiveSpinStatus } from "@/lib/live-spin-store";
import {
  checkPurchases,
  correctPurchase,
  listPurchases,
  removePurchase,
  savePurchasesFromSpin,
} from "@/lib/purchase-store";
import { parsePurchasePatch, type PurchaseBuyer } from "@/lib/purchases";
import { checkRateLimit } from "@/lib/rate-limit";
import { getSteamFamDb } from "@/lib/supabase";
import { STEAM_REGIONS, type SavedFamilyData } from "@/lib/types";

interface RouteContext {
  params: Promise<{ slug: string }>;
}

type Access =
  | { error: NextResponse }
  | {
      db: NonNullable<ReturnType<typeof getSteamFamDb>>;
      family: SavedFamilyData;
      steamId64: string;
    };

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const CURRENCIES = new Set<string>(Object.values(STEAM_REGIONS).map((r) => r.currency));

const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });

async function resolveAccess(
  req: NextRequest,
  context: RouteContext,
  ownerOnly = false
): Promise<Access> {
  const db = getSteamFamDb();
  if (!db) return { error: refuse("Database is not configured on this server.", 503) };
  const user = getSteamUserFromRequest(req);
  if (!user) return { error: refuse("Sign in with Steam to see the receipt.", 401) };
  const { slug } = await context.params;
  const family = await loadFamilyRecord(db, { slug }, user.steamId64);
  if (!family) return { error: refuse("Family group not found.", 404) };
  if (!canEditFamilyCart(family.userRole)) {
    return { error: refuse("Only members of this family can see its receipt.", 403) };
  }
  if (ownerOnly && family.userRole !== "owner") {
    return { error: refuse("Only the family owner can correct the receipt.", 403) };
  }
  return { db, family, steamId64: user.steamId64 };
}

const apiKey = () => process.env.STEAM_API_KEY?.trim() || undefined;

async function buyersOf(family: SavedFamilyData): Promise<Map<string, PurchaseBuyer>> {
  const members = await resolveMembersWithSteamIds(family.members, apiKey());
  return new Map(members.map((m) => [m.id, { steamId64: m.steamId64, name: m.name }]));
}

async function readBody(req: NextRequest): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await req.json();
    return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** The family's receipt, after looking for games people bought since the last time. */
export async function GET(req: NextRequest, context: RouteContext) {
  const access = await resolveAccess(req, context);
  if ("error" in access) return access.error;
  const { db, family } = access;
  try {
    let purchases = await listPurchases(db, family.id);
    const key = apiKey();
    if (key) {
      try {
        if (await checkPurchases(db, family.id, purchases, key)) {
          purchases = await listPurchases(db, family.id);
        }
      } catch (error) {
        // The list is still right without a fresh look at Steam.
        console.error("[purchases] check failed:", error);
      }
    }
    return NextResponse.json({ purchases });
  } catch (error) {
    console.error("[purchases] list failed:", error);
    return refuse("Could not load the receipt.", 500);
  }
}

/** Saves the family's latest spin. The server reads its own copy, never the browser's. */
export async function POST(req: NextRequest, context: RouteContext) {
  const access = await resolveAccess(req, context);
  if ("error" in access) return access.error;
  const { db, family, steamId64 } = access;

  const rl = checkRateLimit(`purchases:${steamId64}`, 30, 10 * 60 * 1000);
  if (!rl.allowed) return refuse(`Too many saves. Try again in ${rl.resetInSeconds}s.`, 429);

  const body = await readBody(req);
  if (typeof body.currency !== "string" || !CURRENCIES.has(body.currency)) {
    return refuse("Send the currency of the spin.", 400);
  }
  try {
    const spin = await getLiveSpin(db, family.id);
    if (!spin || spin.spinId !== body.spinId || spin.status === "closed") {
      return refuse("There's a newer spin. Open that one to save it.", 409);
    }
    // Saved already: the owner may have corrected it since, so leave it alone. Spins claimed
    // before receipts existed have nothing saved yet.
    const saved = await listPurchases(db, family.id);
    if (!saved.some((p) => p.spinId === spin.spinId)) {
      await savePurchasesFromSpin(db, family.id, spin, await buyersOf(family), body.currency, apiKey());
      await updateLiveSpinStatus(db, family.id, spin.spinId, "claimed");
    }
    return NextResponse.json({ purchases: await listPurchases(db, family.id) });
  } catch (error) {
    console.error("[purchases] save failed:", error);
    return refuse("Could not save the receipt.", 500);
  }
}

export async function PATCH(req: NextRequest, context: RouteContext) {
  const access = await resolveAccess(req, context, true);
  if ("error" in access) return access.error;
  const { db, family } = access;

  const { id, ...rest } = await readBody(req);
  const patch = parsePurchasePatch(rest);
  if (typeof id !== "string" || !UUID.test(id) || !patch) {
    return refuse("Send the game and what to change.", 400);
  }
  try {
    let buyer: PurchaseBuyer | null = null;
    if (patch.buyerSteamId64) {
      const buyers = [...(await buyersOf(family)).values()];
      buyer = buyers.find((b) => b.steamId64 === patch.buyerSteamId64) ?? null;
      if (!buyer) return refuse("That person isn't in the family.", 400);
    }
    if (!(await correctPurchase(db, family.id, id, patch, buyer))) {
      return refuse("That game is no longer on the receipt.", 404);
    }
    return NextResponse.json({ purchases: await listPurchases(db, family.id) });
  } catch (error) {
    console.error("[purchases] correct failed:", error);
    return refuse("Could not save the correction.", 500);
  }
}

export async function DELETE(req: NextRequest, context: RouteContext) {
  const access = await resolveAccess(req, context, true);
  if ("error" in access) return access.error;
  const { db, family } = access;

  const { id } = await readBody(req);
  if (typeof id !== "string" || !UUID.test(id)) return refuse("Send the game to remove.", 400);
  try {
    if (!(await removePurchase(db, family.id, id))) {
      return refuse("That game is no longer on the receipt.", 404);
    }
    return NextResponse.json({ purchases: await listPurchases(db, family.id) });
  } catch (error) {
    console.error("[purchases] remove failed:", error);
    return refuse("Could not remove the game.", 500);
  }
}
