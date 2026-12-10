import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { SAMPLE_FAMILY, barTone, type BarTone } from "@/lib/sample-family";

export const alt =
  "SteamFT: got a Steam Family yet? Find one, or find out who's slacking in yours";

export const size = {
  width: 1200,
  height: 630,
};

export const contentType = "image/png";

const RED = "#FF2D4A";
const BLUE = "#2AA8FF";
const NAVY = "#0B1320";

const BAR_MAX = 270;
const BAR_MIN = 92;

const TONES: Record<BarTone, { bar: string; ink: string; name: string; avatar: number }> = {
  mvp: { bar: "#E8B923", ink: "#1A1204", name: "#F5C518", avatar: 50 },
  mid: { bar: "#2F8FDC", ink: "#FFFFFF", name: "#A9C1DC", avatar: 50 },
  slack: { bar: "#E0283F", ink: "#FFFFFF", name: "#FF5A6E", avatar: 44 },
};

/* eslint-disable @next/next/no-img-element, jsx-a11y/alt-text */

export default async function OpenGraphImage() {
  const root = process.cwd();
  const [mark, bold, medium, ...avatars] = await Promise.all([
    readFile(path.join(root, "src/app/apple-icon.png")),
    readFile(path.join(root, "assets/fonts/BarlowCondensed-Bold.ttf")),
    readFile(path.join(root, "assets/fonts/BarlowCondensed-Medium.ttf")),
    ...SAMPLE_FAMILY.map(({ avatar }) => readFile(path.join(root, "public", avatar))),
  ]);
  const max = SAMPLE_FAMILY[0].games;
  const count = SAMPLE_FAMILY.length;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          position: "relative",
          fontFamily: "Barlow Condensed",
          color: "#FFFFFF",
          backgroundColor: NAVY,
          backgroundImage: "radial-gradient(circle at 85% 90%, #4A1230 0%, #0B1320 42%)",
        }}
      >
        <div style={{ display: "flex", position: "absolute", left: 64, top: 52, alignItems: "center", gap: 16 }}>
          <img src={`data:image/png;base64,${mark.toString("base64")}`} width={64} height={64} style={{ borderRadius: 32 }} />
          <div style={{ display: "flex", fontSize: 38, fontWeight: 700 }}>SteamFT</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", position: "absolute", left: 58, top: 160, transform: "rotate(-3deg)" }}>
          <div style={{ display: "flex", fontSize: 96, fontWeight: 700, lineHeight: 1, letterSpacing: 2, textShadow: `6px 6px 0 ${RED}` }}>
            GOT A STEAM
          </div>
          <div style={{ display: "flex", fontSize: 128, fontWeight: 700, lineHeight: 1, letterSpacing: 2, textShadow: `8px 8px 0 ${RED}` }}>
            FAMILY YET?
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", position: "absolute", left: 64, top: 432 }}>
          <div style={{ display: "flex", background: RED, padding: "4px 18px 8px", fontSize: 38, fontWeight: 700, letterSpacing: 1, transform: "rotate(-2deg)" }}>
            FIND ONE. OR FIND OUT WHO’S SLACKING.
          </div>
          <div style={{ display: "flex", fontSize: 36, fontWeight: 700, color: BLUE, marginTop: 18, letterSpacing: 3 }}>
            FREE AT STEAMFT.COM
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", position: "absolute", right: 48, top: 60, width: 444 }}>
          <div style={{ display: "flex", fontSize: 34, fontWeight: 700, letterSpacing: 2, whiteSpace: "nowrap" }}>
            GAMES ADDED TO THE FAMILY
          </div>
          <div style={{ display: "flex", width: 444, height: 4, borderRadius: 2, marginTop: 10, background: "#25486E" }} />
        </div>

        <div style={{ display: "flex", position: "absolute", right: 48, bottom: 40, alignItems: "flex-end", gap: 12 }}>
          {SAMPLE_FAMILY.map(({ name, games }, i) => {
            const tone = barTone(i, count);
            const style = TONES[tone];
            const label = tone === "mvp" ? "MVP" : i === count - 1 ? "bro…" : null;
            const height = Math.max(BAR_MIN, Math.round((games / max) * BAR_MAX));
            return (
              <div key={name} style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 64 }}>
                {label ? (
                  <div style={{ display: "flex", fontSize: 30, fontWeight: 700, marginBottom: 4, color: style.name, letterSpacing: 1 }}>
                    {label}
                  </div>
                ) : null}
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "space-between",
                    width: 64,
                    height,
                    paddingTop: 4,
                    paddingBottom: 8,
                    fontSize: 28,
                    fontWeight: 700,
                    color: style.ink,
                    background: style.bar,
                  }}
                >
                  <div style={{ display: "flex" }}>{String(games)}</div>
                  <img
                    src={`data:image/jpeg;base64,${avatars[i].toString("base64")}`}
                    width={style.avatar}
                    height={style.avatar}
                    style={{ border: "2px solid #0B1320" }}
                  />
                </div>
                <div
                  style={{
                    display: "flex",
                    whiteSpace: "nowrap",
                    fontSize: 18,
                    marginTop: 8,
                    fontWeight: tone === "mid" ? 500 : 700,
                    color: style.name,
                  }}
                >
                  {name.length > 9 ? `${name.slice(0, 8)}…` : name}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Barlow Condensed", data: bold, weight: 700, style: "normal" },
        { name: "Barlow Condensed", data: medium, weight: 500, style: "normal" },
      ],
    },
  );
}
