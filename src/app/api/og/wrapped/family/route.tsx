import { ImageResponse } from "next/og";
import { NextRequest } from "next/server";
import { loadProfileCardFonts } from "@/app/api/og/profile/fonts";
import {
  fetchArtAsDataUri,
  fetchArtMap,
  parseProfileRegion,
} from "@/lib/profile-card";
import {
  buildFamilyWrappedFromRecord,
  loadAuthorizedWrappedFamily,
} from "@/lib/wrapped-server";
import { FamilyWrappedImage } from "./FamilyWrappedImage";

const CARD_WIDTH = 1200;
const CARD_HEIGHT = 675;

export async function GET(req: NextRequest) {
  const apiKey = process.env.STEAM_API_KEY?.trim();
  const params = req.nextUrl.searchParams;
  const slug = (params.get("slug") || "").trim();
  const rawRegion = params.get("region");
  const regionOverride = rawRegion ? parseProfileRegion(rawRegion) : null;

  if (!apiKey || !slug) {
    return new Response("Missing slug or STEAM_API_KEY", { status: 400 });
  }

  const auth = await loadAuthorizedWrappedFamily(req, slug);
  if (!auth.ok) {
    return new Response(auth.message, { status: auth.status });
  }

  let data;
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

  const [art, avatars, fonts] = await Promise.all([
    fetchArtMap(data.spotlightGames.slice(0, 4)),
    Promise.all(
      data.memberAvatars.map((m) =>
        m.avatarUrl ? fetchArtAsDataUri([m.avatarUrl]) : Promise.resolve(null)
      )
    ),
    loadProfileCardFonts(),
  ]);

  return new ImageResponse(
    <FamilyWrappedImage data={data} avatars={avatars} art={art} />,
    {
      width: CARD_WIDTH,
      height: CARD_HEIGHT,
      fonts,
      headers: {
        // Private family card: never cache on public CDNs.
        "Cache-Control": "private, max-age=120",
      },
    }
  );
}
