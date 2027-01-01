import { NextResponse } from "next/server";
import { readBotRequest } from "@/lib/bot-request";
import { fetchMemberLibrariesLive, fetchSteamLevel, readSteamProfileFlex, resolveSteamId64 } from "@/lib/steam";
import { getSteamFamDb } from "@/lib/supabase";
import { moneyFormat, NO_SITE_STATS, readFacts, readPlayStats, readTitles, titleWorn } from "@/lib/titles";
import { readWornTitle } from "@/lib/titles-store";
import { STEAM_REGIONS, type SteamRegion } from "@/lib/types";

/** What someone is like on Steam: the title they wear, or the one that fits them, and three facts. For our bot only. */
export async function POST(req: Request) {
  const body = await readBotRequest<{ query?: unknown; region?: unknown }>(req);
  if (!body) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const apiKey = process.env.STEAM_API_KEY?.trim();
  if (!apiKey) return NextResponse.json({ error: "No Steam key" }, { status: 503 });
  const query = typeof body.query === "string" ? body.query.trim() : "";
  if (!query) return NextResponse.json({ error: "No profile asked for" }, { status: 400 });
  const region =
    typeof body.region === "string" && body.region in STEAM_REGIONS ? (body.region as SteamRegion) : "ma";

  try {
    const steamId64 = await resolveSteamId64(query, apiKey);
    const db = getSteamFamDb();
    const load = async (prices: SteamRegion) => {
      const { libraries, warnings } = await fetchMemberLibrariesLive(
        [{ id: "profile", name: query, steamUrlOrId: steamId64 }],
        prices,
        apiKey
      );
      if (!libraries[0]) throw new Error(warnings[0]?.reason || "This library is private");
      return libraries[0];
    };
    const [level, shown, inUs, chosen] = await Promise.all([
      fetchSteamLevel(steamId64, apiKey),
      load(region),
      // Titles go by US prices everywhere.
      region === "us" ? null : load("us"),
      db ? readWornTitle(db, steamId64) : null,
    ]);
    const play = readPlayStats(inUs ?? shown);
    const titles = readTitles(play, NO_SITE_STATS, new Set(chosen ? [chosen] : []));
    const title = titleWorn(titles, play, NO_SITE_STATS, chosen);
    return NextResponse.json(
      {
        profile: readSteamProfileFlex(shown, level, region),
        symbol: STEAM_REGIONS[region].symbol,
        title: title?.name ?? null,
        facts: readFacts(readPlayStats(shown), title?.id ?? null, moneyFormat(STEAM_REGIONS[region])),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("A profile for the bot failed:", err);
    return NextResponse.json({ error: "Could not read this profile" }, { status: 502 });
  }
}
