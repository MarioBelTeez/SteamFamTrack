import type { SteamFamDb } from "./family-access";

/**
 * Only someone signed in as that Steam account can end up in these. Not `discord_links`: until
 * November 2026 the bot stored any Steam link people typed.
 */
const PROOF: Array<{ table: string; column: string }> = [
  { table: "steam_sign_ins", column: "steam_id64" },
  { table: "families", column: "owner_steam_id64" },
  { table: "family_member_confirmations", column: "steam_id64" },
  { table: "steam_preferences", column: "steam_id64" },
];
const PAGE = 1000;

/** Everyone known to have signed in with Steam. A table that doesn't answer is skipped. */
export async function readSignedIn(db: SteamFamDb): Promise<Set<string>> {
  const ids = new Set<string>();
  await Promise.all(
    PROOF.map(async ({ table, column }) => {
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await db
          .from(table)
          .select(column)
          .not(column, "is", null)
          .order(column)
          .range(from, from + PAGE - 1);
        if (error) return;
        const rows = (data ?? []) as unknown as Array<Record<string, string>>;
        for (const row of rows) ids.add(row[column]);
        if (rows.length < PAGE) return;
      }
    })
  );
  return ids;
}

/** Remembers a sign-in. It only feeds the tick on the boards, so a failure never stops anyone. */
export async function recordSignIn(db: SteamFamDb, steamId64: string): Promise<void> {
  try {
    await db
      .from("steam_sign_ins")
      .upsert({ steam_id64: steamId64 }, { onConflict: "steam_id64", ignoreDuplicates: true });
  } catch (err) {
    console.error("Sign-in not remembered:", err);
  }
}
