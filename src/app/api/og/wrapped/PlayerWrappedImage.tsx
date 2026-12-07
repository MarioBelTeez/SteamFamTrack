/* eslint-disable @next/next/no-img-element -- Satori (next/og) renders raw <img>, not next/image */
import {
  clampText,
  formatCardHours,
  formatCardMoney,
  monogram,
} from "@/lib/profile-card";
import { STEAM_REGIONS } from "@/lib/types";
import type { PlayerWrappedData, PlayerWrappedGame } from "@/lib/wrapped";

const C = {
  bg: "#090814",
  glass: "rgba(18, 16, 36, 0.82)",
  glassStrong: "rgba(24, 20, 48, 0.92)",
  glassSoft: "rgba(255, 255, 255, 0.05)",
  border: "rgba(255, 255, 255, 0.14)",
  violet: "#7C3AED",
  violetSoft: "#A78BFA",
  rose: "#F43F5E",
  cyan: "#38BDF8",
  emerald: "#34D399",
  amber: "#F59E0B",
  text: "#F8FAFC",
  muted: "#CBD5E1",
  dim: "#94A3B8",
};

const DISPLAY = "Bebas Neue";
const BODY = "Barlow Condensed";

export interface PlayerWrappedImageProps {
  data: PlayerWrappedData;
  avatar: string | null;
  art: Map<number, string | null>;
  format?: "landscape" | "story";
}

function GameArt({
  src,
  name,
  width,
  height,
  accent,
}: {
  src: string | null | undefined;
  name: string;
  width: number;
  height: number;
  accent: string;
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
          borderRadius: 6,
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
        borderRadius: 6,
        backgroundImage: `linear-gradient(135deg, rgba(124,58,237,0.35) 0%, rgba(244,63,94,0.35) 100%)`,
        border: `1px solid ${accent}`,
        color: C.text,
        fontFamily: DISPLAY,
        fontSize: Math.max(16, Math.round(height * 0.44)),
        letterSpacing: "0.06em",
      }}
    >
      {monogram(name)}
    </div>
  );
}

function GlassStat({
  label,
  value,
  sub,
  accent,
  large = false,
}: {
  label: string;
  value: string;
  sub: string;
  accent: string;
  large?: boolean;
}) {
  return (
    <div
      style={{
        flex: 1,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        backgroundColor: C.glass,
        border: `1px solid ${C.border}`,
        borderTop: `3px solid ${accent}`,
        borderRadius: 12,
        padding: large ? "18px 20px" : "12px 14px",
        gap: 4,
      }}
    >
      <div
        style={{
          display: "flex",
          fontSize: large ? 14 : 11,
          fontWeight: 700,
          letterSpacing: "0.14em",
          color: C.muted,
          textTransform: "uppercase",
        }}
      >
        {label}
      </div>
      <div
        style={{
          display: "flex",
          fontFamily: DISPLAY,
          fontSize: large ? 50 : 38,
          lineHeight: 0.96,
          color: C.text,
          letterSpacing: "0.02em",
        }}
      >
        {value}
      </div>
      <div
        style={{
          display: "flex",
          fontSize: large ? 15 : 12,
          fontWeight: 600,
          color: accent,
        }}
      >
        {sub}
      </div>
    </div>
  );
}

function GameRow({
  game,
  rank,
  artSrc,
  region,
  compact = false,
}: {
  game: PlayerWrappedGame;
  rank: number;
  artSrc: string | null | undefined;
  region: PlayerWrappedData["region"];
  compact?: boolean;
}) {
  const accent = rank === 1 ? C.rose : rank === 2 ? C.violetSoft : C.cyan;
  const thumbW = compact ? 74 : 96;
  const thumbH = compact ? 35 : 45;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: compact ? 10 : 14,
        backgroundColor: rank === 1 ? C.glassStrong : C.glassSoft,
        border: `1px solid ${rank === 1 ? "rgba(244,63,94,0.4)" : C.border}`,
        borderRadius: 10,
        padding: compact ? "7px 10px" : "10px 14px",
      }}
    >
      <div
        style={{
          width: compact ? 22 : 28,
          display: "flex",
          justifyContent: "center",
          fontFamily: DISPLAY,
          fontSize: compact ? 22 : 28,
          color: accent,
        }}
      >
        {String(rank).padStart(2, "0")}
      </div>
      <GameArt
        src={artSrc}
        name={game.name}
        width={thumbW}
        height={thumbH}
        accent={accent}
      />
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          gap: 2,
          overflow: "hidden",
        }}
      >
        <div
          style={{
            display: "flex",
            fontSize: compact ? 16 : 20,
            fontWeight: 700,
            color: C.text,
          }}
        >
          {clampText(game.name, compact ? 28 : 34)}
        </div>
        <div
          style={{
            display: "flex",
            gap: 8,
            fontSize: compact ? 12 : 14,
            fontWeight: 600,
            color: C.muted,
          }}
        >
          <span>{game.touchedInYear ? "BOOTED IN 2026" : "LIFETIME PICK"}</span>
          <span style={{ color: C.dim }}>•</span>
          <span>
            {game.isFree ? "FREE" : formatCardMoney(game.rawPrice, region)}
          </span>
        </div>
      </div>
      <div
        style={{
          display: "flex",
          fontFamily: DISPLAY,
          fontSize: compact ? 22 : 28,
          color: C.text,
        }}
      >
        {formatCardHours(game.playtimeHours)}
      </div>
    </div>
  );
}

