import { NextRequest, NextResponse } from "next/server";
import { parseProfileRegion } from "@/lib/profile-card";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { STEAM_REGIONS } from "@/lib/types";
import {
  buildFamilyWrappedFromRecord,
  loadAuthorizedWrappedFamily,
} from "@/lib/wrapped-server";

export async function GET(req: NextRequest) {
  const apiKey = process.env.STEAM_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      { error: "STEAM_API_KEY is not configured on this server." },
      { status: 503 }
    );
  }

  const ip = getClientIp(req.headers);
  const rl = checkRateLimit(`wrapped-family:${ip}`, 20, 10 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Rate limit reached. Try again in ${rl.resetInSeconds}s.` },
      { status: 429, headers: { "Retry-After": String(rl.resetInSeconds) } }
    );
  }

  const sp = req.nextUrl.searchParams;
  const slug = (sp.get("slug") || "").trim();
  const rawRegion = sp.get("region");
  const regionOverride = rawRegion ? parseProfileRegion(rawRegion) : null;

  if (!slug) {
    return NextResponse.json(
      { error: "Missing family slug." },
      { status: 400 }
    );
  }

  const auth = await loadAuthorizedWrappedFamily(req, slug);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.message }, { status: auth.status });
  }

  try {
    const wrapped = await buildFamilyWrappedFromRecord(
      auth.family,
      regionOverride,
      apiKey
    );
    return NextResponse.json({
      wrapped,
      currencySymbol: STEAM_REGIONS[wrapped.region].symbol,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to build Family Wrapped.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
