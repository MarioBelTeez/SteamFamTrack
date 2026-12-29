import { NextRequest, NextResponse } from "next/server";
import type { StoreFacts } from "@/lib/collections";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const MAX_IDS = 100;
const COVER_ROOT = "https://shared.fastly.steamstatic.com/store_item_assets/";

interface StoreItem {
  appid?: number;
  id?: number;
  success?: number;
  basic_info?: Partial<Record<"developers" | "publishers" | "franchises", Array<{ name?: string }>>>;
  release?: { steam_release_date?: number; original_release_date?: number };
  assets?: { asset_url_format?: string; library_capsule?: string };
}

const names = (list: Array<{ name?: string }> | undefined) =>
  (list ?? []).flatMap((x) => (x.name ? [x.name] : []));

function toFacts(item: StoreItem): StoreFacts | null {
  const appid = item.appid ?? item.id;
  if (!appid || (item.success !== undefined && item.success !== 1)) return null;
  const { asset_url_format: format, library_capsule: file } = item.assets ?? {};
  return {
    appid,
    developers: names(item.basic_info?.developers),
    publishers: names(item.basic_info?.publishers),
    franchises: names(item.basic_info?.franchises),
    released: item.release?.original_release_date || item.release?.steam_release_date || 0,
    cover: format && file ? COVER_ROOT + format.replace("${FILENAME}", file) : "",
  };
}

/** Studio, series, release date and box cover of up to 100 games, from Steam's store. */
export async function GET(req: NextRequest) {
  const limit = checkRateLimit(`steam-collections:${getClientIp(req.headers)}`, 120, 60_000);
  if (!limit.allowed) {
    return NextResponse.json({ error: "Too many requests. Wait a moment." }, { status: 429 });
  }
  const ids = [
    ...new Set((req.nextUrl.searchParams.get("ids") ?? "").split(",").filter(Boolean).map(Number)),
  ];
  if (
    ids.length === 0 ||
    ids.length > MAX_IDS ||
    ids.some((id) => !Number.isInteger(id) || id <= 0 || id > 0xffffffff)
  ) {
    return NextResponse.json({ error: `Send 1 to ${MAX_IDS} app numbers.` }, { status: 400 });
  }

  try {
    const input = {
      ids: ids.map((appid) => ({ appid })),
      context: { language: "english", country_code: "US", steam_realm: 1 },
      data_request: { include_basic_info: true, include_release: true, include_assets: true },
    };
    const res = await fetch(
      `https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(
        JSON.stringify(input)
      )}`,
      { signal: AbortSignal.timeout(10_000) }
    );
    if (!res.ok) throw new Error(`Steam answered ${res.status}`);
    const json = (await res.json()) as { response?: { store_items?: StoreItem[] } };
    const items = json.response?.store_items;
    if (!Array.isArray(items)) throw new Error("Steam sent no games");
    return NextResponse.json(
      { games: items.map(toFacts).filter((f) => f !== null) },
      // Studios and covers hardly ever change.
      { headers: { "Cache-Control": "public, s-maxage=604800, stale-while-revalidate=604800" } }
    );
  } catch (error) {
    console.error("[collections] Steam lookup failed:", error);
    return NextResponse.json({ error: "Steam didn't answer." }, { status: 502 });
  }
}
