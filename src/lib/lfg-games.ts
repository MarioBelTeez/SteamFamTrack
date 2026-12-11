import type { SteamFamDb } from "./family-access";
import type { StoreBrowseItem } from "./steam";

export interface AppInfo {
  name: string | null;
  shareable: boolean;
}

type StoreBrowseItemWithName = StoreBrowseItem & { name?: string | null };

const CACHE_REGION = "us";
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const STORE_BATCH_SIZE = 80;
const QUERY_CHUNK_SIZE = 200;

export function shareableGains(
  appids: number[],
  info: Map<number, AppInfo>
): number[] {
  const result: number[] = [];
  for (const appid of appids) {
    const entry = info.get(appid);
    if (entry && entry.shareable) result.push(appid);
  }
  return result;
}

async function fetchStoreBatch(
  batch: number[]
): Promise<Array<{
  appid: number;
  name: string | null;
  rawPrice: number;
  isFree: boolean;
  familySharingExcluded: boolean;
}> | null> {
  try {
    const payload = {
      ids: batch.map((appid) => ({ appid })),
      context: {
        language: "english",
        country_code: "US",
        steam_realm: 1,
      },
      data_request: {
        include_basic_info: true,
        include_tag_count: 0,
      },
    };
    const url = `https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(
      JSON.stringify(payload)
    )}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return null;
    const json = await res.json();
    const items = json?.response?.store_items;
    if (!Array.isArray(items)) return null;

    const { parseStoreBrowseItem } = await import("./steam");
    const rows: Array<{
      appid: number;
      name: string | null;
      rawPrice: number;
      isFree: boolean;
      familySharingExcluded: boolean;
    }> = [];
    for (const rawItem of items as StoreBrowseItemWithName[]) {
      const appid =
        typeof rawItem?.appid === "number"
          ? rawItem.appid
          : typeof rawItem?.id === "number"
            ? rawItem.id
            : null;
      if (appid === null) continue;
      if (typeof rawItem.success === "number" && rawItem.success !== 1) {
        continue;
      }
      const parsed = parseStoreBrowseItem(rawItem);
      const name =
        typeof rawItem.name === "string" && rawItem.name.trim().length > 0
          ? rawItem.name.trim()
          : null;
      rows.push({
        appid,
        name,
        rawPrice: parsed.rawPrice,
        isFree: parsed.isFree,
        familySharingExcluded: parsed.familySharingExcluded,
      });
    }
    return rows;
  } catch {
    return null;
  }
}

export async function lookupAppInfo(
  db: SteamFamDb,
  appids: number[],
  opts?: { requireName?: boolean }
): Promise<Map<number, AppInfo>> {
  const unique = Array.from(
    new Set(appids.filter((id) => Number.isInteger(id) && id > 0))
  );
  const result = new Map<number, AppInfo>();
  if (unique.length === 0) return result;

  const cutoffIso = new Date(Date.now() - CACHE_TTL_MS).toISOString();
  for (let i = 0; i < unique.length; i += QUERY_CHUNK_SIZE) {
    const chunk = unique.slice(i, i + QUERY_CHUNK_SIZE);
    const { data, error } = await db
      .from("app_price_cache")
      .select("appid, name, is_free, family_sharing_excluded")
      .eq("region", CACHE_REGION)
      .in("appid", chunk)
      .gte("updated_at", cutoffIso);

    if (error) {
      console.error("[lfg-games] cache read failed:", error.message);
      continue;
    }
    for (const row of data ?? []) {
      const appid = Number(row.appid);
      result.set(appid, {
        name: typeof row.name === "string" && row.name.length > 0 ? row.name : null,
        shareable: !row.is_free && !row.family_sharing_excluded,
      });
    }
  }

  const requireName = opts?.requireName === true;
  const missing = unique.filter((id) => {
    const cached = result.get(id);
    if (!cached) return true;
    return requireName && cached.name === null;
  });
  if (missing.length === 0) return result;

  const nowIso = new Date().toISOString();
  const toUpsert: Array<{
    appid: number;
    region: string;
    name: string | null;
    raw_price: number;
    is_free: boolean;
    family_sharing_excluded: boolean;
    updated_at: string;
  }> = [];

  for (let i = 0; i < missing.length; i += STORE_BATCH_SIZE) {
    const batch = missing.slice(i, i + STORE_BATCH_SIZE);
    const rows = await fetchStoreBatch(batch);
    if (!rows) continue;
    for (const row of rows) {
      result.set(row.appid, {
        name: row.name,
        shareable: !row.isFree && !row.familySharingExcluded,
      });
      toUpsert.push({
        appid: row.appid,
        region: CACHE_REGION,
        name: row.name,
        raw_price: row.rawPrice,
        is_free: row.isFree,
        family_sharing_excluded: row.familySharingExcluded,
        updated_at: nowIso,
      });
    }
  }

  if (toUpsert.length > 0) {
    const { error } = await db
      .from("app_price_cache")
      .upsert(toUpsert, { onConflict: "appid,region" });
    if (error) {
      console.error("[lfg-games] cache upsert failed:", error.message);
    }
  }

  return result;
}
