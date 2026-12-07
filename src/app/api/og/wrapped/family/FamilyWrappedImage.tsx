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

export interface FamilyWrappedImageProps {
  data: FamilyWrappedData;
  avatars: Array<string | null>;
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

function FamilyGameRow({
  game,
  rank,
  artSrc,
  region,
  compact = false,
}: {
  game: FamilyWrappedGame;
  rank: number;
  artSrc: string | null | undefined;
  region: FamilyWrappedData["region"];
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
          <span>
            {game.touchedInYearCount >= 2
              ? `${game.touchedInYearCount} SQUAD PLAYED IN 2026`
              : game.touchedInYearCount === 1
                ? "BOOTED IN 2026"
                : `${game.ownerCount} OWNERS`}
          </span>
          <span style={{ color: C.dim }}>•</span>
          <span>{formatCardMoney(game.rawPrice, region)}</span>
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
        {formatCardHours(game.combinedLifetimeHours)}
      </div>
    </div>
  );
}

export function FamilyWrappedImage({
  data,
  avatars,
  art,
  format = "landscape",
}: FamilyWrappedImageProps) {
  const regionInfo = STEAM_REGIONS[data.region] ?? STEAM_REGIONS.ma;
  const topGames = data.spotlightGames.slice(0, format === "story" ? 5 : 4);
  const mvp = data.mvpContributor;
  const rarest = data.achievements?.rarestAchievement ?? null;

  const bgGradient =
    "radial-gradient(circle at 12% 18%, rgba(124, 58, 237, 0.42) 0%, transparent 48%), radial-gradient(circle at 88% 82%, rgba(244, 63, 94, 0.36) 0%, transparent 50%), radial-gradient(circle at 75% 12%, rgba(52, 211, 153, 0.22) 0%, transparent 42%), linear-gradient(135deg, #090814 0%, #110C24 55%, #160A18 100%)";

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
          gap: 26,
        }}
      >
        {/* Top Bar */}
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
              FAMILY WRAPPED {data.year}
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

        {/* Squad Collectible Card */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            backgroundColor: C.glassStrong,
            border: `1px solid ${C.border}`,
            borderRadius: 20,
            padding: "32px",
            gap: 20,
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
            {data.memberCount} ACTIVE SQUAD MEMBERS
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
            {clampText(data.familyName, 22)}
          </div>
          <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
            {data.memberAvatars.slice(0, 6).map((m, i) => {
              const av = avatars[i];
              return av ? (
                <img
                  key={m.name + i}
                  src={av}
                  alt={m.name}
                  width={68}
                  height={68}
                  style={{
                    width: 68,
                    height: 68,
                    borderRadius: 14,
                    border: `2px solid ${C.violetSoft}`,
                    objectFit: "cover",
                  }}
                />
              ) : (
                <div
                  key={m.name + i}
                  style={{
                    width: 68,
                    height: 68,
                    borderRadius: 14,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: C.glass,
                    border: `2px solid ${C.violetSoft}`,
                    fontFamily: DISPLAY,
                    fontSize: 28,
                  }}
                >
                  {monogram(m.name)}
                </div>
              );
            })}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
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
            <div style={{ display: "flex", fontSize: 17, fontWeight: 600, color: C.muted }}>
              {clampText(data.archetype.subtitle, 48)}
            </div>
          </div>
          {mvp && (
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                backgroundColor: "rgba(245, 158, 11, 0.14)",
                border: `1px solid rgba(245, 158, 11, 0.4)`,
                borderRadius: 12,
                padding: "14px 18px",
              }}
            >
              <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <div
                  style={{
                    display: "flex",
                    fontSize: 13,
                    fontWeight: 700,
                    letterSpacing: "0.14em",
                    color: C.amber,
                  }}
                >
                  SQUAD MVP CONTRIBUTOR
                </div>
                <div style={{ display: "flex", fontSize: 24, fontWeight: 700, color: C.text }}>
                  {clampText(mvp.name, 22)}
                </div>
              </div>
              <div
                style={{
                  display: "flex",
                  fontFamily: DISPLAY,
                  fontSize: 38,
                  color: C.amber,
                }}
              >
                {mvp.sharePercent}% POOL
              </div>
            </div>
          )}
        </div>

        {/* 2x2 Glass Stats */}
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ display: "flex", gap: 16 }}>
            <GlassStat
              large
              label="SHARED CATALOG"
              value={String(data.uniqueCatalogGames)}
              sub="unique shareable games"
              accent={C.rose}
            />
            <GlassStat
              large
              label="CATALOG VALUE"
              value={formatCardMoney(data.uniqueCatalogValue, data.region)}
              sub={`${formatCardMoney(data.overlapValue, data.region)} overlap saved`}
              accent={C.emerald}
            />
          </div>
          <div style={{ display: "flex", gap: 16 }}>
            <GlassStat
              large
              label={`BOOTED IN ${data.year}`}
              value={data.hasLastPlayedData ? String(data.gamesTouchedInYear) : "HIDDEN"}
              sub={
                data.sharedObsessionsCount > 0
                  ? `${data.sharedObsessionsCount} co-played by 2+ members`
                  : "unique titles played"
              }
              accent={C.violetSoft}
            />
            <GlassStat
              large
              label={rarest ? "RAREST 2026 TROPHY" : "SQUAD HOURS"}
              value={
                rarest
                  ? `${rarest.globalPercent}%`
                  : formatCardHours(data.combinedLifetimeHours)
              }
              sub={
                rarest
                  ? `${clampText(rarest.unlockedBy, 12)}: ${clampText(rarest.name, 18)}`
                  : "combined lifetime"
              }
              accent={rarest ? C.amber : C.cyan}
            />
          </div>
        </div>

        {/* Top Family Games */}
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
              SQUAD TOP ROTATION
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
              COMBINED HOURS
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {topGames.map((g, i) => (
              <FamilyGameRow
                key={g.appid}
                game={g}
                rank={i + 1}
                artSrc={art.get(g.appid)}
                region={data.region}
              />
            ))}
          </div>
        </div>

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
          <div style={{ display: "flex", fontSize: 18, fontWeight: 700, color: C.muted }}>
            STEAM FAMILY TRACKER
          </div>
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
      {/* Left Panel: Squad Collectible */}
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
              FAMILY WRAPPED {data.year}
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

          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: "0.14em",
                color: C.violetSoft,
              }}
            >
              <span>{data.memberCount} ACTIVE MEMBERS</span>
              <span style={{ color: C.emerald }}>{data.archetype.title}</span>
            </div>
            <div
              style={{
                display: "flex",
                fontFamily: DISPLAY,
                fontSize: 42,
                lineHeight: 0.96,
                color: C.text,
              }}
            >
              {clampText(data.familyName, 19)}
            </div>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {data.memberAvatars.slice(0, 6).map((m, i) => {
              const av = avatars[i];
              return av ? (
                <img
                  key={m.name + i}
                  src={av}
                  alt={m.name}
                  width={50}
                  height={50}
                  style={{
                    width: 50,
                    height: 50,
                    borderRadius: 10,
                    border: `2px solid ${C.violetSoft}`,
                    objectFit: "cover",
                  }}
                />
              ) : (
                <div
                  key={m.name + i}
                  style={{
                    width: 50,
                    height: 50,
                    borderRadius: 10,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: C.glass,
                    border: `2px solid ${C.violetSoft}`,
                    fontFamily: DISPLAY,
                    fontSize: 20,
                  }}
                >
                  {monogram(m.name)}
                </div>
              );
            })}
          </div>

          {mvp && (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                backgroundColor: "rgba(245, 158, 11, 0.14)",
                border: `1px solid rgba(245, 158, 11, 0.4)`,
                borderRadius: 12,
                padding: "14px 16px",
                gap: 4,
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
                <span>SQUAD MVP CONTRIBUTOR</span>
                <span>{mvp.sharePercent}% OF POOL</span>
              </div>
              <div
                style={{
                  display: "flex",
                  fontFamily: DISPLAY,
                  fontSize: 30,
                  color: C.text,
                  lineHeight: 1,
                }}
              >
                {clampText(mvp.name, 20)}
              </div>
              <div style={{ display: "flex", fontSize: 13, fontWeight: 600, color: C.muted }}>
                {mvp.exclusiveGames} exclusive games •{" "}
                {formatCardMoney(mvp.totalRawValue, data.region)} value
              </div>
            </div>
          )}
        </div>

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
          <span style={{ color: rarest ? C.amber : C.emerald }}>
            {rarest
              ? `RAREST: ${rarest.globalPercent}% (${clampText(rarest.unlockedBy, 12)})`
              : `${formatCardMoney(data.overlapValue, data.region)} SAVED`}
          </span>
        </div>
      </div>

      {/* Right Panel: Squad Stats + Top Games */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 16 }}>
        <div style={{ display: "flex", gap: 12 }}>
          <GlassStat
            label="SHARED POOL"
            value={String(data.uniqueCatalogGames)}
            sub="unique games"
            accent={C.rose}
          />
          <GlassStat
            label="POOL VALUE"
            value={formatCardMoney(data.uniqueCatalogValue, data.region)}
            sub={`${formatCardMoney(data.overlapValue, data.region)} overlap`}
            accent={C.emerald}
          />
          <GlassStat
            label="SQUAD HOURS"
            value={formatCardHours(data.combinedLifetimeHours)}
            sub={
              data.hasLastPlayedData
                ? `${data.gamesTouchedInYear} booted in ${data.year}`
                : "combined lifetime"
            }
            accent={C.cyan}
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
              SQUAD TOP ROTATION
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
              COMBINED HOURS
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
            {topGames.map((g, i) => (
              <FamilyGameRow
                key={g.appid}
                game={g}
                rank={i + 1}
                artSrc={art.get(g.appid)}
                region={data.region}
                compact
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
