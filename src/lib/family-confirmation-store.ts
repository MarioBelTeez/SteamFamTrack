import type { SteamFamDb } from "./family-access";
import { generateInviteToken } from "./family-confirmation";

// Database access for member confirmations and the per-family invite token.
// Invite tokens are secret: never log them, only return them to the owner.

function fail(action: string, message: string): never {
  throw new Error(`Failed to ${action}: ${message}`);
}

export async function getConfirmedSteamIds(
  db: SteamFamDb,
  familyId: string
): Promise<string[]> {
  const { data, error } = await db
    .from("family_member_confirmations")
    .select("steam_id64")
    .eq("family_id", familyId);
  if (error) fail("load member confirmations", error.message);
  return (data ?? [])
    .map((r: { steam_id64: unknown }) => r.steam_id64)
    .filter((v): v is string => typeof v === "string");
}

export async function addConfirmation(
  db: SteamFamDb,
  familyId: string,
  steamId64: string
): Promise<void> {
  const { error } = await db
    .from("family_member_confirmations")
    .upsert(
      { family_id: familyId, steam_id64: steamId64 },
      { onConflict: "family_id,steam_id64", ignoreDuplicates: true }
    );
  if (error) fail("save member confirmation", error.message);
}

export async function removeConfirmations(
  db: SteamFamDb,
  familyId: string,
  steamIds: string[]
): Promise<void> {
  if (steamIds.length === 0) return;
  const { error } = await db
    .from("family_member_confirmations")
    .delete()
    .eq("family_id", familyId)
    .in("steam_id64", steamIds);
  if (error) fail("remove member confirmations", error.message);
}

export async function getOrCreateInviteToken(
  db: SteamFamDb,
  familyId: string
): Promise<string> {
  const { data, error } = await db
    .from("families")
    .select("invite_token")
    .eq("id", familyId)
    .maybeSingle();
  if (error) fail("load invite link", error.message);
  if (!data) fail("load invite link", "family not found");
  if (typeof data.invite_token === "string" && data.invite_token) {
    return data.invite_token;
  }

  // Only fill an empty token, so two first calls racing cannot overwrite each other.
  const token = generateInviteToken();
  const { data: updated, error: updErr } = await db
    .from("families")
    .update({ invite_token: token })
    .eq("id", familyId)
    .is("invite_token", null)
    .select("invite_token");
  if (updErr) fail("create invite link", updErr.message);
  if (updated && updated.length > 0) return token;

  const { data: again, error: againErr } = await db
    .from("families")
    .select("invite_token")
    .eq("id", familyId)
    .maybeSingle();
  if (againErr) fail("load invite link", againErr.message);
  if (!again || typeof again.invite_token !== "string" || !again.invite_token) {
    fail("create invite link", "token was not saved");
  }
  return again.invite_token;
}

export async function rotateInviteToken(
  db: SteamFamDb,
  familyId: string
): Promise<string> {
  const token = generateInviteToken();
  const { error } = await db
    .from("families")
    .update({ invite_token: token })
    .eq("id", familyId);
  if (error) fail("rotate invite link", error.message);
  return token;
}

export async function findFamilyByInviteToken(
  db: SteamFamDb,
  token: string
): Promise<{ id: string; name: string; ownerSteamId64: string | null } | null> {
  const { data, error } = await db
    .from("families")
    .select("id, name, owner_steam_id64")
    .eq("invite_token", token)
    .maybeSingle();
  if (error) fail("look up invite link", error.message);
  if (!data) return null;
  return {
    id: String(data.id),
    name: String(data.name ?? ""),
    ownerSteamId64:
      typeof data.owner_steam_id64 === "string" ? data.owner_steam_id64 : null,
  };
}
