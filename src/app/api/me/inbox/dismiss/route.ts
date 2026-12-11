import type { NextRequest } from "next/server";
import { getSteamUserFromRequest } from "@/lib/family-access";
import { lfgError, lfgJson, readJsonBody } from "@/lib/lfg-api";
import { dismissInboxItem } from "@/lib/inbox-store";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { getSteamFamDb } from "@/lib/supabase";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Closes one of the signed-in account's own inbox items (the Dismiss button on a notice). */
export async function POST(req: NextRequest) {
  if (!checkRateLimit(`me-inbox-dismiss:${getClientIp(req.headers)}`, 30, 60_000).allowed) {
    return lfgError(429, "rate_limited", "Too many requests. Please wait a moment.");
  }
  const user = getSteamUserFromRequest(req);
  if (!user) return lfgError(401, "not_signed_in", "Sign in with Steam first.");
  const db = getSteamFamDb();
  if (!db) return lfgError(503, "unavailable", "Database is not configured on this server.");

  const body = (await readJsonBody(req)) as { id?: unknown } | null;
  const id = body && typeof body.id === "string" ? body.id : "";
  if (!UUID_RE.test(id)) return lfgError(400, "invalid_input", "Invalid request payload.");

  try {
    await dismissInboxItem(db, user.steamId64, id);
    return lfgJson({ ok: true });
  } catch (err) {
    console.error("Inbox dismiss failed:", err instanceof Error ? err.message : err);
    return lfgError(500, "server_error", "Couldn't update your inbox.");
  }
}
