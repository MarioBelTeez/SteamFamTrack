import { getApiBaseUrl, getSupabaseClient, siteUrl } from "./config";
import { connectText, lookupLink } from "./links";
import {
  computeSlotCooldown,
  round2,
  type AnalyzeResponse,
  type MemberLibrary,
  type SavedFamilyData,
  type SwapShareDelta,
  type SwapSimulationResult,
} from "./types";

const ANALYZE_TIMEOUT_MS = 60_000;

/** The family of a Discord user, or what to tell them when there is none. */
export async function resolveFamilyForDiscordUser(
  discordUserId: string,
  familyFilter: string | null
): Promise<SavedFamilyData | string> {
  const link = await lookupLink(discordUserId);
  return link.steamId64 ? resolveFamilyOf(link.steamId64, familyFilter) : connectText(link);
}

export async function resolveFamilyOf(
  steamId64: string,
  familyFilter: string | null,
  /** From a button: exactly this family. */
  familyId?: string
): Promise<SavedFamilyData | string> {
  const db = getSupabaseClient();
  if (!db) throw new Error("The bot has no database settings.");

  const [owned, member] = await Promise.all([
    db.from("families").select("id").eq("owner_steam_id64", steamId64),
    db.from("family_members").select("family_id, is_waitlist").eq("steam_id64", steamId64),
  ]);
  const failed = owned.error ?? member.error;
  if (failed) throw new Error(failed.message);

  // Their own family first, then the ones they are in, then the ones they wait for.
  const memberRows = member.data ?? [];
  const ids = [
    ...new Set([
      ...(owned.data ?? []).map((r) => String(r.id)),
      ...memberRows.filter((m) => !m.is_waitlist).map((m) => String(m.family_id)),
      ...memberRows.filter((m) => m.is_waitlist).map((m) => String(m.family_id)),
    ]),
  ];
  if (ids.length === 0) {
    return `You aren't in a family on SteamFT yet. Set yours up here: ${siteUrl()}`;
  }

  // Everything, so a database without the emblem column still works.
  const { data: families, error } = await db.from("families").select("*").in("id", ids);
  if (error) throw new Error(error.message);
  if (!families || families.length === 0) {
    return `Your family could not be found. Look on ${siteUrl()}`;
  }

  let chosen = families.find((f) => f.id === (familyId ?? ids[0]));
  if (!chosen) return "This belongs to another family.";
  const wanted = familyFilter?.trim().toLowerCase();
  if (wanted) {
    const match =
      families.find((f) => f.slug.toLowerCase() === wanted || f.name.toLowerCase() === wanted) ??
      families.find((f) => f.name.toLowerCase().includes(wanted));
    if (!match) {
      return `You aren't in a family called "${familyFilter}". Yours: ${families.map((f) => f.name).join(", ")}`;
    }
    chosen = match;
  }

  const [members, snapshots] = await Promise.all([
    db
      .from("family_members")
      .select("id, display_name, steam_input, join_date, is_waitlist, position")
      .eq("family_id", chosen.id)
      .order("position", { ascending: true }),
    db
      .from("monthly_snapshots")
      .select(
        "id, snapshot_month, region, unique_games_count, unique_catalog_value, sum_copies_count, sum_copies_value, member_breakdown, created_at"
      )
      .eq("family_id", chosen.id)
      .order("snapshot_month", { ascending: false }),
  ]);
  if (members.error) throw new Error(members.error.message);

  const people = (members.data ?? []).map((r) => ({
    id: r.id,
    name: r.display_name,
    steamUrlOrId: r.steam_input,
    joinDate: r.join_date ?? undefined,
    isWaitlist: Boolean(r.is_waitlist),
  }));

  return {
    id: chosen.id,
    slug: chosen.slug,
    name: chosen.name,
    region: chosen.region,
    emblem: chosen.emblem ?? undefined,
    members: people.filter((m) => !m.isWaitlist),
    waitlist: people.filter((m) => m.isWaitlist),
    snapshots: (snapshots.data ?? []).map((s) => ({
      id: s.id,
      snapshotMonth: s.snapshot_month,
      region: s.region,
      uniqueGamesCount: Number(s.unique_games_count),
      uniqueCatalogValue: Number(s.unique_catalog_value),
      sumCopiesCount: Number(s.sum_copies_count),
      sumCopiesValue: Number(s.sum_copies_value),
      memberBreakdown: Array.isArray(s.member_breakdown) ? s.member_breakdown : [],
      createdAt: s.created_at,
    })),
    createdAt: chosen.created_at,
    updatedAt: chosen.updated_at,
  };
}

