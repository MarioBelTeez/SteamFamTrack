import { NextResponse, type NextRequest } from "next/server";
import type { SteamFamDb } from "@/lib/family-access";
import { decideConfirm, isInviteTokenShape } from "@/lib/family-confirmation";
import {
  addConfirmation,
  findFamilyByInviteToken,
  getConfirmedSteamIds,
} from "@/lib/family-confirmation-store";
import { getLfgContext, lfgError, lfgJson } from "@/lib/lfg-api";

interface RouteContext {
  params: Promise<{ token: string }>;
}

const INVALID_LINK =
  "This invite link is no longer valid. Ask the family owner for a new one.";

async function loadRoster(db: SteamFamDb, familyId: string) {
  const { data, error } = await db
    .from("family_members")
    .select("steam_id64, is_waitlist")
    .eq("family_id", familyId);
  if (error) throw new Error(error.message);
  const activeSteamIds: string[] = [];
  const waitlistSteamIds: string[] = [];
  for (const row of data ?? []) {
    if (typeof row.steam_id64 !== "string" || !row.steam_id64) continue;
    (row.is_waitlist ? waitlistSteamIds : activeSteamIds).push(row.steam_id64);
  }
  return { activeSteamIds, waitlistSteamIds };
}

async function resolveFamily(db: SteamFamDb, token: string) {
  if (!isInviteTokenShape(token)) return null;
  return findFamilyByInviteToken(db, token);
}

export async function GET(req: NextRequest, context: RouteContext) {
  const ctx = getLfgContext(req);
  if (ctx instanceof NextResponse) return ctx;
  const { token } = await context.params;

  try {
    const family = await resolveFamily(ctx.db, token);
    if (!family) return lfgError(404, "invalid_link", INVALID_LINK);

    if (!ctx.user) {
      return lfgJson({ family: { name: family.name }, signedIn: false, onRoster: false, confirmed: false });
    }

    const viewer = ctx.user.steamId64;
    const { activeSteamIds } = await loadRoster(ctx.db, family.id);
    const onRoster = activeSteamIds.includes(viewer);
    const confirmed =
      onRoster &&
      (viewer === family.ownerSteamId64 ||
        (await getConfirmedSteamIds(ctx.db, family.id)).includes(viewer));
    return lfgJson({ family: { name: family.name }, signedIn: true, onRoster, confirmed });
  } catch {
    return lfgError(500, "invite_failed", "Could not load this invite. Try again.");
  }
}

export async function POST(req: NextRequest, context: RouteContext) {
  const ctx = getLfgContext(req, 10);
  if (ctx instanceof NextResponse) return ctx;
  if (!ctx.user) {
    return lfgError(401, "not_signed_in", "Sign in with Steam to confirm your spot.");
  }
  const { token } = await context.params;

  try {
    const family = await resolveFamily(ctx.db, token);
    const roster = family
      ? await loadRoster(ctx.db, family.id)
      : { activeSteamIds: [], waitlistSteamIds: [] };
    const decision = decideConfirm({
      family,
      viewerSteamId64: ctx.user.steamId64,
      ...roster,
    });
    if (!decision.ok) {
      return lfgError(decision.code === "invalid_link" ? 404 : 403, decision.code, decision.error);
    }
    await addConfirmation(ctx.db, family!.id, ctx.user.steamId64);
    return lfgJson({ confirmed: true, familyName: family!.name });
  } catch {
    return lfgError(500, "invite_failed", "Could not confirm right now. Try again.");
  }
}
