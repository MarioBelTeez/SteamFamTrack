import { NextResponse, type NextRequest } from "next/server";
import { parseEmblem } from "@/lib/emblem";
import { getSteamUserFromRequest } from "@/lib/family-access";
import { loadFamilyPageAccess, readFamilyPage, setFamilyEmblem } from "@/lib/family-page-store";
import { checkRateLimit } from "@/lib/rate-limit";
import { getSteamFamDb } from "@/lib/supabase";

const NO_STORE = { "Cache-Control": "no-store" };
export const maxDuration = 60;

const fail = (error: string, status: number) =>
  NextResponse.json({ error }, { status, headers: NO_STORE });

type Context = { params: Promise<{ slug: string }> };

/** The family, when the visitor owns it. */
async function open(req: NextRequest, { params }: Context) {
  const user = getSteamUserFromRequest(req);
  if (!user) return fail("Sign in with Steam first.", 401);
  if (!checkRateLimit(`family-emblem:${user.steamId64}`, 20, 60_000).allowed) {
    return fail("Too many requests. Wait a minute and try again.", 429);
  }
  const db = getSteamFamDb();
  if (!db) return fail("Families are not available right now.", 503);
  const { slug } = await params;
  const access = await loadFamilyPageAccess(db, slug, user.steamId64);
  if (!access?.isMember) return fail("That family was not found.", 404);
  if (!access.isOwner) return fail("Only the family's owner can do that.", 403);
  return { db, family: access.family, viewer: user.steamId64 };
}

/** Saves the emblem. The picture has to be of a game on the family's page, so never an adult-only one. */
export async function PUT(req: NextRequest, context: Context) {
  try {
    const result = await open(req, context);
    if (result instanceof NextResponse) return result;
    const { db, family, viewer } = result;
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const page = await readFamilyPage(db, family.slug, viewer);
    const cover = page?.games.find((g) => g.appid === body?.appid)?.cover;
    if (!cover) return fail("Pick a game your family has.", 400);
    const emblem = parseEmblem({ ...body, cover });
    if (!emblem) return fail("That emblem can't be saved. Change something and try again.", 400);
    await setFamilyEmblem(db, family.id, emblem);
    return NextResponse.json({ emblem }, { headers: NO_STORE });
  } catch (err) {
    console.error("Saving a family emblem failed:", err);
    return fail("That didn't save. Try again.", 502);
  }
}

export async function DELETE(req: NextRequest, context: Context) {
  try {
    const result = await open(req, context);
    if (result instanceof NextResponse) return result;
    await setFamilyEmblem(result.db, result.family.id, null);
    return NextResponse.json({ emblem: null }, { headers: NO_STORE });
  } catch (err) {
    console.error("Removing a family emblem failed:", err);
    return fail("That didn't save. Try again.", 502);
  }
}
