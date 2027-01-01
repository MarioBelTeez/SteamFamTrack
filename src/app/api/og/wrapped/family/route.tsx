import { NextRequest } from "next/server";
import { parseProfileRegion } from "@/lib/profile-card";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  buildFamilyWrappedFromRecord,
  fetchAdHocFamilyWrappedData,
  loadAuthorizedWrappedFamily,
} from "@/lib/wrapped-server";
import { drawWrapped } from "../draw";

export async function GET(req: NextRequest) {
  const apiKey = process.env.STEAM_API_KEY?.trim();
  const params = req.nextUrl.searchParams;
  const slug = (params.get("slug") || "").trim();
  const membersParam = (params.get("members") || "").trim();
  const adHocName = (params.get("name") || "").trim();
  const rawRegion = params.get("region");
  const regionOverride = rawRegion ? parseProfileRegion(rawRegion) : null;
  const format = params.get("format") === "story" ? "story" : "landscape";

  if (!apiKey) {
    return new Response("Missing STEAM_API_KEY", { status: 503 });
  }

  let data;
  let isPublicAdHoc = false;

  if (membersParam) {
    const ip = getClientIp(req.headers);
    const rl = checkRateLimit(`wrapped-family-og:${ip}`, 30, 10 * 60 * 1000);
    if (!rl.allowed) {
      return new Response("Rate limit exceeded", { status: 429 });
    }
    const memberInputs = membersParam
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      const res = await fetchAdHocFamilyWrappedData({
        memberInputs,
        familyName: adHocName,
        region: regionOverride ?? "ma",
        apiKey,
      });
      data = res.wrapped;
      isPublicAdHoc = true;
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Family Wrapped lookup failed";
      return new Response(msg, { status: 400 });
    }
  } else {
    if (!slug) {
      return new Response("Missing slug or members", { status: 400 });
    }
    const auth = await loadAuthorizedWrappedFamily(req, slug);
    if (!auth.ok) {
      return new Response(auth.message, { status: auth.status });
    }
    try {
      data = await buildFamilyWrappedFromRecord(
        auth.family,
        regionOverride,
        apiKey
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Family Wrapped lookup failed";
      return new Response(msg, { status: 400 });
    }
  }

  return drawWrapped(
    data,
    format,
    isPublicAdHoc
      ? "public, max-age=300, s-maxage=900, stale-while-revalidate=1800"
      : "private, max-age=120"
  );
}
