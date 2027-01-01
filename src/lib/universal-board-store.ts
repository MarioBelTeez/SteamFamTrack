import { analyzeFamily } from "./analyzer";
import { parseEmblem } from "./emblem";
import type { SteamFamDb } from "./family-access";
import type { BoardLoader } from "./board-libraries";
import {
  familyPagePath,
  familyPageState,
  isFamilyPublic,
  shownFamilyName,
  type FamilyPageChoice,
} from "./family-page";
import { readSignedIn } from "./sign-ins";
import { titleName } from "./titles";
import { readWornTitles } from "./titles-store";
import { parseSteamIdentifier, resolveSteamId64 } from "./steam";
import type { FamilyMemberInput, MemberLibrary } from "./types";
import {
  buildBoard,
  copiedFamilies,
  mostPlayed,
  showableGames,
  type BoardFace,
  type BoardFamily,
  type BoardKind,
  type BoardRow,
  type LeaderboardsPayload,
  type StoreArtItem,
} from "./universal-board";

const DAY_MS = 86_400_000;
/** Someone Steam stopped answering for (a profile gone private) drops off after this. */
const SHOW_DAYS = 28;
const KEEP_DAYS = 90;
const PAGE = 1000;

type Page = PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>;

/** Every row of a query, past the database's limit per answer. */
async function allRows<T>(page: (from: number, to: number) => Page): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...((data ?? []) as T[]));
    if ((data?.length ?? 0) < PAGE) return rows;
  }
}

const allHours = (lib: MemberLibrary) =>
  [...lib.games, ...(lib.freeGamesPlayed ?? [])].reduce(
    (sum, g) => sum + (g.playtimeMinutes ?? 0),
    0
  ) / 60;

const round1 = (n: number) => Math.round(n * 10) / 10;

/** How far down someone's most played list to look for a game that may be shown. */
const TOP_TRIES = 8;

/** What Steam's store says about up to 100 games. Throws when it doesn't answer. */
export async function fetchStoreArt(appids: number[]): Promise<StoreArtItem[]> {
  const input = {
    ids: appids.map((appid) => ({ appid })),
    context: { language: "english", country_code: "US", steam_realm: 1 },
    data_request: { include_basic_info: true, include_assets: true },
  };
  const res = await fetch(
    `https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(input))}`,
    { signal: AbortSignal.timeout(10_000) }
  );
  if (!res.ok) throw new Error(`Steam answered ${res.status}`);
  const json = (await res.json()) as { response?: { store_items?: StoreArtItem[] } };
  if (!Array.isArray(json.response?.store_items)) throw new Error("Steam sent no games");
  return json.response.store_items;
}

/** Name and picture of these games. Empty when Steam's store doesn't answer: the next run asks again. */
export async function fetchShowable(appids: number[]): Promise<ReturnType<typeof showableGames>> {
  if (appids.length === 0) return new Map();
  try {
    return showableGames(await fetchStoreArt(appids));
  } catch (err) {
    console.error("Leaderboard game pictures failed:", err);
    return new Map();
  }
}

/**
 * Counts one family and its players for the week. `load` has to use US prices. Answers how many
 * players were saved, and throws without saving anything when Steam failed for one of them.
 */
export async function recordFamilyOnBoards(
  db: SteamFamDb,
  family: { id: string; name: string },
  members: FamilyMemberInput[],
  week: string,
  load: BoardLoader
): Promise<number> {
  const libraries = (await load(members)).filter((l) => l.games.length > 0);
  if (libraries.length === 0) return 0;

  const analysis = analyzeFamily(libraries, "us");
  const byId = new Map(libraries.map((l) => [l.member.id, l]));
  const updated_at = new Date().toISOString();

  const played = new Map(libraries.map((l) => [l.steamId64, mostPlayed([l], TOP_TRIES)]));
  const familyPlayed = mostPlayed(libraries, TOP_TRIES);
  const showable = await fetchShowable([
    ...new Set([...played.values(), familyPlayed].flat().map((g) => g.appid)),
  ]);
  const topOf = (list: Array<{ appid: number; hours: number }>) => {
    const top = list.find((g) => showable.has(g.appid));
    const shown = top && showable.get(top.appid);
    return {
      top_appid: top?.appid ?? null,
      top_name: shown?.name ?? null,
      top_image: shown?.image ?? null,
      top_hours: top?.hours ?? null,
    };
  };
  const players = new Map(
    analysis.members.flatMap((m) => {
      const lib = byId.get(m.memberId);
      if (!lib) return [];
      return [
        [
          lib.steamId64,
          {
            kind: "player" as BoardKind,
            subject_id: lib.steamId64,
            family_id: null as string | null,
            week,
            name: lib.personaName || m.name,
            avatar_url: lib.avatarUrl,
            games: m.totalGames,
            value: m.totalRawValue,
            hours: round1(allHours(lib)),
            ...topOf(played.get(lib.steamId64) ?? []),
            updated_at,
          },
        ] as const,
      ];
    })
  );
  const rows = [...players.values()];
  // One person alone is a player, not a family.
  if (players.size > 1) {
    rows.push({
      kind: "family",
      subject_id: family.id,
      family_id: family.id,
      week,
      name: family.name,
      avatar_url: "",
      games: analysis.uniqueGamesCount,
      value: analysis.uniqueCatalogValue,
      hours: round1(libraries.reduce((sum, l) => sum + allHours(l), 0)),
      ...topOf(familyPlayed),
      updated_at,
    });
  }
  const { error } = await db
    .from("leaderboard_entries")
    .upsert(rows, { onConflict: "kind,subject_id,week" });
  if (error) throw new Error(error.message);
  return players.size;
}

