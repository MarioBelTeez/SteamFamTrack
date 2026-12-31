import { NextResponse } from "next/server";
import { readBotRequest } from "@/lib/bot-request";
import { getSteamFamDb } from "@/lib/supabase";
import { readBoards } from "@/lib/universal-board-store";

/** The leaderboards the way one person sees them, with their own entries marked. For our bot only. */
export async function POST(req: Request) {
  const body = await readBotRequest<{ steamId64?: unknown }>(req);
  if (!body) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const db = getSteamFamDb();
  if (!db) return NextResponse.json({ error: "No database" }, { status: 503 });
  try {
    const viewer = typeof body.steamId64 === "string" && /^\d{17}$/.test(body.steamId64) ? body.steamId64 : null;
    return NextResponse.json(await readBoards(db, viewer), { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("Leaderboards for the bot failed:", err);
    return NextResponse.json({ error: "Not available" }, { status: 502 });
  }
}
