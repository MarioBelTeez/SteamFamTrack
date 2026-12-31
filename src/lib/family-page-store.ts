import { unstable_cache } from "next/cache";
import { analyzeFamily } from "./analyzer";
import { createBoardLoader } from "./board-libraries";
import { parseEmblem, type Emblem } from "./emblem";
import type { SteamFamDb } from "./family-access";
import {
  familyPageState,
  isFamilyPublic,
  listableCovers,
  shownFamilyName,
  type FamilyPageChoice,
  type FamilyPagePayload,
  type FamilyPageRules,
} from "./family-page";
import { currentSlug } from "./family-slug";
import { fetchMemberLibrariesLive } from "./steam";
import { fetchStoreArt, steamIdOf } from "./universal-board-store";

/** Visitors share one answer for this long, so a popular family doesn't cost Steam calls. */
const FRESH_SECONDS = 6 * 60 * 60;
/** Games per question to Steam's store, and questions at once. */
const CHUNK = 100;
const AT_ONCE = 5;

/** Box pictures of every game that may be listed. Asks twice, then throws. */
async function loadCovers(appids: number[]): Promise<Map<number, string>> {
  const chunks = Array.from({ length: Math.ceil(appids.length / CHUNK) }, (_, i) =>
    appids.slice(i * CHUNK, (i + 1) * CHUNK)
  );
  const covers = new Map<number, string>();
  for (let i = 0; i < chunks.length; i += AT_ONCE) {
    const parts = await Promise.all(
      chunks.slice(i, i + AT_ONCE).map((ids) => fetchStoreArt(ids).catch(() => fetchStoreArt(ids)))
    );
    for (const [appid, cover] of listableCovers(parts.flat())) covers.set(appid, cover);
  }
  return covers;
}

interface FamilyRow {
  id: string;
  slug: string;
  name: string;
  owner_steam_id64: string | null;
  page: FamilyPageChoice;
  emblem?: unknown;
}

/** Everything about a family's page except the libraries. Null when there is no such family. */
export async function loadFamilyPageAccess(db: SteamFamDb, slug: string, viewer: string | null) {
  const today = await currentSlug(db, slug);
  if (!today) return null;
  const { data, error } = await db
    .from("families")
    .select("id, slug, name, owner_steam_id64, page, emblem")
    .eq("slug", today)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const family = data as FamilyRow;

  const [members, hiddenFamily] = await Promise.all([
    db
      .from("family_members")
      .select("steam_id64, steam_input")
      .eq("family_id", family.id)
      .eq("is_waitlist", false)
      .order("position", { ascending: true }),
    db
      .from("leaderboard_hidden")
      .select("subject_id")
      .eq("kind", "family")
      .eq("subject_id", family.id),
  ]);
  if (members.error) throw new Error(members.error.message);
  if (hiddenFamily.error) throw new Error(hiddenFamily.error.message);

  const steamIds = [
    ...new Set((await Promise.all((members.data ?? []).map(steamIdOf))).filter((id) => id !== null)),
  ];
  const rules: FamilyPageRules = {
    owned: Boolean(family.owner_steam_id64),
    choice: family.page,
    hidden: (hiddenFamily.data ?? []).length > 0,
  };
  const isOwner = Boolean(viewer && family.owner_steam_id64 === viewer);
  return { family, steamIds, rules, isOwner, isMember: isOwner || Boolean(viewer && steamIds.includes(viewer)) };
}

