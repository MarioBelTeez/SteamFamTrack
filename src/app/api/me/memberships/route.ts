import type { NextRequest } from "next/server";
import { getSteamUserFromRequest } from "@/lib/family-access";
import { lfgError, lfgJson } from "@/lib/lfg-api";
import { listUnconfirmedMemberships } from "@/lib/lfg-store";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { getSteamFamDb } from "@/lib/supabase";

/** Families whose roster holds the signed-in account without its confirmation. */
export async function GET(req: NextRequest) {
  if (!checkRateLimit(`me-memberships:${getClientIp(req.headers)}`, 30, 60_000).allowed) {
    return lfgError(429, "rate_limited", "Too many requests. Please wait a moment.");
  }
  const user = getSteamUserFromRequest(req);
  if (!user) return lfgJson({ unconfirmedFamilies: [] });
  const db = getSteamFamDb();
  if (!db) return lfgError(503, "unavailable", "Database is not configured on this server.");
  try {
    return lfgJson({ unconfirmedFamilies: await listUnconfirmedMemberships(db, user.steamId64) });
  } catch (err) {
    console.error("Membership lookup failed:", err instanceof Error ? err.message : err);
    return lfgError(500, "server_error", "Couldn't load your family memberships.");
  }
}