/** Families already counted this week, with their most played game. Null when the boards' tables aren't there yet. */
export async function familiesOnBoards(db: SteamFamDb, week: string): Promise<Set<string> | null> {
  const { data, error } = await db
    .from("leaderboard_entries")
    .select("subject_id")
    .eq("kind", "family")
    .eq("week", week)
    .not("top_appid", "is", null);
  if (error) return null;
  return new Set((data ?? []).map((r) => r.subject_id as string));
}

export async function forgetOldCounts(db: SteamFamDb): Promise<void> {
  await db
    .from("leaderboard_entries")
    .delete()
    .lt("updated_at", new Date(Date.now() - KEEP_DAYS * DAY_MS).toISOString());
}

/** Custom Steam links already looked up, so reading the boards doesn't ask Steam every time. */
const customLinks = new Map<string, string>();

/** Older families saved some members by link only, without the Steam ID next to it. */
export async function steamIdOf(member: { steam_id64: string | null; steam_input: string | null }) {
  if (member.steam_id64) return member.steam_id64;
  const input = member.steam_input?.trim();
  if (!input) return null;
  const parsed = parseSteamIdentifier(input);
  if (parsed.type === "steamid64") return parsed.value;
  const seen = customLinks.get(input);
  const apiKey = process.env.STEAM_API_KEY?.trim();
  if (seen || !apiKey) return seen ?? null;
  try {
    const id = await resolveSteamId64(input, apiKey);
    customLinks.set(input, id);
    return id;
  } catch {
    return null;
  }
}

interface EntryRow {
  kind: BoardKind;
  subject_id: string;
  week: string;
  name: string;
  avatar_url: string;
  games: number;
  value: number | string;
  hours: number | string;
  top_name?: string | null;
  top_image?: string | null;
  top_hours?: number | string | null;
}

