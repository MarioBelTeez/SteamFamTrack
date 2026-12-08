import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";

export const alt =
  "SteamFT: who's slacking? See who adds games to your Steam Family and who never does";

export const size = {
  width: 1200,
  height: 630,
};

export const contentType = "image/png";

const RED = "#FF2D4A";
const BLUE = "#2AA8FF";
const GOLD = "#FFC83D";
const NAVY = "#0B1320";

type Mood = "happy" | "ok" | "meh" | "sleep";

// A made-up family: the joke is the last bar.
const CREW: { name: string; games: number; height: number; mood: Mood }[] = [
  { name: "Mario", games: 142, height: 282, mood: "happy" },
  { name: "Smoky", games: 118, height: 240, mood: "ok" },
  { name: "Noor", games: 96, height: 202, mood: "ok" },
  { name: "Leo", games: 71, height: 160, mood: "meh" },
  { name: "Mia", games: 54, height: 130, mood: "meh" },
  { name: "Kevin", games: 0, height: 10, mood: "sleep" },
];

const FACES: Record<Mood, string> = {
  happy: '<path d="M17 26q4-6 8 0M35 26q4-6 8 0M18 37q12 13 24 0"/>',
  ok: '<path d="M21 24v2M39 24v2M20 39q10 7 20 0"/>',
  meh: '<path d="M21 24v2M39 24v2M21 40h18"/>',
  sleep: '<path d="M15 27h11M34 27h11"/><circle cx="30" cy="42" r="4"/>',
};

function svg(width: number, height: number, body: string) {
  const markup = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none">${body}</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(markup).toString("base64")}`;
}

const CROSSHAIR = svg(
  100,
  100,
  `<g stroke="${RED}" stroke-width="9" stroke-linecap="round"><circle cx="50" cy="50" r="31"/><path d="M50 4v30M50 66v30M4 50h30M66 50h30"/></g><circle cx="50" cy="50" r="6" fill="${RED}"/>`,
);

const CROWN = svg(
  64,
  48,
  `<path d="M6 40 2 8l18 14L32 2l12 20 18-14-4 32z" fill="${GOLD}" stroke="${GOLD}" stroke-width="3" stroke-linejoin="round"/><rect x="6" y="42" width="52" height="6" rx="3" fill="${GOLD}"/>`,
);

function face(mood: Mood, color: string) {
  return svg(
    60,
    60,
    `<circle cx="30" cy="30" r="28" fill="${color}"/><g stroke="${NAVY}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${FACES[mood]}</g>`,
  );
}

/* eslint-disable @next/next/no-img-element, jsx-a11y/alt-text */

export default async function OpenGraphImage() {
  const root = process.cwd();
  const [mark, bold, medium] = await Promise.all([
    readFile(path.join(root, "src/app/apple-icon.png")),
    readFile(path.join(root, "assets/fonts/BarlowCondensed-Bold.ttf")),
    readFile(path.join(root, "assets/fonts/BarlowCondensed-Medium.ttf")),
  ]);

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

        <div style={{ display: "flex", flexDirection: "column", position: "absolute", left: 58, top: 154, transform: "rotate(-4deg)" }}>
          <div style={{ display: "flex", fontSize: 124, fontWeight: 700, lineHeight: 1, letterSpacing: 4, marginBottom: 2, textShadow: `7px 7px 0 ${RED}` }}>
            WHO’S
          </div>
          {/* A dotless i, with a crosshair where the dot goes */}
          <div style={{ display: "flex", fontSize: 172, fontWeight: 700, lineHeight: 1, textShadow: `9px 9px 0 ${RED}` }}>
            <div style={{ display: "flex" }}>slack</div>
            <div style={{ display: "flex", position: "relative" }}>
              <div style={{ display: "flex" }}>ı</div>
              <img src={CROSSHAIR} width={76} height={76} style={{ position: "absolute", top: -14, left: "50%", marginLeft: -38 }} />
            </div>
            <div style={{ display: "flex" }}>ng?</div>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", position: "absolute", left: 64, top: 492 }}>
          <div style={{ display: "flex", background: RED, padding: "4px 18px 8px", fontSize: 40, fontWeight: 700, letterSpacing: 1, transform: "rotate(-2deg)" }}>
            SOMEONE NEVER BUYS ANYTHING.
          </div>
          <div style={{ display: "flex", fontSize: 40, fontWeight: 700, color: BLUE, marginTop: 14, letterSpacing: 3 }}>
            FIND OUT WHO.
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", position: "absolute", right: 48, top: 60, width: 444 }}>
          <div style={{ display: "flex", fontSize: 34, fontWeight: 700, letterSpacing: 2, whiteSpace: "nowrap" }}>
            GAMES ADDED TO THE FAMILY
          </div>
          <div style={{ display: "flex", width: 444, height: 4, borderRadius: 2, marginTop: 10, background: "#25486E" }} />
        </div>

        <div style={{ display: "flex", position: "absolute", right: 48, bottom: 44, alignItems: "flex-end", gap: 12 }}>
          {CREW.map(({ name, games, height, mood }) => {
            const slacker = mood === "sleep";
            const top = name === CREW[0].name;
            return (
              <div key={name} style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 64 }}>
                {top ? <img src={CROWN} width={52} height={39} style={{ marginBottom: 4 }} /> : null}
                <img
                  src={face(mood, slacker ? RED : top ? GOLD : "#D6E6F7")}
                  width={56}
                  height={56}
                  style={{ marginBottom: 10, transform: slacker ? "rotate(-18deg)" : "rotate(0deg)" }}
                />
                <div
                  style={{
                    display: "flex",
                    justifyContent: "center",
                    width: 58,
                    height,
                    borderRadius: 12,
                    paddingTop: 10,
                    fontSize: 30,
                    fontWeight: 700,
                    color: NAVY,
                    background: slacker ? RED : "linear-gradient(180deg, #4FBBFF 0%, #1B6FB8 100%)",
                  }}
                >
                  {slacker ? "" : String(games)}
                </div>
                <div style={{ display: "flex", fontSize: 28, marginTop: 10, fontWeight: slacker ? 700 : 500, color: slacker ? RED : "#A9C1DC" }}>
                  {name}
                </div>
              </div>
            );
          })}
        </div>

        <div style={{ display: "flex", justifyContent: "center", position: "absolute", right: 48, top: 420, width: 64, whiteSpace: "nowrap", fontSize: 36, fontWeight: 700, color: RED, transform: "rotate(-9deg)" }}>
          bro…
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
