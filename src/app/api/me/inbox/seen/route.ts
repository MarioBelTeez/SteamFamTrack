import type { NextRequest } from "next/server";
import { getSteamUserFromRequest } from "@/lib/family-access";
import { lfgError, lfgJson, readJsonBody } from "@/lib/lfg-api";
import { markInboxSeen } from "@/lib/inbox-store";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { getSteamFamDb } from "@/lib/supabase";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Marks the signed-in account's unread items as seen (all, or only the given ids). */
export async function POST(req: NextRequest) {
  if (!checkRateLimit(`me-inbox-seen:${getClientIp(req.headers)}`, 30, 60_000).allowed) {
    return lfgError(429, "rate_limited", "Too many requests. Please wait a moment.");
  }
  const user = getSteamUserFromRequest(req);
  if (!user) return lfgError(401, "not_signed_in", "Sign in with Steam first.");
  const db = getSteamFamDb();
  if (!db) return lfgError(503, "unavailable", "Database is not configured on this server.");

  const body = (await readJsonBody(req)) as { ids?: unknown } | null;
  let ids: string[] | undefined;
  if (body && body.ids !== undefined) {
    if (
      !Array.isArray(body.ids) ||
      body.ids.length > 100 ||
      !body.ids.every((id) => typeof id === "string" && UUID_RE.test(id))
    ) {
      return lfgError(400, "invalid_input", "Invalid request payload.");
    }
    ids = body.ids as string[];
  }

  try {
    await markInboxSeen(db, user.steamId64, ids);
    return lfgJson({ ok: true });
  } catch (err) {
    console.error("Inbox seen failed:", err instanceof Error ? err.message : err);
    return lfgError(500, "server_error", "Couldn't update your inbox.");
  }
}
