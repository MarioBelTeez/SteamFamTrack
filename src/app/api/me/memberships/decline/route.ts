import { NextResponse, type NextRequest } from "next/server";
import { decideDecline } from "@/lib/family-confirmation";
import { removeConfirmations } from "@/lib/family-confirmation-store";
import { getLfgContext, lfgError, lfgJson, readJsonBody } from "@/lib/lfg-api";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// "This isn't my family": a signed-in user removes their own active seat from a
// family someone else added them to. Only the caller's own rows are touched.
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
      .select("id, owner_steam_id64")
      .eq("id", familyId)
      .maybeSingle();
    if (famErr) throw new Error(famErr.message);

    let activeSteamIds: string[] = [];
    if (family) {
      const { data: rows, error: memErr } = await db
        .from("family_members")
        .select("steam_id64")
        .eq("family_id", familyId)
        .eq("is_waitlist", false);
      if (memErr) throw new Error(memErr.message);
      activeSteamIds = (rows ?? [])
        .map((r: { steam_id64: unknown }) => r.steam_id64)
        .filter((v): v is string => typeof v === "string" && v.length > 0);
    }

    const decision = decideDecline({
      ownerSteamId64:
        family && typeof family.owner_steam_id64 === "string" ? family.owner_steam_id64 : null,
      viewerSteamId64: user.steamId64,
      activeSteamIds,
    });
    if (!decision.ok) {
      return lfgError(decision.code === "is_owner" ? 403 : 404, decision.code, decision.error);
    }

    const { error: delErr } = await db
      .from("family_members")
      .delete()
      .eq("family_id", familyId)
      .eq("steam_id64", user.steamId64)
      .eq("is_waitlist", false);
    if (delErr) throw new Error(delErr.message);
    await removeConfirmations(db, familyId, [user.steamId64]);

    return lfgJson({ ok: true });
  } catch (err) {
    console.error("Membership decline failed:", err instanceof Error ? err.message : err);
    return lfgError(500, "server_error", "Couldn't remove you from that family. Try again.");
  }
}
