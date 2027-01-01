import { ImageResponse } from "next/og";
import { loadProfileCardFonts } from "@/app/api/og/profile/fonts";
import { fetchArtAsDataUri } from "@/lib/profile-card";
import { sharePicture, type WrappedData } from "@/lib/wrapped-story";
import { SIZES, WrappedPicture, type WrappedFormat, type WrappedPictures } from "./WrappedPicture";

/** Draws the picture to share. Art that doesn't load leaves a dark patch and not an error. */
export async function drawWrapped(data: WrappedData, format: WrappedFormat, cacheControl: string): Promise<Response> {
  const picture = sharePicture(data);
  const pictures: WrappedPictures = new Map();
  const wanted = new Map<string | number, string>();
  for (const appid of [picture.appid, ...picture.bands.map((b) => b.appid)]) {
    const url = appid ? data.art?.[appid] : undefined;
    if (appid && url) wanted.set(appid, url);
  }
  for (const { avatarUrl } of picture.bands) if (avatarUrl) wanted.set(avatarUrl, avatarUrl);
  const [fonts] = await Promise.all([
    loadProfileCardFonts(),
    ...[...wanted].map(async ([key, url]) => {
      const image = await fetchArtAsDataUri([url]);
      if (image) pictures.set(key, image);
    }),
  ]);
  return new ImageResponse(<WrappedPicture picture={picture} pictures={pictures} format={format} />, {
    ...SIZES[format],
    fonts,
    headers: { "Cache-Control": cacheControl },
  });
}
