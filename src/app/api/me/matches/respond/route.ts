import type { NextRequest } from "next/server";
import { getSteamUserFromRequest } from "@/lib/family-access";
import { closeMatchItems, createRevealItems } from "@/lib/inbox-store";
import { lfgError, lfgJson, readJsonBody } from "@/lib/lfg-api";
import { decideResponse, type Response, type Side } from "@/lib/lfg-match";
import {
  finalizeMatch,
  loadMatchForResponse,
  recordResponse,
} from "@/lib/lfg-match-store";
import { setProfileStatus } from "@/lib/lfg-store";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { getSteamFamDb } from "@/lib/supabase";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function closeStaleCallerMatchItems(
  db: NonNullable<ReturnType<typeof getSteamFamDb>>,
  steamId64: string,
  matchId: string
): Promise<void> {
  await db
    .from("inbox_items")
    .update({ state: "done", done_at: new Date().toISOString() })
    .eq("recipient_steam_id64", steamId64)
    .eq("ref_type", "match")
    .eq("ref_id", matchId)
    .neq("state", "done");
}

export async function POST(req: NextRequest) {
  if (!checkRateLimit(`me-matches-respond:${getClientIp(req.headers)}`, 10, 60_000).allowed) {
    return lfgError(429, "rate_limited", "Too many requests. Please wait a moment.");
  }

  const user = getSteamUserFromRequest(req);
  if (!user) return lfgError(401, "not_signed_in", "Sign in with Steam first.");

  const db = getSteamFamDb();
  if (!db) return lfgError(503, "unavailable", "Database is not configured on this server.");

  const body = (await readJsonBody(req)) as { matchId?: unknown; response?: unknown } | null;
  const matchId = body && typeof body.matchId === "string" ? body.matchId.trim() : "";
  const response = body?.response;
  if (!UUID_RE.test(matchId) || (response !== "accept" && response !== "pass")) {
    return lfgError(400, "invalid_input", "Invalid request payload.");
  }

  try {
    const match = await loadMatchForResponse(db, matchId);
    if (!match) {
      await closeStaleCallerMatchItems(db, user.steamId64, matchId);
      return lfgError(404, "match_not_found", "This match closed.");
    }

    const side: Side | null =
      match.a.contactSteamId64 === user.steamId64
        ? "a"
        : match.b.contactSteamId64 === user.steamId64
          ? "b"
          : null;
    if (!side) {
      await closeStaleCallerMatchItems(db, user.steamId64, matchId);
      return lfgError(404, "match_not_found", "This match closed.");
    }

    const decision = decideResponse({
      status: match.status,
      side,
      response: response as Response,
      aResponse: match.aResponse,
      bResponse: match.bResponse,
    });
    if (!decision.ok) {
      return lfgError(409, "closed", "This match closed.");
    }

    const recorded = await recordResponse(db, matchId, side, response as Response);
    if (!recorded) {
      return lfgError(409, "closed", "This match closed.");
    }

    const latest = await loadMatchForResponse(db, matchId);
    if (!latest) {
      await closeMatchItems(db, matchId);
      return lfgError(404, "match_not_found", "This match closed.");
    }

    if (
      response === "pass" ||
      latest.aResponse === "pass" ||
      latest.bResponse === "pass"
    ) {
      await finalizeMatch(db, matchId, "passed");
      await closeMatchItems(db, matchId);
      return lfgJson({ ok: true, status: "passed" });
    }

    if (latest.aResponse === "accept" && latest.bResponse === "accept") {
      const won = await finalizeMatch(db, matchId, "matched");
      if (won) {
        // Close offer items first so the newly created reveal items stay open.
        await closeMatchItems(db, matchId);
        await createRevealItems(db, matchId, [
          latest.a.contactSteamId64,
          latest.b.contactSteamId64,
        ]);
        if (latest.a.kind === "solo") {
          await setProfileStatus(db, latest.a.profileId, "paused", "matched");
        }
        if (latest.b.kind === "solo") {
          await setProfileStatus(db, latest.b.profileId, "paused", "matched");
        }
      }
      return lfgJson({ ok: true, status: "matched" });
    }

    return lfgJson({ ok: true, status: "notified" });
  } catch (err) {
    console.error("Match respond failed:", err instanceof Error ? err.message : err);
    return lfgError(500, "server_error", "Couldn't save your response.");
  }
}
