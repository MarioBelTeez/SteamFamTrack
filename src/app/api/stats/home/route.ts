import { NextResponse, type NextRequest } from "next/server";
import {
  countLfg,
  countPlayers,
  openSpotsIn,
  pickLfgTeasers,
  type HomeStats,
  type LfgRow,
} from "@/lib/home-stats";
import { normalizeCountry } from "@/lib/lfg";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { getSteamFamDb } from "@/lib/supabase";

// Varies per visitor (country), so only the browser may cache it.
const CACHE = { "Cache-Control": "private, max-age=300" };

export async function GET(req: NextRequest) {
  const ip = getClientIp(req.headers);
  if (!checkRateLimit(`home-stats:${ip}`, 30, 60_000).allowed) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }
  const db = getSteamFamDb();
  if (!db) return NextResponse.json({ error: "Unavailable." }, { status: 503 });

  const [families, members, lfg] = await Promise.all([
    db.from("families").select("id", { count: "exact", head: true }),
    db.from("family_members").select("steam_id64").eq("is_waitlist", false),
    db
      .from("lfg_profiles")
      .select("kind, country, seeking, open_seats, owned_appids")
      .eq("status", "active")
      .order("created_at", { ascending: false }),
  ]);
  if (families.error || members.error || lfg.error) {
    console.error("Home stats failed:", families.error ?? members.error ?? lfg.error);
    return NextResponse.json({ error: "Unavailable." }, { status: 502 });
  }

  const lfgRows = (lfg.data ?? []) as LfgRow[];
  const { looking, openSpots } = countLfg(lfgRows);
  const country = normalizeCountry(
    req.headers.get("x-vercel-ip-country") ?? req.headers.get("cf-ipcountry"),
  );
  const body: HomeStats = {
    families: families.count ?? 0,
    players: countPlayers(members.data ?? []),
    lookingForFamily: looking,
    openSpots,
    country,
    openSpotsLocal: country ? openSpotsIn(lfgRows, country) : null,
    lfgTeasers: pickLfgTeasers(lfgRows),
  };
  return NextResponse.json(body, { headers: CACHE });
}
