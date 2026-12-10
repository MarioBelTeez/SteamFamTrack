import { NextResponse, type NextRequest } from "next/server";
import { decideConfirm } from "@/lib/family-confirmation";
import { addConfirmation } from "@/lib/family-confirmation-store";
import { getLfgContext, lfgError, lfgJson, readJsonBody } from "@/lib/lfg-api";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// "Yes, this is my family": a signed-in account confirms its own active seat.
// Same rules as the invite link; the session proves it is really them.
export async function POST(req: NextRequest) {
  const ctx = getLfgContext(req, 10);
  if (ctx instanceof NextResponse) return ctx;
  const { user, db } = ctx;
  if (!user) return lfgError(401, "not_signed_in", "Sign in with Steam first.");

  const body = (await readJsonBody(req)) as { familyId?: unknown } | null;
  const familyId = body && typeof body.familyId === "string" ? body.familyId : "";
  if (!UUID_RE.test(familyId)) {
    return lfgError(400, "invalid_input", "Invalid request payload.");
  }

  try {
    const { data: family, error: famErr } = await db
      .from("families")
      .select("id, name, owner_steam_id64")
      .eq("id", familyId)
      .maybeSingle();
    if (famErr) throw new Error(famErr.message);

    const activeSteamIds: string[] = [];
    const waitlistSteamIds: string[] = [];
    if (family) {
      const { data: rows, error: memErr } = await db
        .from("family_members")
        .select("steam_id64, is_waitlist")
        .eq("family_id", familyId);
      if (memErr) throw new Error(memErr.message);
      for (const r of rows ?? []) {
        if (typeof r.steam_id64 !== "string" || !r.steam_id64) continue;
        (r.is_waitlist ? waitlistSteamIds : activeSteamIds).push(r.steam_id64);
      }
    }

    const decision = decideConfirm({
      family: family
        ? { ownerSteamId64: typeof family.owner_steam_id64 === "string" ? family.owner_steam_id64 : null }
        : null,
      viewerSteamId64: user.steamId64,
      activeSteamIds,
      waitlistSteamIds,
    });
    if (!decision.ok) {
      return lfgError(decision.code === "invalid_link" ? 404 : 403, decision.code, decision.error);
    }

    await addConfirmation(db, familyId, user.steamId64);
    return lfgJson({ confirmed: true, familyName: String(family!.name ?? "") });
  } catch (err) {
    console.error("Membership confirm failed:", err instanceof Error ? err.message : err);
    return lfgError(500, "server_error", "Couldn't confirm right now. Try again.");
  }
}
