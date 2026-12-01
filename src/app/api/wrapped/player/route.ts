import { NextRequest, NextResponse } from "next/server";
import { parseProfileRegion } from "@/lib/profile-card";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { STEAM_REGIONS } from "@/lib/types";
import { fetchPlayerWrappedData } from "@/lib/wrapped-server";

export async function GET(req: NextRequest) {
  const apiKey = process.env.STEAM_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      { error: "STEAM_API_KEY is not configured on this server." },
      { status: 503 }
    );
  }

  const ip = getClientIp(req.headers);
  const rl = checkRateLimit(`wrapped-player:${ip}`, 25, 10 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Rate limit reached. Try again in ${rl.resetInSeconds}s.` },
      { status: 429, headers: { "Retry-After": String(rl.resetInSeconds) } }
    );
  }

  const sp = req.nextUrl.searchParams;
  const query = (sp.get("query") || sp.get("steamId64") || "").trim();
  const region = parseProfileRegion(sp.get("region"));

  if (!query) {
    return NextResponse.json(
      { error: "Enter a Steam profile URL, vanity name, or SteamID64." },
      { status: 400 }
    );
  }

  try {
    const wrapped = await fetchPlayerWrappedData(query, region, apiKey);
    return NextResponse.json({
      wrapped,
      currencySymbol: STEAM_REGIONS[region].symbol,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load Steam Wrapped.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
