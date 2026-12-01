/* eslint-disable @next/next/no-img-element -- Satori (next/og) renders raw <img>, not next/image */
import {
  clampText,
  formatCardHours,
  formatCardMoney,
  monogram,
} from "@/lib/profile-card";
import { STEAM_REGIONS } from "@/lib/types";
import type { FamilyWrappedData, FamilyWrappedGame } from "@/lib/wrapped";

const C = {
  bg: "#08060B",
  panel: "#120B10",
  panelAlt: "#180F16",
  border: "#32202A",
  crimson: "#E8002D",
  amber: "#F59E0B",
  emerald: "#34D399",
  blue: "#38BDF8",
  text: "#F4F4F5",
  muted: "#A1A1AA",
  dim: "#71717A",
};

const DISPLAY = "Bebas Neue";

export interface FamilyWrappedImageProps {
  data: FamilyWrappedData;
  avatars: Array<string | null>;
  art: Map<number, string | null>;
}

function GameArt({
  src,
  name,
  width,
  height,
}: {
  src: string | null | undefined;
  name: string;
  width: number;
  height: number;
}) {
  if (src) {
    return (
      <img
        src={src}
        alt={name}
        width={width}
        height={height}
        style={{
          width,
          height,
          objectFit: "cover",
          border: `1px solid ${C.border}`,
        }}
      />
    );
  }
  return (
    <div
      style={{
        width,
        height,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        backgroundImage: `linear-gradient(135deg, ${C.panelAlt} 0%, #26121C 100%)`,
        border: `1px solid ${C.crimson}`,
        color: C.crimson,
        fontFamily: DISPLAY,
        fontSize: 28,
      }}
    >
      {monogram(name)}
    </div>
  );
}

function StatTile({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: string;
  sub: string;
  accent: string;
}) {
  return (
    <div
      style={{
        flex: 1,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        backgroundColor: C.panel,
        border: `1px solid ${C.border}`,
        borderTop: `3px solid ${accent}`,
        padding: "10px 16px",
      }}
    >
      <span
        style={{
          fontSize: 13,
          fontWeight: 700,
          letterSpacing: "0.16em",
          color: C.muted,
        }}
      >
        {label}
      </span>
      <span
        style={{
          fontFamily: DISPLAY,
          fontSize: 38,
          lineHeight: 1,
          color: "#FFFFFF",
          letterSpacing: "0.02em",
        }}
      >
        {value}
      </span>
      <span style={{ fontSize: 14, fontWeight: 500, color: C.dim }}>{sub}</span>
    </div>
  );
}

function SquadGameTile({
  game,
  rank,
  data,
  art,
}: {
  game: FamilyWrappedGame;
  rank: number;
  data: FamilyWrappedData;
  art: Map<number, string | null>;
}) {
  return (
    <div
      style={{
        flex: 1,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        backgroundColor: C.panelAlt,
        border: `1px solid ${C.border}`,
        padding: "12px 16px",
        gap: 14,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <span
          style={{
            fontFamily: DISPLAY,
            fontSize: 32,
            color: rank === 1 ? C.amber : C.crimson,
            width: 34,
          }}
        >
          {`0${rank}`}
        </span>
        <GameArt
          src={art.get(game.appid)}
          name={game.name}
          width={160}
          height={75}
        />
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <span
            style={{
              fontFamily: DISPLAY,
              fontSize: 28,
              lineHeight: 1.05,
              color: "#FFFFFF",
              letterSpacing: "0.02em",
            }}
          >
            {clampText(game.name, 22)}
          </span>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              fontSize: 14,
              color: C.muted,
            }}
          >
            {game.touchedInYearCount > 0 ? (
              <span style={{ color: C.amber, fontWeight: 700 }}>
                {`${game.touchedInYearCount}/${data.memberCount} played in ${data.year}`}
              </span>
            ) : (
              <span>{`${game.ownerCount} copies in pool`}</span>
            )}
          </div>
          <span style={{ fontSize: 14, color: C.dim }}>
            {`${formatCardHours(game.combinedLifetimeHours)} squad lifetime · ${
              game.rawPrice > 0
                ? formatCardMoney(game.rawPrice, data.region)
                : "Free"
            }`}
          </span>
        </div>
      </div>
    </div>
  );
}