export function PlayerWrappedImage({
  data,
  avatar,
  art,
  format = "landscape",
}: PlayerWrappedImageProps) {
  const regionInfo = STEAM_REGIONS[data.region] ?? STEAM_REGIONS.ma;
  const rarest = data.achievements?.rarestAchievement ?? null;
  const topGames = data.spotlightGames.slice(0, 5);
  const splitTotal = Math.max(
    1,
    data.valueSplit.activeYearValue +
      data.valueSplit.dormantPlayedValue +
      data.valueSplit.unplayedValue
  );
  const activeValPct = Math.round(
    (data.valueSplit.activeYearValue / splitTotal) * 100
  );
  const dormantValPct = Math.round(
    (data.valueSplit.dormantPlayedValue / splitTotal) * 100
  );
  const unplayedValPct = Math.max(0, 100 - activeValPct - dormantValPct);

  const bgGradient =
    "radial-gradient(circle at 12% 18%, rgba(124, 58, 237, 0.42) 0%, transparent 48%), radial-gradient(circle at 88% 82%, rgba(244, 63, 94, 0.36) 0%, transparent 50%), radial-gradient(circle at 75% 12%, rgba(56, 189, 248, 0.22) 0%, transparent 42%), linear-gradient(135deg, #090814 0%, #110C24 55%, #160A18 100%)";

  if (format === "story") {
    return (
      <div
        style={{
          width: 1080,
          height: 1920,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: C.bg,
          backgroundImage: bgGradient,
          color: C.text,
          fontFamily: BODY,
          padding: "56px 56px 48px",
          gap: 28,
        }}
      >
        {/* Top Brand Bar */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <div
              style={{
                display: "flex",
                padding: "6px 14px",
                borderRadius: 999,
                backgroundColor: C.rose,
                color: "#FFFFFF",
                fontFamily: DISPLAY,
                fontSize: 22,
                letterSpacing: "0.08em",
              }}
            >
              WRAPPED {data.year}
            </div>
            <div
              style={{
                display: "flex",
                fontSize: 18,
                fontWeight: 700,
                letterSpacing: "0.14em",
                color: C.muted,
              }}
            >
              STEAMFT.COM/WRAPPED
            </div>
          </div>
          <div
            style={{
              display: "flex",
              padding: "6px 14px",
              borderRadius: 999,
              border: `1px solid ${C.border}`,
              backgroundColor: C.glass,
              fontSize: 16,
              fontWeight: 700,
              letterSpacing: "0.1em",
              color: C.cyan,
            }}
          >
            {regionInfo.label}
          </div>
        </div>

        {/* Esports Collectible Identity Card */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            backgroundColor: C.glassStrong,
            border: `1px solid ${C.border}`,
            borderRadius: 20,
            padding: "32px",
            gap: 22,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
            {avatar ? (
              <img
                src={avatar}
                alt={data.personaName}
                width={128}
                height={128}
                style={{
                  width: 128,
                  height: 128,
                  borderRadius: 20,
                  border: `3px solid ${C.violetSoft}`,
                  objectFit: "cover",
                }}
              />
            ) : (
              <div
                style={{
                  width: 128,
                  height: 128,
                  borderRadius: 20,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: C.glass,
                  border: `3px solid ${C.violetSoft}`,
                  fontFamily: DISPLAY,
                  fontSize: 56,
                  color: C.text,
                }}
              >
                {monogram(data.personaName)}
              </div>
            )}
            <div
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                gap: 6,
              }}
            >
              <div
                style={{
                  display: "flex",
                  fontSize: 16,
                  fontWeight: 700,
                  letterSpacing: "0.14em",
                  color: C.violetSoft,
                }}
              >
                {data.steamLevel !== null ? `STEAM LEVEL ${data.steamLevel}` : "PLAYER EDITION"}
              </div>
              <div
                style={{
                  display: "flex",
                  fontFamily: DISPLAY,
                  fontSize: 64,
                  lineHeight: 0.95,
                  color: C.text,
                }}
              >
                {clampText(data.personaName, 20)}
              </div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    padding: "4px 12px",
                    borderRadius: 8,
                    backgroundColor: "rgba(124, 58, 237, 0.28)",
                    border: `1px solid ${C.violetSoft}`,
                    fontFamily: DISPLAY,
                    fontSize: 22,
                    letterSpacing: "0.06em",
                    color: C.text,
                  }}
                >
                  {data.archetype.title}
                </div>
              </div>
            </div>
          </div>
          <div
            style={{
              display: "flex",
              fontSize: 19,
              fontWeight: 600,
              color: C.muted,
            }}
          >
            {data.archetype.subtitle}
          </div>
        </div>

        {/* 2x2 Spotify-style Vibrant Glass Stats */}
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ display: "flex", gap: 16 }}>
            <GlassStat
              large
              label={`PLAYED IN ${data.year}`}
              value={data.hasLastPlayedData ? String(data.gamesTouchedInYear) : "HIDDEN"}
              sub={`of ${data.totalGames} owned games`}
              accent={C.rose}
            />
            <GlassStat
              large
              label="LIFETIME HOURS"
              value={formatCardHours(data.totalLifetimeHours)}
              sub={`${data.unplayedGames} unplayed backlog`}
              accent={C.cyan}
            />
          </div>
          <div style={{ display: "flex", gap: 16 }}>
            <GlassStat
              large
              label="LIBRARY VALUE"
              value={formatCardMoney(data.totalRawValue, data.region)}
              sub={`${formatCardMoney(data.shareableRawValue, data.region)} shareable`}
              accent={C.emerald}
            />
            <GlassStat
              large
              label={rarest ? "RAREST 2026 TROPHY" : "SHAREABLE POOL"}
              value={rarest ? `${rarest.globalPercent}%` : `${data.shareableGames}`}
              sub={
                rarest
                  ? clampText(rarest.name, 26)
                  : `of ${data.totalGames} titles eligible`
              }
              accent={C.amber}
            />
          </div>
        </div>

        {/* Top Games Stack */}
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            backgroundColor: C.glass,
            border: `1px solid ${C.border}`,
            borderRadius: 20,
            padding: "24px 26px",
            gap: 14,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <div
              style={{
                display: "flex",
                fontFamily: DISPLAY,
                fontSize: 28,
                letterSpacing: "0.06em",
                color: C.text,
              }}
            >
              {data.hasLastPlayedData ? `TOP ${data.year} ROTATION` : "TOP LIFETIME ROTATION"}
            </div>
            <div
              style={{
                display: "flex",
                fontSize: 15,
                fontWeight: 700,
                color: C.dim,
                letterSpacing: "0.1em",
              }}
            >
              LIFETIME HOURS
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {topGames.map((g, i) => (
              <GameRow
                key={g.appid}
                game={g}
                rank={i + 1}
                artSrc={art.get(g.appid)}
                region={data.region}
              />
            ))}
          </div>
        </div>

        {/* Footer / Family Banner */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            backgroundColor: C.glassStrong,
            border: `1px solid ${C.border}`,
            borderRadius: 16,
            padding: "18px 24px",
          }}
        >
          {data.familySpotlight ? (
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <div
                style={{
                  display: "flex",
                  padding: "4px 10px",
                  borderRadius: 6,
                  backgroundColor: "rgba(52, 211, 153, 0.18)",
                  border: `1px solid ${C.emerald}`,
                  fontSize: 14,
                  fontWeight: 700,
                  color: C.emerald,
                }}
              >
                FAMILY SQUAD
              </div>
              <div style={{ display: "flex", fontSize: 19, fontWeight: 700, color: C.text }}>
                {clampText(data.familySpotlight.familyName, 26)} ({data.familySpotlight.memberCount} members)
              </div>
            </div>
          ) : (
            <div style={{ display: "flex", fontSize: 18, fontWeight: 700, color: C.muted }}>
              TRACK YOUR STEAM FAMILY AT STEAMFT.COM
            </div>
          )}
          <div
            style={{
              display: "flex",
              fontFamily: DISPLAY,
              fontSize: 24,
              letterSpacing: "0.08em",
              color: C.violetSoft,
            }}
          >
            STEAMFT.COM/WRAPPED
          </div>
        </div>
      </div>
    );
  }

  // 16:9 Landscape (1200 x 675) — Hybrid A+C 2-Panel
  return (
    <div
      style={{
        width: 1200,
        height: 675,
        display: "flex",
        backgroundColor: C.bg,
        backgroundImage: bgGradient,
        color: C.text,
        fontFamily: BODY,
        padding: 28,
        gap: 22,
      }}
    >
      {/* Left Panel: Esports Collectible Card */}
      <div
        style={{
          width: 410,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: C.glassStrong,
          border: `1px solid ${C.border}`,
          borderRadius: 18,
          padding: "24px 24px 20px",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <div
              style={{
                display: "flex",
                padding: "4px 12px",
                borderRadius: 999,
                backgroundColor: C.rose,
                color: "#FFFFFF",
                fontFamily: DISPLAY,
                fontSize: 18,
                letterSpacing: "0.08em",
              }}
            >
              WRAPPED {data.year}
            </div>
            <div
              style={{
                display: "flex",
                fontSize: 13,
                fontWeight: 700,
                letterSpacing: "0.12em",
                color: C.cyan,
              }}
            >
              {regionInfo.label}
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            {avatar ? (
              <img
                src={avatar}
                alt={data.personaName}
                width={84}
                height={84}
                style={{
                  width: 84,
                  height: 84,
                  borderRadius: 14,
                  border: `2px solid ${C.violetSoft}`,
                  objectFit: "cover",
                }}
              />
            ) : (
              <div
                style={{
                  width: 84,
                  height: 84,
                  borderRadius: 14,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: C.glass,
                  border: `2px solid ${C.violetSoft}`,
                  fontFamily: DISPLAY,
                  fontSize: 38,
                  color: C.text,
                }}
              >
                {monogram(data.personaName)}
              </div>
            )}
            <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 4 }}>
              <div
                style={{
                  display: "flex",
                  fontSize: 12,
                  fontWeight: 700,
                  letterSpacing: "0.14em",
                  color: C.violetSoft,
                }}
              >
                {data.steamLevel !== null ? `STEAM LEVEL ${data.steamLevel}` : "PLAYER EDITION"}
              </div>
              <div
                style={{
                  display: "flex",
                  fontFamily: DISPLAY,
                  fontSize: 40,
                  lineHeight: 0.96,
                  color: C.text,
                }}
              >
                {clampText(data.personaName, 17)}
              </div>
            </div>
          </div>

          {/* Archetype Glass Block */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              backgroundColor: "rgba(124, 58, 237, 0.2)",
              border: `1px solid rgba(167, 139, 250, 0.45)`,
              borderRadius: 12,
              padding: "14px 16px",
              gap: 4,
            }}
          >
            <div
              style={{
                display: "flex",
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: "0.14em",
                color: C.violetSoft,
              }}
            >
              2026 ARCHETYPE
            </div>
            <div
              style={{
                display: "flex",
                fontFamily: DISPLAY,
                fontSize: 30,
                lineHeight: 1,
                color: C.text,
                letterSpacing: "0.04em",
              }}
            >
              {data.archetype.title}
            </div>
            <div
              style={{
                display: "flex",
                fontSize: 14,
                fontWeight: 500,
                color: C.muted,
                lineHeight: 1.25,
              }}
            >
              {clampText(data.archetype.subtitle, 80)}
            </div>
          </div>

          {/* Rarest Achievement or Family Spotlight */}
          {rarest ? (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                backgroundColor: "rgba(245, 158, 11, 0.14)",
                border: `1px solid rgba(245, 158, 11, 0.4)`,
                borderRadius: 12,
                padding: "12px 14px",
                gap: 3,
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: "0.14em",
                  color: C.amber,
                }}
              >
                <span>RAREST 2026 ACHIEVEMENT</span>
                <span>{rarest.globalPercent}% GLOBAL</span>
              </div>
              <div style={{ display: "flex", fontSize: 17, fontWeight: 700, color: C.text }}>
                {clampText(rarest.name, 34)}
              </div>
              <div style={{ display: "flex", fontSize: 13, fontWeight: 600, color: C.muted }}>
                {clampText(rarest.gameName, 36)}
              </div>
            </div>
          ) : data.familySpotlight ? (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                backgroundColor: "rgba(52, 211, 153, 0.12)",
                border: `1px solid rgba(52, 211, 153, 0.35)`,
                borderRadius: 12,
                padding: "12px 14px",
                gap: 3,
              }}
            >
              <div
                style={{
                  display: "flex",
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: "0.14em",
                  color: C.emerald,
                }}
              >
                STEAM FAMILY SQUAD
              </div>
              <div style={{ display: "flex", fontSize: 18, fontWeight: 700, color: C.text }}>
                {clampText(data.familySpotlight.familyName, 26)}
              </div>
              <div style={{ display: "flex", fontSize: 13, fontWeight: 600, color: C.muted }}>
                {data.familySpotlight.memberCount} members •{" "}
                {data.familySpotlight.uniqueFamilyGames} shared games
              </div>
            </div>
          ) : null}
        </div>

        {/* Left Footer Watermark */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderTop: `1px solid ${C.border}`,
            paddingTop: 12,
            fontSize: 13,
            fontWeight: 700,
            letterSpacing: "0.12em",
            color: C.dim,
          }}
        >
          <span>STEAMFT.COM/WRAPPED</span>
          <span style={{ color: C.muted }}>
            {data.achievements
              ? `${data.achievements.totalUnlockedInYear} TROPHIES IN ${data.year}`
              : "LIFETIME PLAYTIME"}
          </span>
        </div>
      </div>

      {/* Right Panel: Vibrant Stats + Top Games */}
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          gap: 16,
        }}
      >
        <div style={{ display: "flex", gap: 12 }}>
          <GlassStat
            label={`BOOTED IN ${data.year}`}
            value={data.hasLastPlayedData ? String(data.gamesTouchedInYear) : "HIDDEN"}
            sub={`of ${data.totalGames} games`}
            accent={C.rose}
          />
          <GlassStat
            label="LIFETIME HOURS"
            value={formatCardHours(data.totalLifetimeHours)}
            sub={`${data.unplayedGames} unplayed`}
            accent={C.cyan}
          />
          <GlassStat
            label="POOL VALUE"
            value={formatCardMoney(data.totalRawValue, data.region)}
            sub={`${formatCardMoney(data.shareableRawValue, data.region)} shareable`}
            accent={C.emerald}
          />
        </div>

        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            backgroundColor: C.glass,
            border: `1px solid ${C.border}`,
            borderRadius: 18,
            padding: "18px 20px",
            gap: 12,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <div
              style={{
                display: "flex",
                fontFamily: DISPLAY,
                fontSize: 24,
                letterSpacing: "0.06em",
                color: C.text,
              }}
            >
              {data.hasLastPlayedData ? `TOP ${data.year} ROTATION` : "TOP LIFETIME ROTATION"}
            </div>
            <div
              style={{
                display: "flex",
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: "0.12em",
                color: C.dim,
              }}
            >
              HOURS PLAYED
            </div>
          </div>
          <div
            style={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            {topGames.map((g, i) => (
              <GameRow
                key={g.appid}
                game={g}
                rank={i + 1}
                artSrc={art.get(g.appid)}
                region={data.region}
                compact
              />
            ))}
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 5,
              borderTop: `1px solid ${C.border}`,
              paddingTop: 10,
            }}
          >
            <div
              style={{
                display: "flex",
                width: "100%",
                height: 6,
                borderRadius: 999,
                overflow: "hidden",
                backgroundColor: "rgba(255,255,255,0.08)",
              }}
            >
              <div style={{ width: `${activeValPct}%`, height: "100%", backgroundColor: C.emerald }} />
              <div style={{ width: `${dormantValPct}%`, height: "100%", backgroundColor: C.violetSoft }} />
              <div style={{ width: `${unplayedValPct}%`, height: "100%", backgroundColor: C.rose }} />
            </div>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: "0.1em",
              }}
            >
              <span style={{ color: C.emerald }}>
                ACTIVE {data.year}: {formatCardMoney(data.valueSplit.activeYearValue, data.region)} ({activeValPct}%)
              </span>
              <span style={{ color: C.violetSoft }}>
                DORMANT: {formatCardMoney(data.valueSplit.dormantPlayedValue, data.region)} ({dormantValPct}%)
              </span>
              <span style={{ color: C.rose }}>
                UNPLAYED: {formatCardMoney(data.valueSplit.unplayedValue, data.region)} ({unplayedValPct}%)
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
