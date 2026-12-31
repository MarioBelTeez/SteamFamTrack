import type { SupabaseClient } from "@supabase/supabase-js";
import type { DiscordAccountLinkInfo } from "@/lib/steam-auth";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, any, any>;

/**
 * The SteamID64 a `steamfam.discord_links` row points to, or null when the Discord account
 * is not linked, the row is malformed, or the link was never confirmed by signing in with Steam:
 * older ones could be made by typing anyone's profile. The Discord Activity signs its session for
 * this Steam account, so each participant's cart picks are charged to their own linked account.
 */
export function steamIdFromDiscordLinkRow(row: unknown): string | null {
  if (!row || typeof row !== "object") return null;
  const { steam_id64: value, verified_at } = row as { steam_id64?: unknown; verified_at?: unknown };
  if (typeof value !== "string" || !verified_at) return null;
  const trimmed = value.trim();
  return /^\d{17}$/.test(trimmed) ? trimmed : null;
}

/** The confirmed link of a Steam account, with every column of its row. */
export async function readDiscordLinkOf(
  db: Db,
  steamId64: string
): Promise<Record<string, unknown> | null> {
  const { data, error } = await db
    .from("discord_links")
    // Everything, so this still works before migration 025: no link counts as confirmed then.
    .select("*")
    .eq("steam_id64", steamId64)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data?.discord_user_id && steamIdFromDiscordLinkRow(data) ? data : null;
}

export async function getDiscordLinkBySteamId(
  db: Db,
  steamId64: string
): Promise<DiscordAccountLinkInfo | null> {
  const row = await readDiscordLinkOf(db, steamId64).catch(() => null);
  if (!row) return null;
  return {
    discordUserId: String(row.discord_user_id),
    discordUsername:
      typeof row.discord_username === "string" && row.discord_username.trim()
        ? row.discord_username.trim()
        : null,
    updatedAt: typeof row.updated_at === "string" ? row.updated_at : null,
  };
}

/**
 * Saves a confirmed link. Only call this for someone who proved both accounts: a Steam sign-in
 * (or session) and a Discord one.
 */
export async function upsertDiscordSteamLink(
  db: Db,
  params: {
    discordUserId: string;
    discordUsername?: string | null;
    steamId64: string;
    steamInput: string;
  }
): Promise<{ error: string | null }> {
  const now = new Date().toISOString();
  const username = params.discordUsername?.trim().slice(0, 64);

  // Enforce 1:1 pairing: detach any older Discord account pointing to this SteamID64
  // (it has to go first: a Steam account can only be in the table once).
  const { error: detachError } = await db
    .from("discord_links")
    .delete()
    .eq("steam_id64", params.steamId64)
    .neq("discord_user_id", params.discordUserId);
  if (detachError) return { error: detachError.message };

  const { error } = await db.from("discord_links").upsert(
    {
      discord_user_id: params.discordUserId,
      steam_input: params.steamInput,
      steam_id64: params.steamId64,
      updated_at: now,
      verified_at: now,
      ...(username ? { discord_username: username } : {}),
    },
    { onConflict: "discord_user_id" }
  );
  return { error: error ? error.message : null };
}

export async function unlinkDiscordBySteamId(
  db: Db,
  steamId64: string
): Promise<{ error: string | null }> {
  const { error } = await db
    .from("discord_links")
    .delete()
    .eq("steam_id64", steamId64);
  return { error: error ? error.message : null };
}
