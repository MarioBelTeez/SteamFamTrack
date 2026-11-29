import { ImageResponse } from "next/og";
import { NextRequest } from "next/server";
import { fetchSteamProfileFlex } from "@/lib/steam";
import {
  fetchArtAsDataUri,
  fetchArtMap,
  parseProfileRegion,
  parseProfileView,
} from "@/lib/profile-card";
import { ProfileCardImage } from "./ProfileCardImage";
import { loadProfileCardFonts } from "./fonts";

const CARD_WIDTH = 1200;
const CARD_HEIGHT = 675;

export async function GET(req: NextRequest) {
  const apiKey = process.env.STEAM_API_KEY?.trim();
  const params = req.nextUrl.searchParams;
  const query = (params.get("query") || params.get("steamId64") || "").trim();
  const region = parseProfileRegion(params.get("region"));
  const view = parseProfileView(params.get("view"));

  if (!apiKey || !query) {
    return new Response("Missing query or STEAM_API_KEY", { status: 400 });
  }

  let profile;
  try {
    profile = await fetchSteamProfileFlex(query, region, apiKey);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Profile lookup failed";
    return new Response(msg, { status: 400 });
  }

  // Only fetch art the selected view actually shows.
  const shownGames = [
    ...(view !== "played" ? profile.topValueGames.slice(0, 5) : []),
    ...(view !== "value" ? profile.topPlayedGames.slice(0, 5) : []),
  ];

  // Pre-fetch every image into data URIs so one dead CDN link can't fail the whole render.
  const [art, avatar, fonts] = await Promise.all([
    fetchArtMap(shownGames),
    profile.avatarUrl ? fetchArtAsDataUri([profile.avatarUrl]) : Promise.resolve(null),
    loadProfileCardFonts(),
  ]);

  return new ImageResponse(
    <ProfileCardImage profile={profile} view={view} avatar={avatar} art={art} />,
    {
      width: CARD_WIDTH,
      height: CARD_HEIGHT,
      fonts,
      headers: {
        // Region/view toggles re-request the same URL; let the CDN absorb repeats briefly.
        "Cache-Control": "public, max-age=300, s-maxage=900, stale-while-revalidate=1800",
      },
    }
  );
}
