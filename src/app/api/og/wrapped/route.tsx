import { ImageResponse } from "next/og";
import { NextRequest } from "next/server";
import { loadProfileCardFonts } from "@/app/api/og/profile/fonts";
import {
  fetchArtAsDataUri,
  fetchArtMap,
  parseProfileRegion,
} from "@/lib/profile-card";
import { fetchPlayerWrappedData } from "@/lib/wrapped-server";
import { PlayerWrappedImage } from "./PlayerWrappedImage";

const CARD_WIDTH = 1200;
const CARD_HEIGHT = 675;

export async function GET(req: NextRequest) {
  const apiKey = process.env.STEAM_API_KEY?.trim();
  const params = req.nextUrl.searchParams;
  const query = (params.get("query") || params.get("steamId64") || "").trim();
  const region = parseProfileRegion(params.get("region"));
  const format = params.get("format") === "story" ? "story" : "landscape";
  const width = format === "story" ? 1080 : CARD_WIDTH;
  const height = format === "story" ? 1920 : CARD_HEIGHT;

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

  const [art, avatar, fonts] = await Promise.all([
    fetchArtMap(data.spotlightGames.slice(0, 5)),
    data.avatarUrl
      ? fetchArtAsDataUri([data.avatarUrl])
      : Promise.resolve(null),
    loadProfileCardFonts(),
  ]);

  return new ImageResponse(
    <PlayerWrappedImage data={data} avatar={avatar} art={art} format={format} />,
    {
      width,
      height,
      fonts,
      headers: {
        "Cache-Control":
          "public, max-age=300, s-maxage=900, stale-while-revalidate=1800",
      },
    }
  );
}
