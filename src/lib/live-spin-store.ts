import { randomUUID } from "node:crypto";
import type { SteamFamDb } from "./family-access";
import {
  parseLiveSpinState,
  type LiveSpinStartPayload,
  type LiveSpinState,
  type LiveSpinStatus,
} from "./live-spin";

function fail(action: string, message: string): never {
  throw new Error(`Failed to ${action}: ${message}`);
}

function isMissingSpinTable(
  error: { code?: string; message?: string } | null
): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    Boolean(error.message?.includes("family_cart_spins"))
  );
}

function rowToState(row: Record<string, unknown> | null): LiveSpinState | null {
  if (!row) return null;
  return parseLiveSpinState({
    spinId: row.spin_id,
    startedBySteamId64: row.started_by_steam_id64,
    startedByName: row.started_by_name,
    startedAt: row.started_at,
    modeLabel: row.mode_label,
    members: row.members,
    assignments: row.assignments,
    headerImages: row.header_images,
    status: row.status,
  });
}

export async function getLiveSpin(
  db: SteamFamDb,
  familyId: string
): Promise<LiveSpinState | null> {
  const { data, error } = await db
    .from("family_cart_spins")
    .select(
      "spin_id, started_by_steam_id64, started_by_name, started_at, mode_label, members, assignments, header_images, status"
    )
    .eq("family_id", familyId)
    .maybeSingle();
  if (error) {
    if (isMissingSpinTable(error)) return null;
    fail("load live spin", error.message);
  }
  return rowToState(data as Record<string, unknown> | null);
}

export async function startLiveSpin(
  db: SteamFamDb,
  familyId: string,
  steamId64: string,
  personaName: string,
  payload: LiveSpinStartPayload
): Promise<LiveSpinState> {
  const spinId = randomUUID();
  const startedAt = new Date().toISOString();

  const { data, error } = await db
    .from("family_cart_spins")
    .upsert(
      {
        family_id: familyId,
        spin_id: spinId,
        started_by_steam_id64: steamId64,
        started_by_name: personaName,
        started_at: startedAt,
        mode_label: payload.modeLabel,
        members: payload.members,
        assignments: payload.assignments,
        header_images: payload.headerImages,
        status: "active",
      },
      { onConflict: "family_id" }
    )
    .select(
      "spin_id, started_by_steam_id64, started_by_name, started_at, mode_label, members, assignments, header_images, status"
    )
    .single();
  if (error) fail("start live spin", error.message);

  const parsed = rowToState(data as Record<string, unknown> | null);
  if (!parsed) fail("parse live spin", "stored row was invalid");
  return parsed;
}

export async function updateLiveSpinStatus(
  db: SteamFamDb,
  familyId: string,
  spinId: string,
  status: LiveSpinStatus
): Promise<LiveSpinState | null> {
  const { data, error } = await db
    .from("family_cart_spins")
    .update({ status })
    .eq("family_id", familyId)
    .eq("spin_id", spinId)
    .select(
      "spin_id, started_by_steam_id64, started_by_name, started_at, mode_label, members, assignments, header_images, status"
    )
    .maybeSingle();
  if (error) {
    if (isMissingSpinTable(error)) return null;
    fail("update live spin", error.message);
  }
  return rowToState(data as Record<string, unknown> | null);
}
