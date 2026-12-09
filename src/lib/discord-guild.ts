const DISCORD_API_TIMEOUT_MS = 10_000;

/**
 * Checks guild membership with the user's own OAuth token (needs the
 * `guilds.members.read` scope). Returns null when Discord can't answer.
 */
export async function checkGuildMembership(
  accessToken: string,
  guildId: string
): Promise<boolean | null> {
  try {
    const res = await fetch(
      `https://discord.com/api/users/@me/guilds/${encodeURIComponent(guildId)}/member`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
        signal: AbortSignal.timeout(DISCORD_API_TIMEOUT_MS),
      }
    );
    if (res.status === 200) return true;
    if (res.status === 404) return false;
    return null;
  } catch {
    return null;
  }
}
