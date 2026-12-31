import { NextResponse, type NextRequest } from "next/server";
import { parseEmblem } from "@/lib/emblem";
import { getSteamUserFromRequest } from "@/lib/family-access";
import { familyPagePath, familyPageState } from "@/lib/family-page";
import { loadFamilyPageAccess, setFamilyPage } from "@/lib/family-page-store";
import { checkRateLimit } from "@/lib/rate-limit";
import { getSteamFamDb } from "@/lib/supabase";

const NO_STORE = { "Cache-Control": "no-store" };

const fail = (error: string, status: number) =>
  NextResponse.json({ error }, { status, headers: NO_STORE });

type Context = { params: Promise<{ slug: string }> };

async function open(req: NextRequest, { params }: Context) {
  const user = getSteamUserFromRequest(req);
  if (!user) return fail("Sign in with Steam first.", 401);
  if (!checkRateLimit(`family-visibility:${user.steamId64}`, 40, 60_000).allowed) {
    return fail("Too many requests. Wait a minute and try again.", 429);
  }
  const db = getSteamFamDb();
  if (!db) return fail("Families are not available right now.", 503);
  const { slug } = await params;
  const access = await loadFamilyPageAccess(db, slug, user.steamId64);
  if (!access?.isMember) return fail("That family was not found.", 404);
  return { db, access };
}

/** Who can open the family's page, for the people in it. */
export async function GET(req: NextRequest, context: Context) {
  try {
    const result = await open(req, context);
    if (result instanceof NextResponse) return result;
    const { family, rules } = result.access;
    return NextResponse.json(
      {
        state: familyPageState(rules),
        offBoard: rules.hidden,
        url: familyPagePath(family.slug),
        emblem: parseEmblem(family.emblem),
      },
      { headers: NO_STORE }
    );
  } catch (err) {
    console.error("Family visibility failed:", err);
    return fail("That didn't load. Try again.", 502);
  }
}

/** The owner opens the page to everyone or keeps it private. Body: { page: "open" | "private" }. */
export async function PATCH(req: NextRequest, context: Context) {
  try {
    const result = await open(req, context);
    if (result instanceof NextResponse) return result;
    const { db, access } = result;
    if (!access.isOwner) return fail("Only the family's owner can do that.", 403);
    const body = (await req.json().catch(() => null)) as { page?: unknown } | null;
    if (body?.page !== "open" && body?.page !== "private") return fail("Say open or private.", 400);
    await setFamilyPage(db, access.family.id, body.page);
    return NextResponse.json(
      { state: familyPageState({ ...access.rules, choice: body.page }) },
      { headers: NO_STORE }
    );
  } catch (err) {
    console.error("Family visibility change failed:", err);
    return fail("That didn't save. Try again.", 502);
  }
}
