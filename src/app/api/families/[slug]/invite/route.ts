import type { NextRequest } from "next/server";
import { getSteamUserFromRequest } from "@/lib/family-access";
import { currentSlug } from "@/lib/family-slug";
import { splitByConfirmation } from "@/lib/family-confirmation";
import {
  getConfirmedSteamIds,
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
    .eq("slug", (await currentSlug(db, slug).catch(() => null)) ?? slug)
    .maybeSingle();
  if (error || !family) {
    return lfgError(404, "not_found", "Family group not found.");
  }
  if (family.owner_steam_id64 !== user.steamId64) {
    return lfgError(403, "not_owner", "Only the family owner can manage the invite link.");
  }

  try {
    if (rotate) {
      return lfgJson({ token: await rotateInviteToken(db, family.id) });
    }
    const [token, confirmedSteamIds, rows] = await Promise.all([
      getOrCreateInviteToken(db, family.id),
      getConfirmedSteamIds(db, family.id),
      db
        .from("family_members")
        .select("steam_id64, display_name, persona_name, position")
        .eq("family_id", family.id)
        .eq("is_waitlist", false)
        .order("position", { ascending: true }),
    ]);
    if (rows.error) throw new Error(rows.error.message);
    const roster = (rows.data ?? []).map((r) => ({
      steamId64: typeof r.steam_id64 === "string" && r.steam_id64 ? r.steam_id64 : null,
      name: String(r.persona_name || r.display_name || r.steam_id64 || "Member"),
    }));
    const { pending } = splitByConfirmation({
      ownerSteamId64: family.owner_steam_id64,
      members: roster,
      confirmedSteamIds,
    });
    const pendingSet = new Set(pending);
    return lfgJson({
      token,
      members: roster.map((m) => ({ ...m, confirmed: !pendingSet.has(m) })),
    });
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
