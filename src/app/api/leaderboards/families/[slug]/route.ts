import { NextResponse, type NextRequest } from "next/server";
import { getSteamUserFromRequest } from "@/lib/family-access";
import { readFamilyPage } from "@/lib/family-page-store";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { getSteamFamDb } from "@/lib/supabase";

const NO_STORE = { "Cache-Control": "no-store" };
export const maxDuration = 60;

const fail = (error: string, status: number) =>
  NextResponse.json({ error }, { status, headers: NO_STORE });

/** The picture wall and library of a family that is open to visitors. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  if (!checkRateLimit(`family-page:${getClientIp(req.headers)}`, 30, 60_000).allowed) {
    return fail("Too many requests. Wait a minute and try again.", 429);
  }
  const db = getSteamFamDb();
  if (!db) return fail("Families are not available right now.", 503);
  try {
    const { slug } = await params;
    const viewer = getSteamUserFromRequest(req)?.steamId64 ?? null;
    const page = await readFamilyPage(db, slug, viewer);
    // The same answer for a private family and one that doesn't exist.
    return page ? NextResponse.json(page, { headers: NO_STORE }) : fail("This family is private.", 404);
  } catch (err) {
    console.error("Family page failed:", err);
    return fail("Steam didn't answer. Try again.", 502);
  }
}
