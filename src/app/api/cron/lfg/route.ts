import { NextRequest, NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/cron-auth";
import { closeMatchItems } from "@/lib/inbox-store";
import { expireOldMatches } from "@/lib/lfg-match-store";
import { refreshProfiles, runMatching } from "@/lib/lfg-matcher";
import { getSteamFamDb } from "@/lib/supabase";

const MAX_REFRESH_CALLS_PER_RUN = 25;
const MATCH_EXPIRY_DAYS = 7;

export async function POST(req: NextRequest) {
  if (!isCronAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const db = getSteamFamDb();
  if (!db) {
    return NextResponse.json(
      { error: "Database is not configured on this server." },
      { status: 503 }
    );
  }

  try {
    const apiKey = process.env.STEAM_API_KEY?.trim() || "";
    const refresh = apiKey
      ? await refreshProfiles(db, apiKey, { maxCalls: MAX_REFRESH_CALLS_PER_RUN })
      : { refreshed: 0, pausedPrivate: 0 };

    const cutoffIso = new Date(
      Date.now() - MATCH_EXPIRY_DAYS * 24 * 60 * 60 * 1000
    ).toISOString();
    const expiredIds = await expireOldMatches(db, cutoffIso);
    for (const matchId of expiredIds) {
      await closeMatchItems(db, matchId);
    }

    const today = new Date().toISOString().slice(0, 10);
    const matched = await runMatching(db, today);

    return NextResponse.json({
      ok: true,
      refreshed: refresh.refreshed,
      pausedPrivate: refresh.pausedPrivate,
      expired: expiredIds.length,
      created: matched.created,
    });
  } catch (err) {
    console.error("[cron/lfg] run failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "LFG cron run failed." }, { status: 500 });
  }
}