/** The wall and the library, in US prices. Throws when Steam fails, so a half answer is never kept. */
const loadShown = unstable_cache(
  async (steamIds: string): Promise<Pick<FamilyPagePayload, "average" | "worth" | "gameCount" | "members" | "games">> => {
    const apiKey = process.env.STEAM_API_KEY?.trim();
    if (!apiKey) throw new Error("STEAM_API_KEY is not configured on this server.");
    const load = createBoardLoader(
      (members) => fetchMemberLibrariesLive(members, "us", apiKey),
      // Someone is waiting for the page: shorter pauses than the weekly count.
      (ms) => new Promise((resolve) => setTimeout(resolve, ms / 4))
    );
    const libraries = (await load(steamIds.split(",").map((id) => ({ id, name: id, steamUrlOrId: id }))))
      // Steam names, never the nickname the owner typed in: that can be a real name.
      .map((l) => ({ ...l, member: { ...l.member, name: l.personaName } }));
    const analysis = analyzeFamily(libraries, "us");
    const fairness = new Map(analysis.fairness.members.map((m) => [m.memberId, m]));
    const covers = await loadCovers(analysis.catalog.map((c) => c.game.appid));
    const position = new Map(analysis.members.map((m, i) => [m.memberId, i]));
    return {
      average: analysis.fairness.averageRawValue,
      worth: analysis.uniqueCatalogValue,
      gameCount: analysis.uniqueGamesCount,
      members: analysis.members.map((m, i) => ({
        id: String(i),
        name: m.name,
        avatarUrl: m.avatarUrl,
        profileUrl: `https://steamcommunity.com/profiles/${m.memberId}`,
        value: m.totalRawValue,
        sharePercent: m.sharePercent,
        delta: fairness.get(m.memberId)?.deltaFromAverageValue ?? 0,
        buysNext: fairness.get(m.memberId)?.isUpNext ?? false,
      })),
      games: analysis.catalog.flatMap((c) => {
        const cover = covers.get(c.game.appid);
        return cover === undefined
          ? []
          : {
              appid: c.game.appid,
              name: c.game.name,
              cover,
              owners: c.ownerIds.flatMap((id) => position.get(id) ?? []),
            };
      }),
    };
  },
  ["family-page-v1"],
  { revalidate: FRESH_SECONDS }
);

/** The family's page for this visitor. Null when it isn't theirs to see. */
export async function readFamilyPage(
  db: SteamFamDb,
  slug: string,
  viewer: string | null
): Promise<FamilyPagePayload | null> {
  const access = await loadFamilyPageAccess(db, slug, viewer);
  if (!access || !(isFamilyPublic(access.rules) || access.isMember)) return null;

  const { data, error } = await db
    .from("leaderboard_hidden")
    .select("subject_id")
    .eq("kind", "player")
    .in("subject_id", access.steamIds);
  if (error) throw new Error(error.message);
  // Whoever hid themselves is not on the page at all, and neither are games only they own.
  const hidden = new Set((data ?? []).map((r) => r.subject_id as string));
  const shown = access.steamIds.filter((id) => !hidden.has(id)).sort();

  const content =
    shown.length > 0
      ? await loadShown(shown.join(","))
      : { average: 0, worth: 0, gameCount: 0, members: [], games: [] };
  const owner = content.members.find((m) => m.profileUrl.endsWith(`/${access.family.owner_steam_id64}`));
  return {
    name: shownFamilyName(access.family.name, owner?.name),
    slug: access.family.slug,
    state: familyPageState(access.rules),
    mine: access.isMember,
    emblem: parseEmblem(access.family.emblem),
    ...content,
  };
}

export async function setFamilyEmblem(db: SteamFamDb, familyId: string, emblem: Emblem | null): Promise<void> {
  const { error } = await db.from("families").update({ emblem }).eq("id", familyId);
  if (error) throw new Error(error.message);
}

/** Steam gives a picture a new address when the game changes it. Keeps the emblems' pictures working. */
export async function refreshEmblemCovers(db: SteamFamDb): Promise<void> {
  const { data, error } = await db.from("families").select("id, emblem").not("emblem", "is", null);
  if (error) throw new Error(error.message);
  const saved = (data ?? []).flatMap((row) => {
    const emblem = parseEmblem(row.emblem);
    return emblem ? [{ id: row.id as string, emblem }] : [];
  });
  if (saved.length === 0) return;
  const covers = await loadCovers([...new Set(saved.map((s) => s.emblem.appid))]);
  for (const { id, emblem } of saved) {
    const cover = covers.get(emblem.appid);
    if (!cover || cover === emblem.cover) continue;
    // Only if the owner didn't change the emblem in the meantime.
    const { error: failed } = await db
      .from("families")
      .update({ emblem: { ...emblem, cover } })
      .eq("id", id)
      .eq("emblem->>cover", emblem.cover);
    if (failed) throw new Error(failed.message);
  }
}

export async function setFamilyPage(db: SteamFamDb, familyId: string, choice: FamilyPageChoice): Promise<void> {
  const { error } = await db.from("families").update({ page: choice }).eq("id", familyId);
  if (error) throw new Error(error.message);
}
