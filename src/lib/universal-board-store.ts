import { analyzeFamily } from "./analyzer";
import type { SteamFamDb } from "./family-access";
import type { BoardLoader } from "./board-libraries";
import { parseSteamIdentifier, resolveSteamId64 } from "./steam";
import type { FamilyMemberInput, MemberLibrary } from "./types";
import {
  buildBoard,
  copiedFamilies,
  type BoardKind,
  type BoardRow,
  type LeaderboardsPayload,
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
      updated_at,
    });
  }
  const { error } = await db
    .from("leaderboard_entries")
    .upsert(rows, { onConflict: "kind,subject_id,week" });
  if (error) throw new Error(error.message);
  return players.size;
}

/** Families already counted this week. Null when the boards' tables aren't there yet. */
export async function familiesOnBoards(db: SteamFamDb, week: string): Promise<Set<string> | null> {
  const { data, error } = await db
    .from("leaderboard_entries")
    .select("subject_id")
    .eq("kind", "family")
    .eq("week", week);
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
async function steamIdOf(member: { steam_id64: string | null; steam_input: string | null }) {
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
}

/** Both boards, ranked for this visitor. */
export async function readBoards(
  db: SteamFamDb,
  viewer: string | null
): Promise<LeaderboardsPayload> {
  const since = new Date(Date.now() - SHOW_DAYS * DAY_MS).toISOString();
  const [entries, hiddenRows, families, memberRows] = await Promise.all([
    allRows<EntryRow>((from, to) =>
      db
        .from("leaderboard_entries")
        .select("kind, subject_id, week, name, avatar_url, games, value, hours")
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
    allRows<{ id: string; name: string; owner_steam_id64: string | null }>((from, to) =>
      db.from("families").select("id, name, owner_steam_id64").order("id").range(from, to)
    ),
    allRows<{ family_id: string; steam_id64: string | null; steam_input: string | null }>((from, to) =>
      db
        .from("family_members")
        .select("family_id, steam_id64, steam_input")
        .eq("is_waitlist", false)
        .order("id")
        .range(from, to)
    ),
  ]);

  const members = await Promise.all(
    memberRows.map(async (m) => ({ familyId: m.family_id, steamId: await steamIdOf(m) }))
  );

  const hidden = { player: new Set<string>(), family: new Set<string>() };
  for (const h of hiddenRows) hidden[h.kind].add(h.subject_id);
  const owned = viewer ? families.filter((f) => f.owner_steam_id64 === viewer) : [];
  const names = new Map(families.map((f) => [f.id, f.name]));
  const copies = copiedFamilies(
    families.map((f) => ({ id: f.id, owned: Boolean(f.owner_steam_id64) })),
    members
  );

  const rowsOf = (kind: BoardKind): BoardRow[] =>
    entries
      .filter((e) => e.kind === kind)
      .map((e) => ({
        subjectId: e.subject_id,
        week: e.week,
        // A family that was renamed shows its new name at once.
        name: (kind === "family" && names.get(e.subject_id)) || e.name,
        avatarUrl: e.avatar_url,
        games: Number(e.games),
        value: Number(e.value),
        hours: Number(e.hours),
      }));

  return {
    ready: entries.length > 0,
    players: buildBoard(rowsOf("player"), {
      known: new Set(members.flatMap((m) => m.steamId ?? [])),
      hidden: hidden.player,
      mine: new Set(viewer ? [viewer] : []),
    }),
    families: buildBoard(rowsOf("family"), {
      known: new Set(families.map((f) => f.id).filter((id) => !copies.has(id))),
      hidden: hidden.family,
      mine: new Set([
        ...owned.map((f) => f.id),
        ...(viewer ? members.filter((m) => m.steamId === viewer).map((m) => m.familyId) : []),
      ]),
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
