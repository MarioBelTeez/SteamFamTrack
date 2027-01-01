import { NextRequest, NextResponse } from "next/server";
import { getSteamUserFromRequest } from "@/lib/family-access";
import { checkRateLimit } from "@/lib/rate-limit";
import { fetchMemberLibrariesLive } from "@/lib/steam";
import { getSteamFamDb } from "@/lib/supabase";
import { isTitleId, readPlayStats, readTitles, type TitlesPayload } from "@/lib/titles";
import { keepTitles, readKeptTitles, readSiteStats, wearTitle } from "@/lib/titles-store";
import { fetchShowable, readBoards } from "@/lib/universal-board-store";

const NO_STORE = { headers: { "Cache-Control": "no-store" } };
const fail = (error: string, status: number) => NextResponse.json({ error }, { status, ...NO_STORE });

/** Someone's titles, counted from their Steam library as it is now. New ones are saved. */
export async function GET(req: NextRequest) {
  const user = getSteamUserFromRequest(req);
  if (!user) return fail("Sign in with Steam to unlock titles.", 401);
  const db = getSteamFamDb();
  const apiKey = process.env.STEAM_API_KEY?.trim();
  if (!db || !apiKey) return fail("Titles aren't available right now.", 503);
  if (!checkRateLimit(`titles:${user.steamId64}`, 20, 10 * 60_000).allowed) {
    return fail("That was a lot of checks. Try again in a few minutes.", 429);
  }

  try {
    const [{ kept, worn }, steam, site, boards] = await Promise.all([
      readKeptTitles(db, user.steamId64),
      // US prices, so a title takes the same library everywhere.
      fetchMemberLibrariesLive([{ id: "me", name: user.personaName, steamUrlOrId: user.steamId64 }], "us", apiKey),
      readSiteStats(db, user.steamId64),
      readBoards(db, user.steamId64),
    ]);
    const library = steam.libraries[0];
    const play = readPlayStats(library ?? { games: [] });
    const places = boards.players.entries.filter((e) => e.mine).flatMap((e) => Object.values(e.rank));
    const titles = readTitles(play, { ...site, bestPlace: places.length > 0 ? Math.min(...places) : null }, kept);
    const fresh = titles.filter((t) => t.unlocked && !kept.has(t.id)).map((t) => t.id);
    await keepTitles(db, user.steamId64, fresh);

    const showable = await fetchShowable(play.top.map((g) => g.appid));
    const art = play.top.flatMap((g) => showable.get(g.appid) ?? [])[0];
    const payload: TitlesPayload = {
      name: library?.personaName || user.personaName,
      avatarUrl: library?.avatarUrl ?? "",
      art: art?.image ?? null,
      libraryShown: Boolean(library),
      titles,
      fresh,
      worn,
    };
    return NextResponse.json(payload, NO_STORE);
  } catch (err) {
    console.error("Titles failed:", err);
    return fail("Your titles didn't load. Try again in a minute.", 502);
  }
}

/** Puts one of your titles on, or takes it off with null. */
export async function POST(req: NextRequest) {
  const user = getSteamUserFromRequest(req);
  if (!user) return fail("Sign in with Steam to wear a title.", 401);
  const db = getSteamFamDb();
  if (!db) return fail("Titles aren't available right now.", 503);
  const body = (await req.json().catch(() => null)) as { title?: unknown } | null;
  const title = body?.title;
  if (title !== null && !isTitleId(title)) return fail("There is no such title.", 400);
  try {
    if (!(await wearTitle(db, user.steamId64, title))) return fail("You haven't unlocked this title yet.", 403);
    return NextResponse.json({ worn: title }, NO_STORE);
  } catch (err) {
    console.error("Wearing a title failed:", err);
    return fail("That didn't save. Try again.", 502);
  }
}
