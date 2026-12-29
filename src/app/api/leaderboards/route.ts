import { NextResponse, type NextRequest } from "next/server";
import { getSteamUserFromRequest } from "@/lib/family-access";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { getSteamFamDb } from "@/lib/supabase";
import { readBoards, setHidden } from "@/lib/universal-board-store";

const NO_STORE = { "Cache-Control": "no-store" };

const fail = (error: string, status: number) =>
  NextResponse.json({ error }, { status, headers: NO_STORE });

/** The boards of all players and all families. Anyone may read them. */
export async function GET(req: NextRequest) {
  if (!checkRateLimit(`leaderboards:${getClientIp(req.headers)}`, 60, 60_000).allowed) {
    return fail("Too many requests. Wait a minute and try again.", 429);
  }
  const db = getSteamFamDb();
  if (!db) return fail("The leaderboards are not available right now.", 503);
  try {
    const viewer = getSteamUserFromRequest(req)?.steamId64 ?? null;
    return NextResponse.json(await readBoards(db, viewer), { headers: NO_STORE });
  } catch (err) {
    console.error("Leaderboards failed:", err);
    return fail("The leaderboards are not available right now.", 502);
  }
}

/** Hide or show yourself, or a family you own. Body: { hidden, familyId? }. */
export async function PATCH(req: NextRequest) {
  const user = getSteamUserFromRequest(req);
  if (!user) return fail("Sign in with Steam first.", 401);
  if (!checkRateLimit(`leaderboards-hide:${user.steamId64}`, 20, 60_000).allowed) {
    return fail("Too many requests. Wait a minute and try again.", 429);
  }
  const db = getSteamFamDb();
  if (!db) return fail("The leaderboards are not available right now.", 503);

  let body: { hidden?: unknown; familyId?: unknown } | null;
  try {
    body = await req.json();
  } catch {
    body = null;
  }
  if (typeof body?.hidden !== "boolean") return fail("Say whether to hide or show.", 400);
  if (body.familyId !== undefined && typeof body.familyId !== "string") {
    return fail("That family was not found.", 400);
  }

  try {
    if (body.familyId === undefined) {
      await setHidden(db, "player", user.steamId64, body.hidden);
    } else {
      const { data: family } = await db
        .from("families")
        .select("id, owner_steam_id64")
        .eq("id", body.familyId)
        .maybeSingle();
      if (!family || family.owner_steam_id64 !== user.steamId64) {
        return fail("Only the family's owner can do that.", 403);
      }
      await setHidden(db, "family", family.id, body.hidden);
    }
    return NextResponse.json({ hidden: body.hidden }, { headers: NO_STORE });
  } catch (err) {
    console.error("Leaderboard hide failed:", err);
    return fail("That didn't save. Try again.", 502);
  }
}
