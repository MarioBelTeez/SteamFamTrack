import type { NextRequest } from "next/server";
import { getSteamUserFromRequest } from "@/lib/family-access";
import { lfgError, lfgJson } from "@/lib/lfg-api";
import { listInboxItems } from "@/lib/inbox-store";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { getSteamFamDb } from "@/lib/supabase";

/** The signed-in account's open inbox items and how many are unread. */
export async function GET(req: NextRequest) {
  if (!checkRateLimit(`me-inbox:${getClientIp(req.headers)}`, 30, 60_000).allowed) {
    return lfgError(429, "rate_limited", "Too many requests. Please wait a moment.");
  }
  const user = getSteamUserFromRequest(req);
  if (!user) return lfgJson({ items: [], unreadCount: 0 });
  const db = getSteamFamDb();
  if (!db) return lfgError(503, "unavailable", "Database is not configured on this server.");
  try {
    const items = await listInboxItems(db, user.steamId64);
    return lfgJson({
      items,
      unreadCount: items.filter((item) => item.state === "new").length,
    });
  } catch (err) {
    console.error("Inbox load failed:", err instanceof Error ? err.message : err);
    return lfgError(500, "server_error", "Couldn't load your inbox.");
  }
}
