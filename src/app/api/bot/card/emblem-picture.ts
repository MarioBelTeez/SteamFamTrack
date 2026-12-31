import { createElement } from "react";
import sharp from "sharp";
import { EmblemDrawing } from "@/components/Emblem";
import { parseEmblem } from "@/lib/emblem";
import { fetchArtAsDataUri } from "@/lib/profile-card";
import { svgText } from "@/lib/svg-text";

/**
 * A family's emblem as a picture. The card renderer can't draw a photo inside a shape with a
 * colour filter, so this is done first. Without its name tag: fonts aren't available here.
 */
export async function emblemPicture(raw: unknown, small: boolean): Promise<string | null> {
  const emblem = parseEmblem(raw);
  if (!emblem) return null;
  try {
    const cover = await fetchArtAsDataUri([emblem.cover]);
    if (!cover) return null;
    const svg = svgText(
      createElement(EmblemDrawing, { id: "e", small, emblem: { ...emblem, cover, tag: "" } })
    ).replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ');
    const png = await sharp(Buffer.from(svg), { density: 144 })
      .resize({ height: small ? 120 : 320 })
      .png()
      .toBuffer();
    return `data:image/png;base64,${png.toString("base64")}`;
  } catch (err) {
    console.error("Drawing an emblem failed:", err);
    return null;
  }
}
