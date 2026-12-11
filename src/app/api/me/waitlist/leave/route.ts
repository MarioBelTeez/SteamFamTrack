import type { NextRequest } from "next/server";
import { getSteamUserFromRequest } from "@/lib/family-access";
import { lfgError, lfgJson, readJsonBody } from "@/lib/lfg-api";
import { completeWaitlistItems } from "@/lib/inbox-store";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { getSteamFamDb } from "@/lib/supabase";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// "Remove me from it": a signed-in user takes themselves off one family's waitlist.
// Only the caller's own waitlist rows are touched, never an active seat.
export async function POST(req: NextRequest) {
  if (!checkRateLimit(`me-waitlist-leave:${getClientIp(req.headers)}`, 10, 60_000).allowed) {
    return lfgError(429, "rate_limited", "Too many requests. Please wait a moment.");
  }
  const user = getSteamUserFromRequest(req);
  if (!user) return lfgError(401, "not_signed_in", "Sign in with Steam first.");
  const db = getSteamFamDb();
  if (!db) return lfgError(503, "unavailable", "Database is not configured on this server.");

  const body = (await readJsonBody(req)) as { familyId?: unknown } | null;
  const familyId = body && typeof body.familyId === "string" ? body.familyId : "";
  if (!UUID_RE.test(familyId)) {
    return lfgError(400, "invalid_input", "Invalid request payload.");
  }

  try {
    const { error } = await db
      .from("family_members")
      .delete()
      .eq("family_id", familyId)
      .eq("steam_id64", user.steamId64)
      .eq("is_waitlist", true);
    if (error) throw new Error(error.message);
    // Idempotent: if the spot is already gone (the owner removed them first, or this
    // is a retry after a partial failure) the notice still closes and the call succeeds.
    await completeWaitlistItems(db, user.steamId64, familyId);
    return lfgJson({ ok: true });
  } catch (err) {
    console.error("Waitlist leave failed:", err instanceof Error ? err.message : err);
    return lfgError(500, "server_error", "Couldn't remove you from that waitlist. Try again.");
  }
}
