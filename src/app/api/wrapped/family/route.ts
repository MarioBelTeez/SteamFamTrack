import { NextRequest, NextResponse } from "next/server";
import { parseProfileRegion } from "@/lib/profile-card";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { STEAM_REGIONS } from "@/lib/types";
import {
  buildFamilyWrappedFromRecord,
  fetchAdHocFamilyWrappedData,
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
  const membersParam = (sp.get("members") || "").trim();
  const adHocName = (sp.get("name") || "").trim();
  const rawRegion = sp.get("region");
  const regionOverride = rawRegion ? parseProfileRegion(rawRegion) : null;

  if (membersParam) {
    const memberInputs = membersParam
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const region = regionOverride ?? "ma";
    try {
      const { wrapped, warnings } = await fetchAdHocFamilyWrappedData({
        memberInputs,
        familyName: adHocName,
        region,
        apiKey,
      });
      return NextResponse.json({
        wrapped,
        warnings,
        currencySymbol: STEAM_REGIONS[wrapped.region].symbol,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to build Family Wrapped.";
      return NextResponse.json({ error: message }, { status: 400 });
    }
  }

  if (!slug) {
    return NextResponse.json(
      { error: "Provide either a saved family slug or 2–6 Steam profiles." },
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

export async function POST(req: NextRequest) {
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

  let body: {
    members?: unknown;
    familyName?: unknown;
    region?: unknown;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const memberInputs = Array.isArray(body.members)
    ? body.members.map((m) => String(m ?? "").trim()).filter(Boolean)
    : [];
  const familyName =
    typeof body.familyName === "string" ? body.familyName.trim() : "";
  const region =
    typeof body.region === "string"
      ? parseProfileRegion(body.region)
      : "ma";

  try {
    const { wrapped, warnings } = await fetchAdHocFamilyWrappedData({
      memberInputs,
      familyName,
      region,
      apiKey,
    });
    return NextResponse.json({
      wrapped,
      warnings,
      currencySymbol: STEAM_REGIONS[wrapped.region].symbol,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to build Family Wrapped.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
