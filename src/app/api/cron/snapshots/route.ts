import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { analyzeFamily } from "@/lib/analyzer";
import { createBoardLoader } from "@/lib/board-libraries";
import { getIsoWeekKey, getMonthKey } from "@/lib/snapshot-periods";
import { refreshEmblemCovers } from "@/lib/family-page-store";
import { fetchMemberLibrariesLive } from "@/lib/steam";
import { getSteamFamDb, hasSupabaseConfig } from "@/lib/supabase";
import {
  familiesOnBoards,
  forgetOldCounts,
  recordFamilyOnBoards,
} from "@/lib/universal-board-store";
import type { SteamFamDb } from "@/lib/family-access";
import { FamilyMemberInput, STEAM_REGIONS, SteamRegion } from "@/lib/types";

const MAX_FAMILIES_PER_RUN = 15;
/** The boards only start on another family while this much time is not used up. */
const BOARDS_TIME_MS = 120_000;

export const maxDuration = 300;

interface MemberRow {
  id: string;
  display_name: string;
  steam_input: string | null;
  join_date?: string | null;
}

const toMembers = (rows: MemberRow[] | null): FamilyMemberInput[] =>
  (rows ?? []).flatMap((m) =>
    typeof m.steam_input === "string" && m.steam_input.trim().length > 0
      ? [
          {
            id: m.id,
            name: m.display_name,
            steamUrlOrId: m.steam_input,
            joinDate: m.join_date ?? undefined,
            isWaitlist: false,
          },
        ]
      : []
  );

/**
 * Counts every family once a week for the public leaderboards. Runs after the snapshots, so a
 * problem here never costs a family its history. Families not reached are done on the next run.
 */
async function countForBoards(
  db: SteamFamDb,
  families: Array<{ id: string; name: string }>,
  week: string,
  apiKey: string,
  startedAt: number
): Promise<{
  counted: number;
  players: number;
  failed: number;
  left: number;
  reasons: string[];
} | null> {
  const done = await familiesOnBoards(db, week);
  if (!done) return null;
  const todo = families.filter((f) => !done.has(f.id));
  const load = createBoardLoader((members) => fetchMemberLibrariesLive(members, "us", apiKey));
  let counted = 0;
  let players = 0;
  let reached = 0;
  let failed = 0;
  const reasons = new Set<string>();
  for (const family of todo) {
    if (Date.now() - startedAt > BOARDS_TIME_MS) break;
    try {
      const { data, error } = await db
        .from("family_members")
        .select("id, display_name, steam_input")
        .eq("family_id", family.id)
        .eq("is_waitlist", false)
        .order("position", { ascending: true });
      if (error) throw new Error(error.message);
      const saved = await recordFamilyOnBoards(db, family, toMembers(data), week, load);
      if (saved > 0) counted += 1;
      else reasons.add("Nobody in the family has a public library");
      players += saved;
      reached += 1;
    } catch (err) {
      failed += 1;
      reached += 1;
      reasons.add(err instanceof Error ? err.message : "Unknown error");
      console.error("Leaderboard count failed:", family.id, err);
    }
  }
  await forgetOldCounts(db);
  await refreshEmblemCovers(db).catch((err) => console.error("Emblem pictures failed:", err));
  return { counted, players, failed, left: todo.length - reached, reasons: [...reasons] };
}

