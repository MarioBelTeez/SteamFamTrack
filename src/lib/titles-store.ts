import type { SteamFamDb } from "./family-access";
import { isTitleId, type SiteStats } from "./titles";

const TABLE = "player_titles";
const PAGE = 1000;

/** The title each player chose to wear. Empty when the table doesn't answer: nobody shows one then. */
export async function readWornTitles(db: SteamFamDb): Promise<Map<string, string>> {
  const worn = new Map<string, string>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db
      .from(TABLE)
      .select("steam_id64, title_id")
      .eq("worn", true)
      .order("steam_id64")
      .range(from, from + PAGE - 1);
    if (error) return worn;
    for (const row of data ?? []) worn.set(row.steam_id64 as string, row.title_id as string);
    if ((data?.length ?? 0) < PAGE) return worn;
  }
}

/** The title one player chose to wear. */
export async function readWornTitle(db: SteamFamDb, steamId64: string): Promise<string | null> {
  const { data } = await db
    .from(TABLE)
    .select("title_id")
    .eq("steam_id64", steamId64)
    .eq("worn", true)
    .maybeSingle();
  return isTitleId(data?.title_id) ? data.title_id : null;
}

/** The titles someone unlocked before, and the one they wear. Throws when they can't be read. */
export async function readKeptTitles(
  db: SteamFamDb,
  steamId64: string
): Promise<{ kept: Set<string>; worn: string | null }> {
  const { data, error } = await db.from(TABLE).select("title_id, worn").eq("steam_id64", steamId64);
  if (error) throw new Error(error.message);
  const rows = (data ?? []).filter((r) => isTitleId(r.title_id));
  return {
    kept: new Set(rows.map((r) => r.title_id as string)),
    worn: (rows.find((r) => r.worn)?.title_id as string | undefined) ?? null,
  };
}

export async function keepTitles(db: SteamFamDb, steamId64: string, ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  const { error } = await db
    .from(TABLE)
    .upsert(
      ids.map((title_id) => ({ steam_id64: steamId64, title_id })),
      { onConflict: "steam_id64,title_id", ignoreDuplicates: true }
    );
  if (error) throw new Error(error.message);
}

/** Puts a title on, or takes it off with null. False when they haven't unlocked it. */
export async function wearTitle(db: SteamFamDb, steamId64: string, id: string | null): Promise<boolean> {
  const { data, error } = await db.rpc("wear_title", { p_steam_id64: steamId64, p_title_id: id });
  if (error) throw new Error(error.message);
  return data === true;
}

/** Everything a title can be earned with on SteamFT itself, but for the place on the boards. */
export async function readSiteStats(
  db: SteamFamDb,
  steamId64: string
): Promise<Omit<SiteStats, "bestPlace">> {
  const [signIn, purchases, memberships] = await Promise.all([
    db.from("steam_sign_ins").select("first_at").eq("steam_id64", steamId64).maybeSingle(),
    db.from("family_purchases").select("status").eq("buyer_steam_id64", steamId64),
    db.from("family_members").select("family_id").eq("steam_id64", steamId64).eq("is_waitlist", false),
  ]);
  const familyIds = [...new Set((memberships.data ?? []).map((m) => m.family_id as string))];
  const [families, members] =
    familyIds.length > 0
      ? await Promise.all([
          db.from("families").select("id, owner_steam_id64, emblem").in("id", familyIds),
          db
            .from("family_members")
            .select("family_id, steam_id64")
            .in("family_id", familyIds)
            .eq("is_waitlist", false)
            .not("steam_id64", "is", null),
        ])
      : [null, null];
  // A family nobody owns could have been typed in by anyone.
  const owned = new Map((families?.data ?? []).filter((f) => f.owner_steam_id64).map((f) => [f.id as string, f]));
  const people = new Map<string, Set<string>>();
  for (const m of members?.data ?? []) {
    const id = m.family_id as string;
    if (owned.has(id)) people.set(id, (people.get(id) ?? new Set()).add(m.steam_id64 as string));
  }
  const biggest = [...people.values()].sort((a, b) => b.size - a.size)[0];
  const rows = (purchases.data ?? []) as Array<{ status: string }>;
  return {
    signedInAt: (signIn.data?.first_at as string | undefined) ?? null,
    bought: rows.filter((r) => r.status === "bought").length,
    picked: rows.length,
    inFamily: biggest ? await placeInFamily(db, steamId64, [...biggest]) : null,
    emblem: [...owned.values()].some((f) => f.emblem),
  };
}

/** From the newest weekly count of each of them. */
async function placeInFamily(db: SteamFamDb, steamId64: string, ids: string[]): Promise<SiteStats["inFamily"]> {
  const { data } = await db
    .from("leaderboard_entries")
    .select("subject_id, value, week")
    .eq("kind", "player")
    .in("subject_id", ids)
    .order("week", { ascending: false })
    .limit(200);
  const worth = new Map<string, number>();
  for (const row of data ?? []) {
    if (!worth.has(row.subject_id as string)) worth.set(row.subject_id as string, Number(row.value));
  }
  const mine = worth.get(steamId64);
  if (mine === undefined) return null;
  const sorted = [...worth.values()].sort((a, b) => b - a);
  return { place: sorted.indexOf(mine) + 1, of: sorted.length };
}
