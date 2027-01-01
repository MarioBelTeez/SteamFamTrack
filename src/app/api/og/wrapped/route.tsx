import { NextRequest } from "next/server";
import { parseProfileRegion } from "@/lib/profile-card";
import { fetchPlayerWrappedData } from "@/lib/wrapped-server";
import { drawWrapped } from "./draw";

export async function GET(req: NextRequest) {
  const apiKey = process.env.STEAM_API_KEY?.trim();
  const params = req.nextUrl.searchParams;
  const query = (params.get("query") || params.get("steamId64") || "").trim();
  const region = parseProfileRegion(params.get("region"));
  const format = params.get("format") === "story" ? "story" : "landscape";

  if (!apiKey || !query) {
    return new Response("Missing query or STEAM_API_KEY", { status: 400 });
  }

  let data;
  try {
    data = await fetchPlayerWrappedData(query, region, apiKey);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Wrapped lookup failed";
    return new Response(msg, { status: 400 });
  }

  return drawWrapped(data, format, "public, max-age=300, s-maxage=900, stale-while-revalidate=1800");
}
