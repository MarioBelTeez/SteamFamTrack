import { NextResponse, type NextRequest } from "next/server";
import {
  countPlayers,
  latestGamesTracked,
  pickLfgTeasers,
  type HomeStats,
  type LfgRow,
  type SnapshotRow,
} from "@/lib/home-stats";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { getSteamFamDb } from "@/lib/supabase";

const CACHE = { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=3600" };

export async function GET(req: NextRequest) {
  const ip = getClientIp(req.headers);
  if (!checkRateLimit(`home-stats:${ip}`, 30, 60_000).allowed) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }
  const db = getSteamFamDb();
  if (!db) return NextResponse.json({ error: "Unavailable." }, { status: 503 });

  const [snapshots, members, lfg] = await Promise.all([
    db.from("monthly_snapshots").select("family_id, snapshot_month, unique_games_count"),
    db.from("family_members").select("steam_id64").eq("is_waitlist", false),
    db
      .from("lfg_profiles")
      .select("kind, country, seeking, open_seats, owned_appids")
      .eq("status", "active")
      .order("created_at", { ascending: false }),
  ]);
  if (snapshots.error || members.error || lfg.error) {
    console.error("Home stats failed:", snapshots.error ?? members.error ?? lfg.error);
    return NextResponse.json({ error: "Unavailable." }, { status: 502 });
  }

  const lfgRows = (lfg.data ?? []) as LfgRow[];
  const body: HomeStats = {
    gamesTracked: latestGamesTracked((snapshots.data ?? []) as SnapshotRow[]),
    players: countPlayers(members.data ?? []),
    lfgOpen: lfgRows.length,
    lfgTeasers: pickLfgTeasers(lfgRows),
  };
  return NextResponse.json(body, { headers: CACHE });
}
