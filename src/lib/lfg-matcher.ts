import type { SteamFamDb } from "./family-access";
import { createMatchItems } from "./inbox-store";
import type { OpenSeat } from "./lfg";
import { lookupAppInfo, shareableGains } from "./lfg-games";
import {
  gainsFor,
  isFamilyRosterListable,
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
import { isConfirmedFamilyMember, setProfileStatus } from "./lfg-store";

const DAILY_CAP = 3;
const OPEN_CAP = 3;

async function touchRefreshedAt(db: SteamFamDb, id: string): Promise<void> {
  const { error } = await db
    .from("lfg_profiles")
    .update({ data_refreshed_at: new Date().toISOString() })
    .eq("id", id);
  if (error) {
    console.error(`[lfg-refresh] touch ${id} failed:`, error.message);
  }
}

export async function refreshProfiles(
  db: SteamFamDb,
  apiKey: string,
  opts: { maxCalls: number }
): Promise<{ refreshed: number; pausedPrivate: number }> {
  const maxCalls = Math.max(1, opts.maxCalls);
  const { data, error } = await db
    .from("lfg_profiles")
    .select("id, kind, steam_id64, family_id, open_seats, replace_member_steam_id64")
    .eq("status", "active")
    .order("data_refreshed_at", { ascending: true })
    .limit(maxCalls);

  if (error) throw new Error(`Failed to load profiles to refresh: ${error.message}`);

  let callsUsed = 0;
  let refreshed = 0;
  let pausedPrivate = 0;

  for (const row of data ?? []) {
    if (callsUsed >= maxCalls) break;
    const id = String(row.id);
    const kind = row.kind === "family" ? "family" : "solo";

    if (kind === "solo") {
      const steamId64 = typeof row.steam_id64 === "string" ? row.steam_id64 : null;
      if (!steamId64) {
        await touchRefreshedAt(db, id);
        continue;
      }
      if (await isConfirmedFamilyMember(db, steamId64)) {
        // Already owns or confirmed a family seat; skip Steam calls and advance queue.
        await touchRefreshedAt(db, id);
        continue;
      }
      if (callsUsed + 1 > maxCalls) continue;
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
        await touchRefreshedAt(db, id);
      }
    } else {
      const familyId = typeof row.family_id === "string" ? row.family_id : null;
      if (!familyId) {
        await touchRefreshedAt(db, id);
        continue;
      }

      const [famRes, membersRes, confirmsRes] = await Promise.all([
        db.from("families").select("owner_steam_id64").eq("id", familyId).maybeSingle(),
        db
          .from("family_members")
          .select("steam_id64")
          .eq("family_id", familyId)
          .eq("is_waitlist", false),
        db
          .from("family_member_confirmations")
          .select("steam_id64")
          .eq("family_id", familyId),
      ]);
      if (famRes.error || membersRes.error || confirmsRes.error) {
        console.error(
          `[lfg-refresh] family ${id} roster query failed:`,
          famRes.error?.message ?? membersRes.error?.message ?? confirmsRes.error?.message
        );
        await touchRefreshedAt(db, id);
        continue;
      }

      const ownerSteamId64 =
        typeof famRes.data?.owner_steam_id64 === "string"
          ? famRes.data.owner_steam_id64
          : null;
      const activeMemberSteamIds = (membersRes.data ?? []).map((m) =>
        typeof m.steam_id64 === "string" && m.steam_id64.length > 0 ? m.steam_id64 : null
      );
      const confirmedSteamIds = new Set<string>(
        (confirmsRes.data ?? [])
          .map((c) => (typeof c.steam_id64 === "string" ? c.steam_id64 : null))
          .filter((s): s is string => Boolean(s))
      );
      const openSeats = Array.isArray(row.open_seats) ? (row.open_seats as OpenSeat[]) : [];
      const replaceMemberSteamId64 =
        typeof row.replace_member_steam_id64 === "string"
          ? row.replace_member_steam_id64
          : null;

      // Never pull unconfirmed members' libraries or starve the queue on invalid rosters.
      if (
        !isFamilyRosterListable({
          ownerSteamId64,
          activeMemberSteamIds,
          confirmedSteamIds,
          openSeatsCount: openSeats.length,
          replaceMemberSteamId64,
        })
      ) {
        await touchRefreshedAt(db, id);
        continue;
      }

      const memberIds = Array.from(
        new Set(activeMemberSteamIds.filter((s): s is string => Boolean(s)))
      );
      if (callsUsed > 0 && callsUsed + memberIds.length > maxCalls) {
        // Leave this family at the front for next run, but let 1-call solo rows use leftover budget.
        continue;
      }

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
        await touchRefreshedAt(db, id);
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
