import { NextResponse } from "next/server";
import { readBotRequest } from "@/lib/bot-request";
import { loadFamilyRecord } from "@/lib/family-access";
import { canEditFamilyCart } from "@/lib/family-cart";
import { checkPurchases, listPurchases } from "@/lib/purchase-store";
import { checkRateLimit } from "@/lib/rate-limit";
import { fetchSteamUserProfile } from "@/lib/steam-auth";
import { getSteamFamDb } from "@/lib/supabase";

const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });

/**
 * What a family still has to buy, for our bot. `steamId64` is who asks: they must be in the
 * family. With `mine`, their own Steam library is looked at right away.
 */
export async function POST(req: Request) {
  const body = await readBotRequest<{ familyId?: unknown; steamId64?: unknown; mine?: unknown }>(req);
  if (!body) return refuse("Not allowed", 401);
  if (typeof body.familyId !== "string" || typeof body.steamId64 !== "string") {
    return refuse("Send the family and who is asking.", 400);
  }
  const db = getSteamFamDb();
  if (!db) return refuse("No database", 503);
  try {
    const family = await loadFamilyRecord(db, { id: body.familyId }, body.steamId64);
    if (!family || !canEditFamilyCart(family.userRole)) {
      return refuse("Only members of this family can see what is left to buy.", 403);
    }
    let purchases = await listPurchases(db, family.id);
    const theirs = new Set(
      purchases.flatMap((p) => (p.status === "owed" && p.buyerSteamId64 === body.steamId64 ? p.id : []))
    );
    const apiKey = process.env.STEAM_API_KEY?.trim();
    if (apiKey) {
      const mine =
        body.mine === true && checkRateLimit(`bot-bought:${body.steamId64}`, 3, 60_000).allowed
          ? body.steamId64
          : undefined;
      try {
        if (await checkPurchases(db, family.id, purchases, apiKey, mine)) {
          purchases = await listPurchases(db, family.id);
        }
      } catch (err) {
        // The list is still right without a fresh look at Steam.
        console.error("[bot purchases] check failed:", err);
      }
    }
    const buyers = [...new Set(purchases.flatMap((p) => p.buyerSteamId64 ?? []))].slice(0, 12);
    const faces = Object.fromEntries(
      await Promise.all(buyers.map(async (id) => [id, (await fetchSteamUserProfile(id)).avatarUrl] as const))
    );
    const ticked = purchases.flatMap((p) => (p.status === "bought" && theirs.has(p.id) ? p.name : []));
    return NextResponse.json({ purchases, faces, ticked }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[bot purchases] failed:", err);
    return refuse("Not available", 502);
  }
}