/** Both boards, ranked for this visitor. */
export async function readBoards(
  db: SteamFamDb,
  viewer: string | null
): Promise<LeaderboardsPayload> {
  const since = new Date(Date.now() - SHOW_DAYS * DAY_MS).toISOString();
  const [entries, hiddenRows, families, memberRows, signedIn, worn] = await Promise.all([
    allRows<EntryRow>((from, to) =>
      db
        .from("leaderboard_entries")
        // Everything, so the boards still load before migration 021 is applied.
        .select("*")
        .gte("updated_at", since)
        .order("week", { ascending: false })
        .order("kind")
        .order("subject_id")
        .range(from, to)
    ),
    allRows<{ kind: BoardKind; subject_id: string }>((from, to) =>
      db
        .from("leaderboard_hidden")
        .select("kind, subject_id")
        .order("kind")
        .order("subject_id")
        .range(from, to)
    ),
    allRows<{
      id: string;
      slug: string;
      name: string;
      owner_steam_id64: string | null;
      page?: FamilyPageChoice;
      emblem?: unknown;
    }>((from, to) =>
      // Everything, so the boards still load before migrations 022 and 023 are applied.
      db.from("families").select("*").order("id").range(from, to)
    ),
    allRows<{ family_id: string; steam_id64: string | null; steam_input: string | null }>((from, to) =>
      db
        .from("family_members")
        .select("family_id, steam_id64, steam_input")
        .eq("is_waitlist", false)
        .order("id")
        .range(from, to)
    ),
    readSignedIn(db),
    readWornTitles(db),
  ]);
  if (viewer) signedIn.add(viewer);

  const members = await Promise.all(
    memberRows.map(async (m) => ({ familyId: m.family_id, steamId: await steamIdOf(m) }))
  );

  const hidden = { player: new Set<string>(), family: new Set<string>() };
  for (const h of hiddenRows) hidden[h.kind].add(h.subject_id);
  const owned = viewer ? families.filter((f) => f.owner_steam_id64 === viewer) : [];
  const familyById = new Map(families.map((f) => [f.id, f]));
  const myFamilies = new Set([
    ...owned.map((f) => f.id),
    ...(viewer ? members.filter((m) => m.steamId === viewer).map((m) => m.familyId) : []),
  ]);
  /** Strangers get no hint of who is in a family until its page is open to them. */
  const mayOpen = new Set(
    families
      .filter(
        (f) =>
          myFamilies.has(f.id) ||
          isFamilyPublic({
            owned: Boolean(f.owner_steam_id64),
            choice: f.page ?? null,
            hidden: hidden.family.has(f.id),
          })
      )
      .map((f) => f.id)
  );
  // Newest count first, so the first picture found is the latest.
  const faceOf = new Map<string, BoardFace>();
  for (const e of entries) {
    if (e.kind === "player" && !hidden.player.has(e.subject_id) && !faceOf.has(e.subject_id)) {
      faceOf.set(e.subject_id, { name: e.name, avatarUrl: e.avatar_url });
    }
  }
  const facesOf = (familyId: string) =>
    [...new Set(members.filter((m) => m.familyId === familyId).map((m) => m.steamId))].flatMap(
      (id) => (id && faceOf.get(id)) || []
    );
  const copies = copiedFamilies(
    families.map((f) => ({ id: f.id, owned: Boolean(f.owner_steam_id64) })),
    members
  );

  const familyName = (id: string) => {
    const family = familyById.get(id);
    if (!family) return "";
    const owner = mayOpen.has(id) ? faceOf.get(family.owner_steam_id64 ?? "") : undefined;
    return shownFamilyName(family.name, owner?.name);
  };

  const emblemOf = (id: string) => parseEmblem(familyById.get(id)?.emblem);

  // Only families this visitor may open, so a closed one never gives away who is in it. And only
  // for players who signed in: anyone can type a stranger into their family.
  const familyOf = new Map<string, BoardFamily>();
  for (const { familyId, steamId } of members) {
    const slug = familyById.get(familyId)?.slug;
    if (!steamId || !signedIn.has(steamId) || !slug || !mayOpen.has(familyId) || copies.has(familyId)) continue;
    if (!familyOf.has(steamId)) {
      familyOf.set(steamId, {
        name: familyName(familyId),
        url: familyPagePath(slug),
        emblem: emblemOf(familyId),
      });
    }
  }

  const rowsOf = (kind: BoardKind): BoardRow[] =>
    entries
      .filter((e) => e.kind === kind)
      .map((e) => ({
        subjectId: e.subject_id,
        week: e.week,
        // A family that was renamed shows its new name at once.
        name: (kind === "family" && familyName(e.subject_id)) || e.name,
        avatarUrl: e.avatar_url,
        games: Number(e.games),
        value: Number(e.value),
        hours: Number(e.hours),
        topGame:
          e.top_name && e.top_image
            ? { name: e.top_name, image: e.top_image, hours: Number(e.top_hours) }
            : null,
        profileUrl:
          kind === "player"
            ? `https://steamcommunity.com/profiles/${e.subject_id}`
            : mayOpen.has(e.subject_id)
              ? familyPagePath(familyById.get(e.subject_id)?.slug ?? "")
              : null,
        faces: kind === "family" && mayOpen.has(e.subject_id) ? facesOf(e.subject_id) : [],
        family: (kind === "player" && familyOf.get(e.subject_id)) || null,
        title: kind === "player" ? titleName(worn.get(e.subject_id), e.top_name) : null,
        emblem: kind === "family" ? emblemOf(e.subject_id) : null,
        signedIn: kind === "player" && signedIn.has(e.subject_id),
      }));

  return {
    ready: entries.length > 0,
    moreOpenSoon: families.some(
      (f) =>
        !mayOpen.has(f.id) &&
        familyPageState({
          owned: Boolean(f.owner_steam_id64),
          choice: f.page ?? null,
          hidden: hidden.family.has(f.id),
        }) === "soon"
    ),
    players: buildBoard(rowsOf("player"), {
      known: new Set(members.flatMap((m) => m.steamId ?? [])),
      hidden: hidden.player,
      mine: new Set(viewer ? [viewer] : []),
    }),
    families: buildBoard(rowsOf("family"), {
      known: new Set(families.map((f) => f.id).filter((id) => !copies.has(id))),
      hidden: hidden.family,
      mine: myFamilies,
    }),
    me: {
      signedIn: Boolean(viewer),
      hidden: Boolean(viewer && hidden.player.has(viewer)),
      families: owned.map((f) => ({ id: f.id, name: f.name, hidden: hidden.family.has(f.id) })),
    },
  };
}

export async function setHidden(
  db: SteamFamDb,
  kind: BoardKind,
  subjectId: string,
  hide: boolean
): Promise<void> {
  const { error } = hide
    ? await db
        .from("leaderboard_hidden")
        .upsert({ kind, subject_id: subjectId }, { onConflict: "kind,subject_id" })
    : await db
        .from("leaderboard_hidden")
        .delete()
        .eq("kind", kind)
        .eq("subject_id", subjectId);
  if (error) throw new Error(error.message);
}