function isAuthorized(req: NextRequest, expectedSecret: string): boolean {
  const authHeader = req.headers.get("authorization");
  if (!authHeader) return false;

  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim();
  if (!token) return false;

  const actualBuf = Buffer.from(token, "utf8");
  const expectedBuf = Buffer.from(expectedSecret, "utf8");
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export async function POST(req: NextRequest) {
  const expectedSecret =
    process.env.CRON_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    "";

  if (!expectedSecret) {
    if (!hasSupabaseConfig()) {
      return NextResponse.json(
        { error: "Database is not configured on this server." },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { error: "Unauthorized." },
      { status: 401 }
    );
  }

  if (!isAuthorized(req, expectedSecret)) {
    return NextResponse.json(
      { error: "Unauthorized." },
      { status: 401 }
    );
  }

  const db = getSteamFamDb();
  if (!db) {
    return NextResponse.json(
      { error: "Database is not configured on this server." },
      { status: 503 }
    );
  }

  const apiKey = process.env.STEAM_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      { error: "STEAM_API_KEY is not configured on this server." },
      { status: 503 }
    );
  }

  const startedAt = Date.now();
  const now = new Date();
  const currentMonth = getMonthKey(now);
  const currentWeek = getIsoWeekKey(now);
  const targetPeriods = [currentMonth, currentWeek];

  try {
    const [
      { data: families, error: famErr },
      { data: existingSnapshots, error: snapErr },
    ] = await Promise.all([
      db
        .from("families")
        .select("id, slug, name, region")
        .order("created_at", { ascending: true }),
      db
        .from("monthly_snapshots")
        .select("family_id, snapshot_month")
        .in("snapshot_month", targetPeriods),
    ]);

    if (famErr) {
      throw new Error(`Failed to query families: ${famErr.message}`);
    }
    if (snapErr) {
      throw new Error(`Failed to query monthly snapshots: ${snapErr.message}`);
    }

    const allFamilies = families ?? [];
    const existingByFamily = new Map<string, Set<string>>();
    for (const row of existingSnapshots ?? []) {
      const fid = row.family_id as string;
      const period = row.snapshot_month as string;
      const set = existingByFamily.get(fid) ?? new Set<string>();
      set.add(period);
      existingByFamily.set(fid, set);
    }

    const missingFamilies = allFamilies.filter((f) => {
      const have = existingByFamily.get(f.id);
      return !have || targetPeriods.some((p) => !have.has(p));
    });
    const batch = missingFamilies.slice(0, MAX_FAMILIES_PER_RUN);

    let created = 0;
    let skipped = allFamilies.length - missingFamilies.length;
    const errors: Array<{ familyId: string; error: string }> = [];

    for (const family of batch) {
      try {
        const { data: memberRows, error: memberErr } = await db
          .from("family_members")
          .select("id, display_name, steam_input, join_date, is_waitlist")
          .eq("family_id", family.id)
          .eq("is_waitlist", false)
          .order("position", { ascending: true });

        if (memberErr) {
          errors.push({
            familyId: family.id,
            error: `Failed to load family members: ${memberErr.message}`,
          });
          continue;
        }

        const activeMembers = toMembers(memberRows);

        if (activeMembers.length === 0) {
          skipped += 1;
          continue;
        }

        const region: SteamRegion =
          family.region && family.region in STEAM_REGIONS
            ? (family.region as SteamRegion)
            : "ma";

        const { libraries, warnings } = await fetchMemberLibrariesLive(
          activeMembers,
          region,
          apiKey
        );

        if (libraries.length === 0) {
          const failureSummary = warnings
            .map((w) => `${w.memberName}: ${w.reason}`)
            .join("; ");
          errors.push({
            familyId: family.id,
            error:
              failureSummary || "Could not load any active Steam profiles.",
          });
          continue;
        }

        const analysis = analyzeFamily(libraries, region);
        const havePeriods = existingByFamily.get(family.id) ?? new Set<string>();
        const periodsToWrite = targetPeriods.filter((p) => !havePeriods.has(p));

        const rows = periodsToWrite.map((period) => ({
          family_id: family.id,
          snapshot_month: period,
          region,
          unique_games_count: analysis.uniqueGamesCount,
          unique_catalog_value: analysis.uniqueCatalogValue,
          sum_copies_count: analysis.sumCopiesCount,
          sum_copies_value: analysis.sumCopiesValue,
          member_breakdown: analysis.members.map((m) => ({
            name: m.name,
            steamId64: m.steamId64,
            totalGames: m.totalGames,
            exclusiveGames: m.exclusiveGames,
            totalRawValue: m.totalRawValue,
            sharePercent: m.sharePercent,
          })),
        }));

        const { error: upsertErr } = await db
          .from("monthly_snapshots")
          .upsert(rows, {
            onConflict: "family_id,snapshot_month",
            ignoreDuplicates: true,
          });

        if (upsertErr) {
          errors.push({
            familyId: family.id,
            error: `Failed to save snapshot: ${upsertErr.message}`,
          });
          continue;
        }

        created += rows.length;
      } catch (err) {
        errors.push({
          familyId: family.id,
          error:
            err instanceof Error ? err.message : "Failed to snapshot family.",
        });
      }
    }

    const boards = await countForBoards(db, allFamilies, currentWeek, apiKey, startedAt);

    return NextResponse.json({
      ok: true,
      boards,
      month: currentMonth,
      week: currentWeek,
      created,
      skipped,
      errors,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to run snapshot cron.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
