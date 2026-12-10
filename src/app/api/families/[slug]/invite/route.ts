import type { NextRequest } from "next/server";
import { getSteamUserFromRequest } from "@/lib/family-access";
import {
  getOrCreateInviteToken,
  rotateInviteToken,
} from "@/lib/family-confirmation-store";
import { lfgError, lfgJson } from "@/lib/lfg-api";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { getSteamFamDb } from "@/lib/supabase";

interface RouteContext {
  params: Promise<{ slug: string }>;
}

// Owner-only: read (creating on first call) or rotate the family's secret invite token.
async function handle(req: NextRequest, context: RouteContext, rotate: boolean) {
  const ip = getClientIp(req.headers);
  if (!checkRateLimit(`family-invite:${ip}`, 30, 60_000).allowed) {
    return lfgError(429, "rate_limited", "Too many requests. Please wait a moment.");
  }

  const db = getSteamFamDb();
  if (!db) {
    return lfgError(503, "unavailable", "Database is not configured on this server.");
  }

  const user = getSteamUserFromRequest(req);
  if (!user) {
    return lfgError(401, "not_signed_in", "Sign in with Steam to manage the invite link.");
  }

  const { slug } = await context.params;
  const { data: family, error } = await db
    .from("families")
    .select("id, owner_steam_id64")
    .eq("slug", slug)
    .maybeSingle();
  if (error || !family) {
    return lfgError(404, "not_found", "Family group not found.");
  }
  if (family.owner_steam_id64 !== user.steamId64) {
    return lfgError(403, "not_owner", "Only the family owner can manage the invite link.");
  }

  try {
    const token = rotate
      ? await rotateInviteToken(db, family.id)
      : await getOrCreateInviteToken(db, family.id);
    return lfgJson({ token });
  } catch {
    return lfgError(500, "invite_failed", "Could not load the invite link. Try again.");
  }
}

export async function GET(req: NextRequest, context: RouteContext) {
  return handle(req, context, false);
}

export async function POST(req: NextRequest, context: RouteContext) {
  return handle(req, context, true);
}
