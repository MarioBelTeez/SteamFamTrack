import type { SteamFamDb } from "./family-access";
import { createMatchItems } from "./inbox-store";
import { lookupAppInfo, shareableGains } from "./lfg-games";
import {
  gainsFor,
  isPairAllowed,
  orderPair,
  scoreMatch,
  selectNewMatches,
  type Candidate,
} from "./lfg-match";
import {
  insertMatch,
  loadActiveProfiles,
  loadMatchLoad,
  loadPairKeys,
  type ActiveMatchProfile,
} from "./lfg-match-store";
import { fetchLfgSteamSnapshot } from "./lfg-steam";
import { setProfileStatus } from "./lfg-store";

const DAILY_CAP = 3;
const OPEN_CAP = 3;

export async function refreshProfiles(
  db: SteamFamDb,
  apiKey: string,
  opts: { maxCalls: number }
): Promise<{ refreshed: number; pausedPrivate: number }> {
  const maxCalls = Math.max(1, opts.maxCalls);
  const { data, error } = await db
    .from("lfg_profiles")
    .select("id, kind, steam_id64, family_id")
    .eq("status", "active")
    .order("data_refreshed_at", { ascending: true })
    .limit(maxCalls);

  if (error) throw new Error(`Failed to load profiles to refresh: ${error.message}`);

  let callsUsed = 0;
  let refreshed = 0;
  let pausedPrivate = 0;

  for (const row of data ?? []) {
    const id = String(row.id);
    const kind = row.kind === "family" ? "family" : "solo";

    if (kind === "solo") {
      const steamId64 = typeof row.steam_id64 === "string" ? row.steam_id64 : null;
      if (!steamId64) continue;
      if (callsUsed + 1 > maxCalls) break;
      try {
        const snap = await fetchLfgSteamSnapshot(steamId64, apiKey);
        callsUsed += 1;
        if (!snap.visibility.allPublic) {
          await setProfileStatus(db, id, "paused", "private");
          pausedPrivate += 1;
          continue;
        }
        const now = new Date().toISOString();
        const { error: upErr } = await db
          .from("lfg_profiles")
          .update({
            owned_appids: snap.ownedAppids,
            wishlist_appids: snap.wishlistAppids,
            data_refreshed_at: now,
            updated_at: now,
          })
          .eq("id", id);
        if (upErr) throw new Error(upErr.message);
        refreshed += 1;
      } catch (err) {
        console.error(`[lfg-refresh] solo ${id} failed:`, err instanceof Error ? err.message : err);
      }
    } else {
      const familyId = typeof row.family_id === "string" ? row.family_id : null;
      if (!familyId) continue;
      const { data: members, error: mErr } = await db
        .from("family_members")
        .select("steam_id64")
        .eq("family_id", familyId)
        .eq("is_waitlist", false);
      if (mErr) {
        console.error(`[lfg-refresh] family ${id} members failed:`, mErr.message);
        continue;
      }
      const memberIds = Array.from(
        new Set(
          (members ?? [])
            .map((m) => (typeof m.steam_id64 === "string" ? m.steam_id64 : null))
            .filter((s): s is string => Boolean(s))
        )
      );
      if (memberIds.length === 0) continue;
      if (callsUsed + memberIds.length > maxCalls) break;

      try {
        const snaps = await Promise.all(
          memberIds.map((sid) => fetchLfgSteamSnapshot(sid, apiKey))
        );
        callsUsed += memberIds.length;
        if (snaps.some((s) => !s.visibility.allPublic)) {
          await setProfileStatus(db, id, "paused", "private");
          pausedPrivate += 1;
          continue;
        }
        const ownedSet = new Set<number>();
        const wishSet = new Set<number>();
        for (const s of snaps) {
          for (const idNum of s.ownedAppids) ownedSet.add(idNum);
          for (const idNum of s.wishlistAppids) wishSet.add(idNum);
        }
        const now = new Date().toISOString();
        const { error: upErr } = await db
          .from("lfg_profiles")
          .update({
            owned_appids: Array.from(ownedSet).sort((x, y) => x - y),
            wishlist_appids: Array.from(wishSet).sort((x, y) => x - y),
            data_refreshed_at: now,
            updated_at: now,
          })
          .eq("id", id);
        if (upErr) throw new Error(upErr.message);
        refreshed += 1;
      } catch (err) {
        console.error(`[lfg-refresh] family ${id} failed:`, err instanceof Error ? err.message : err);
      }
    }
  }

  return { refreshed, pausedPrivate };
}

export async function runMatching(
  db: SteamFamDb,
  today: string
): Promise<{ created: number }> {
  const [profiles, existingPairs, load] = await Promise.all([
    loadActiveProfiles(db),
    loadPairKeys(db),
    loadMatchLoad(db),
  ]);

  const byId = new Map<string, ActiveMatchProfile>();
  const byCountry = new Map<string, ActiveMatchProfile[]>();
  for (const p of profiles) {
    byId.set(p.id, p);
    const list = byCountry.get(p.country) ?? [];
    list.push(p);
    byCountry.set(p.country, list);
  }

  interface RawPair {
    aId: string;
    bId: string;
    rawAGains: number[];
    rawBGains: number[];
  }
  const rawPairs: RawPair[] = [];
  const allGainAppids: number[] = [];

  for (const group of byCountry.values()) {
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const p1 = group[i];
        const p2 = group[j];
        if (!isPairAllowed(p1, p2, today)) continue;
        const [aId, bId] = orderPair(p1.id, p2.id);
        if (existingPairs.has(`${aId}:${bId}`)) continue;
        const a = p1.id === aId ? p1 : p2;
        const b = p1.id === bId ? p1 : p2;
        const rawAGains = gainsFor(b.ownedAppids, a.wishlistAppids);
        const rawBGains = gainsFor(a.ownedAppids, b.wishlistAppids);
        if (rawAGains.length === 0 || rawBGains.length === 0) continue;
        rawPairs.push({ aId, bId, rawAGains, rawBGains });
        allGainAppids.push(...rawAGains, ...rawBGains);
      }
    }
  }

  if (rawPairs.length === 0) return { created: 0 };

  const appInfo = await lookupAppInfo(db, allGainAppids);
  const candidates: Candidate[] = [];
  const gainsByPair = new Map<string, { aAppids: number[]; bAppids: number[] }>();

  for (const pair of rawPairs) {
    const aAppids = shareableGains(pair.rawAGains, appInfo);
    const bAppids = shareableGains(pair.rawBGains, appInfo);
    const score = scoreMatch(aAppids.length, bAppids.length);
    if (score <= 0) continue;
    candidates.push({ aId: pair.aId, bId: pair.bId, score });
    gainsByPair.set(`${pair.aId}:${pair.bId}`, { aAppids, bAppids });
  }

  const picked = selectNewMatches({
    candidates,
    openCount: load.openCount,
    createdToday: load.createdToday,
    dailyCap: DAILY_CAP,
    openCap: OPEN_CAP,
  });

  let created = 0;
  for (const c of picked) {
    const gains = gainsByPair.get(`${c.aId}:${c.bId}`);
    const a = byId.get(c.aId);
    const b = byId.get(c.bId);
    if (!gains || !a || !b) continue;
    const matchId = await insertMatch(db, {
      aId: c.aId,
      bId: c.bId,
      score: c.score,
      aGains: { count: gains.aAppids.length, appids: gains.aAppids },
      bGains: { count: gains.bAppids.length, appids: gains.bAppids },
    });
    if (!matchId) continue;
    await createMatchItems(db, matchId, [a.contactSteamId64, b.contactSteamId64]);
    created += 1;
  }

  return { created };
}