/** Reads everyone's games from Steam. */
export async function runAnalyze(family: SavedFamilyData): Promise<AnalyzeResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mode: "live",
      region: family.region,
      members: family.members,
      waitlist: family.waitlist,
    }),
    signal: AbortSignal.timeout(ANALYZE_TIMEOUT_MS),
  });
  const body = (await res.json().catch(() => ({}))) as AnalyzeResponse & { error?: string };
  if (!res.ok || !body.analysis) throw new Error(body.error || `Reading Steam failed (${res.status})`);
  return body;
}

export function findMemberLibrary(libraries: MemberLibrary[], query: string): MemberLibrary | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  const names = (l: MemberLibrary) => [l.member.name, l.personaName].map((n) => n.trim().toLowerCase());
  return (
    libraries.find((l) => names(l).includes(q)) ??
    libraries.find((l) => names(l).some((n) => n.includes(q))) ??
    null
  );
}

function countGames(libraries: MemberLibrary[]) {
  const unique = new Map<number, number>();
  const values: Array<{ id: string; name: string; value: number }> = [];
  for (const lib of libraries) {
    let value = 0;
    const seen = new Set<number>();
    for (const game of lib.games) {
      if (game.familySharingExcluded || seen.has(game.appid)) continue;
      seen.add(game.appid);
      value += game.rawPrice;
      if (!unique.has(game.appid)) unique.set(game.appid, game.rawPrice);
    }
    values.push({ id: lib.member.id, name: lib.member.name, value: round2(value) });
  }
  const copies = values.reduce((sum, v) => sum + v.value, 0);
  return {
    games: unique.size,
    value: round2([...unique.values()].reduce((sum, price) => sum + price, 0)),
    shares: new Map(
      values.map((v) => [v.id, { name: v.name, percent: copies > 0 ? round2((v.value / copies) * 100) : 0 }])
    ),
  };
}

export function simulateSwap(
  active: MemberLibrary[],
  leaving: MemberLibrary,
  joining: MemberLibrary
): SwapSimulationResult {
  const before = countGames(active);
  const after = countGames([...active.filter((l) => l.member.id !== leaving.member.id), joining]);
  const shareDeltas: SwapShareDelta[] = [...new Set([...before.shares.keys(), ...after.shares.keys()])]
    .map((id) => {
      const beforePct = before.shares.get(id)?.percent ?? 0;
      const afterPct = after.shares.get(id)?.percent ?? 0;
      return {
        memberId: id,
        name: after.shares.get(id)?.name ?? before.shares.get(id)?.name ?? id,
        beforePct,
        afterPct,
        deltaPct: round2(afterPct - beforePct),
      };
    })
    .sort((a, b) => b.afterPct - a.afterPct);
  return {
    removedMemberName: leaving.member.name,
    addedMemberName: joining.member.name,
    removedSlotCooldown: computeSlotCooldown(leaving.member.joinDate),
    beforeUniqueGames: before.games,
    afterUniqueGames: after.games,
    uniqueGamesDelta: after.games - before.games,
    beforeUniqueValue: before.value,
    afterUniqueValue: after.value,
    uniqueValueDelta: round2(after.value - before.value),
    shareDeltas,
  };
}
