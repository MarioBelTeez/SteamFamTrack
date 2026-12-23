import type { SupabaseClient } from "@supabase/supabase-js";
import type { DiscordAccountLinkInfo } from "@/lib/steam-auth";

function isMissingColumnError(err: { message?: string; code?: string } | null): boolean {
  if (!err) return false;
  const msg = (err.message ?? "").toLowerCase();
  return (
    err.code === "42703" ||
    err.code === "PGRST204" ||
    msg.includes("discord_username")
  );
}

/**
 * The SteamID64 a `steamfam.discord_links` row points to, or null when the Discord account
 * is not linked (or the row is malformed). The Discord Activity signs its session for this
 * Steam account, so each participant's cart picks are charged to their own linked account.
 */
export function steamIdFromDiscordLinkRow(row: unknown): string | null {
  if (!row || typeof row !== "object") return null;
  const value = (row as { steam_id64?: unknown }).steam_id64;
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return /^\d{17}$/.test(trimmed) ? trimmed : null;
}

export async function getDiscordLinkBySteamId(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: SupabaseClient<any, any, any>,
  steamId64: string
): Promise<DiscordAccountLinkInfo | null> {
  const { data, error } = await db
    .from("discord_links")
    .select("discord_user_id, discord_username, updated_at")
    .eq("steam_id64", steamId64)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error && isMissingColumnError(error)) {
    const fallback = await db
      .from("discord_links")
      .select("discord_user_id, updated_at")
      .eq("steam_id64", steamId64)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (fallback.error || !fallback.data?.discord_user_id) return null;
    return {
      discordUserId: String(fallback.data.discord_user_id),
      discordUsername: null,
      updatedAt:
        typeof fallback.data.updated_at === "string"
          ? fallback.data.updated_at
          : null,
    };
  }

  if (error || !data?.discord_user_id) return null;
  return {
    discordUserId: String(data.discord_user_id),
    discordUsername:
      typeof data.discord_username === "string" && data.discord_username.trim()
        ? data.discord_username.trim()
        : null,
    updatedAt: typeof data.updated_at === "string" ? data.updated_at : null,
  };
}

export async function upsertDiscordSteamLink(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: SupabaseClient<any, any, any>,
  params: {
    discordUserId: string;
    discordUsername?: string | null;
    steamId64: string;
    steamInput: string;
  }
): Promise<{ error: string | null }> {
  const nowIso = new Date().toISOString();
  const cleanUsername =
    typeof params.discordUsername === "string" && params.discordUsername.trim()
      ? params.discordUsername.trim().slice(0, 64)
      : null;

  // Enforce 1:1 pairing: detach any older Discord account pointing to this SteamID64
  await db
    .from("discord_links")
    .delete()
    .eq("steam_id64", params.steamId64)
    .neq("discord_user_id", params.discordUserId);

  const rowWithUsername: Record<string, unknown> = {
    discord_user_id: params.discordUserId,
    steam_input: params.steamInput,
    steam_id64: params.steamId64,
    updated_at: nowIso,
  };
  if (cleanUsername) {
    rowWithUsername.discord_username = cleanUsername;
  }

  const { error } = await db
    .from("discord_links")
    .upsert(rowWithUsername, { onConflict: "discord_user_id" });

  if (error && cleanUsername && isMissingColumnError(error)) {
    const fallback = await db.from("discord_links").upsert(
      {
        discord_user_id: params.discordUserId,
        steam_input: params.steamInput,
        steam_id64: params.steamId64,
        updated_at: nowIso,
      },
      { onConflict: "discord_user_id" }
    );
    return { error: fallback.error ? fallback.error.message : null };
  }

  return { error: error ? error.message : null };
}

export async function unlinkDiscordBySteamId(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: SupabaseClient<any, any, any>,
  steamId64: string
): Promise<{ error: string | null }> {
  const { error } = await db
    .from("discord_links")
    .delete()
    .eq("steam_id64", steamId64);
  return { error: error ? error.message : null };
}