export function FamilyWrappedImage({
  data,
  avatars,
  art,
}: FamilyWrappedImageProps) {
  const regionCfg = STEAM_REGIONS[data.region];
  const mvp = data.mvpContributor;
  const row1 = data.spotlightGames.slice(0, 2);
  const row2 = data.spotlightGames.slice(2, 4);

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        backgroundColor: C.bg,
        color: "#FFFFFF",
        fontFamily: "Barlow Condensed",
        position: "relative",
      }}
    >
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          bottom: 46,
          width: 10,
          backgroundColor: C.crimson,
          display: "flex",
        }}
      />

      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          gap: 14,
          padding: "24px 40px 14px 44px",
        }}
      >
        {/* Header */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div
                style={{
                  display: "flex",
                  backgroundColor: C.crimson,
                  padding: "3px 12px",
                  fontSize: 14,
                  fontWeight: 700,
                  letterSpacing: "0.18em",
                }}
              >
                {`STEAMFT // ${data.year} FAMILY WRAPPED`}
              </div>
              <div
                style={{
                  display: "flex",
                  border: `1px solid ${C.amber}`,
                  backgroundColor: "#241805",
                  color: C.amber,
                  padding: "3px 10px",
                  fontSize: 14,
                  fontWeight: 700,
                  letterSpacing: "0.14em",
                }}
              >
                {`${data.memberCount} ACTIVE MEMBERS · ${regionCfg.code.toUpperCase()}`}
              </div>
            </div>

            <div
              style={{
                display: "flex",
                fontFamily: DISPLAY,
                fontSize: 58,
                lineHeight: 1,
                letterSpacing: "0.02em",
              }}
            >
              {clampText(data.familyName, 26)}
            </div>
          </div>

          {/* Member Avatars Strip */}
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {data.memberAvatars.map((m, idx) => {
              const src = avatars[idx];
              return (
                <div
                  key={`${m.name}-${idx}`}
                  style={{
                    width: 62,
                    height: 62,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    border: `3px solid ${idx === 0 ? C.amber : C.crimson}`,
                    backgroundColor: C.panelAlt,
                    fontFamily: DISPLAY,
                    fontSize: 26,
                  }}
                >
                  {src ? (
                    <img
                      src={src}
                      alt=""
                      width={56}
                      height={56}
                      style={{ width: 56, height: 56 }}
                    />
                  ) : (
                    monogram(m.name)
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* 4-column Squad Stats */}
        <div style={{ display: "flex", gap: 14 }}>
          <StatTile
            label="SHARED FAMILY POOL"
            value={formatCardMoney(data.uniqueCatalogValue, data.region)}
            sub={`${data.uniqueCatalogGames} unique shareable games`}
            accent={C.crimson}
          />
          <StatTile
            label={`BOOTED IN ${data.year}`}
            value={
              data.hasLastPlayedData ? String(data.gamesTouchedInYear) : "—"
            }
            sub={
              data.hasLastPlayedData
                ? `unique titles played by the squad`
                : `last-played dates hidden`
            }
            accent={C.amber}
          />
          <StatTile
            label="SQUAD LIFETIME"
            value={formatCardHours(data.combinedLifetimeHours)}
            sub={`combined hours across ${data.memberCount} libraries`}
            accent={C.blue}
          />
          <StatTile
            label="THE SUGAR PARENT"
            value={mvp ? clampText(mvp.name, 13) : "—"}
            sub={
              mvp
                ? `${mvp.sharePercent}% share · ${formatCardMoney(mvp.totalRawValue, data.region)}`
                : "Top contributor"
            }
            accent={C.emerald}
          />
        </div>

        {/* Squad Rotation 2x2 */}
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            backgroundColor: C.panel,
            border: `1px solid ${C.border}`,
            padding: "14px 18px",
            gap: 12,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <span
              style={{
                fontSize: 13,
                fontWeight: 700,
                letterSpacing: "0.18em",
                color: C.muted,
              }}
            >
              {`SQUAD ${data.year} ROTATION & MOST PLAYED POOL GAMES`}
            </span>
            <span style={{ fontSize: 13, fontWeight: 600, color: C.dim }}>
              {`COMBINED COPIES VALUE: ${formatCardMoney(data.sumCopiesValue, data.region)}`}
            </span>
          </div>

          <div
            style={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              gap: 12,
            }}
          >
            <div style={{ flex: 1, display: "flex", gap: 14 }}>
              {row1.map((g, i) => (
                <SquadGameTile
                  key={g.appid}
                  game={g}
                  rank={i + 1}
                  data={data}
                  art={art}
                />
              ))}
            </div>
            {row2.length > 0 && (
              <div style={{ flex: 1, display: "flex", gap: 14 }}>
                {row2.map((g, i) => (
                  <SquadGameTile
                    key={g.appid}
                    game={g}
                    rank={i + 3}
                    data={data}
                    art={art}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Watermark Footer */}
      <div
        style={{
          height: 46,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 40px",
          backgroundColor: "#0E080C",
          borderTop: `2px solid ${C.crimson}`,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <span
            style={{
              fontFamily: DISPLAY,
              fontSize: 30,
              letterSpacing: "0.08em",
              color: "#FFFFFF",
            }}
          >
            STEAMFT.COM/WRAPPED
          </span>
          <span style={{ fontSize: 17, fontWeight: 500, color: C.muted }}>
            Free Steam Family tracker · 2026 Wrapped, contribution shares & fairness
          </span>
        </div>
        <span
          style={{
            fontSize: 15,
            fontWeight: 700,
            letterSpacing: "0.16em",
            color: C.crimson,
          }}
        >
          BELTEEZ STUDIO
        </span>
      </div>
    </div>
  );
}
