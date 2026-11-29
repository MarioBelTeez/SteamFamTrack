import { readFile } from "node:fs/promises";
import { join } from "node:path";

type OgFont = {
  name: string;
  data: Buffer;
  weight: 400 | 500 | 600 | 700;
  style: "normal";
};

const FONT_FILES: Array<Omit<OgFont, "data"> & { file: string }> = [
  { name: "Bebas Neue", file: "BebasNeue-Regular.ttf", weight: 400, style: "normal" },
  { name: "Barlow Condensed", file: "BarlowCondensed-Medium.ttf", weight: 500, style: "normal" },
  { name: "Barlow Condensed", file: "BarlowCondensed-SemiBold.ttf", weight: 600, style: "normal" },
  { name: "Barlow Condensed", file: "BarlowCondensed-Bold.ttf", weight: 700, style: "normal" },
];

let cached: Promise<OgFont[]> | null = null;

/**
 * Loads the BelTeez Studio card fonts once per server instance.
 * Resolves to `[]` on failure so the card still renders with the default font.
 */
export function loadProfileCardFonts(): Promise<OgFont[]> {
  if (!cached) {
    cached = Promise.all(
      FONT_FILES.map(async ({ file, ...meta }) => ({
        ...meta,
        data: await readFile(join(process.cwd(), "assets", "fonts", file)),
      }))
    ).catch((err) => {
      console.error("OG profile card: failed to load fonts, using default.", err);
      cached = null;
      return [];
    });
  }
  return cached;
}
