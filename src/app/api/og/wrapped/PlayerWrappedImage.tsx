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

export interface PlayerWrappedImageProps {
  data: PlayerWrappedData;
  avatar: string | null;
  art: Map<number, string | null>;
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
        border: `1px solid ${accent}`,
        color: accent,
        fontFamily: DISPLAY,
        fontSize: Math.max(16, Math.round(height * 0.45)),
        letterSpacing: "0.06em",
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
      <div
        style={{
          display: "flex",
          fontSize: 13,
          fontWeight: 700,
          letterSpacing: "0.16em",
          color: C.muted,
        }}
      >
        {label}
      </div>
      <div
        style={{
          display: "flex",
          fontFamily: DISPLAY,
          fontSize: 40,
          lineHeight: 1,
          color: "#FFFFFF",
          letterSpacing: "0.02em",
        }}
      >
        {value}
      </div>
      <div
        style={{
          display: "flex",
          fontSize: 14,
          fontWeight: 500,
          color: C.dim,
        }}
      >
        {sub}
      </div>
    </div>
  );
}

function HeroSpotlight({
  game,
  data,
  art,
}: {
  game: PlayerWrappedGame | undefined;
  data: PlayerWrappedData;
  art: Map<number, string | null>;
}) {
  if (!game) {
    return (
      <div
        style={{
          width: 430,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: C.panel,
          border: `1px solid ${C.border}`,
          color: C.dim,
          fontSize: 20,
        }}
      >
        No public games in library
      </div>
    );
  }

  return (
    <div
      style={{
        width: 430,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        backgroundColor: C.panel,
        border: `1px solid ${C.border}`,
        padding: "14px 16px",
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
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
              color: C.amber,
            }}
          >
            {game.touchedInYear
              ? `#1 ${data.year} SPOTLIGHT`
              : "#1 LIFETIME OBSESSION"}
          </span>
          <span
            style={{
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: "0.14em",
              padding: "2px 8px",
              backgroundColor: game.touchedInYear ? "#291B05" : "#1A0E14",
              border: `1px solid ${game.touchedInYear ? C.amber : C.crimson}`,
              color: game.touchedInYear ? C.amber : C.muted,
            }}
          >
            {game.touchedInYear ? `PLAYED IN ${data.year}` : "ALL-TIME TOP"}
          </span>
        </div>

        <GameArt
          src={art.get(game.appid)}
          name={game.name}
          width={396}
          height={176}
          accent={C.amber}
        />

        <div
          style={{
            display: "flex",
            fontFamily: DISPLAY,
            fontSize: 32,
            lineHeight: 1.02,
            color: "#FFFFFF",
            letterSpacing: "0.02em",
          }}
        >
          {clampText(game.name, 28)}
        </div>
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderTop: `1px solid ${C.border}`,
          paddingTop: 8,
        }}
      >
        <span
          style={{
            fontFamily: DISPLAY,
            fontSize: 26,
            color: C.amber,
            letterSpacing: "0.03em",
          }}
        >
          {`${formatCardHours(game.playtimeHours)} LIFETIME`}
        </span>
        <span style={{ fontSize: 15, fontWeight: 600, color: C.muted }}>
          {game.isFree
            ? "FREE TO PLAY"
            : formatCardMoney(game.rawPrice, data.region)}
        </span>
      </div>
    </div>
  );
}

export function PlayerWrappedImage({
  data,
  avatar,
  art,
}: PlayerWrappedImageProps) {
  const regionCfg = STEAM_REGIONS[data.region];
  const hero = data.spotlightGames[0];
  const runnersUp = data.spotlightGames.slice(1, 5);
  const unplayedPct =
    data.totalGames > 0
      ? Math.round((data.unplayedGames / data.totalGames) * 100)
      : 0;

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
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <div
              style={{
                width: 80,
                height: 80,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                border: `4px solid ${C.crimson}`,
                backgroundColor: C.panelAlt,
                fontFamily: DISPLAY,
                fontSize: 36,
              }}
            >
              {avatar ? (
                <img
                  src={avatar}
                  alt=""
                  width={72}
                  height={72}
                  style={{ width: 72, height: 72 }}
                />
              ) : (
                monogram(data.personaName)
              )}
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div
                  style={{
                    display: "flex",
                    backgroundColor: C.crimson,
                    padding: "2px 10px",
                    fontSize: 14,
                    fontWeight: 700,
                    letterSpacing: "0.18em",
                  }}
                >
                  {`STEAMFT // ${data.year} WRAPPED`}
                </div>
                {data.steamLevel !== null && (
                  <div
                    style={{
                      display: "flex",
                      border: `1px solid ${C.amber}`,
                      backgroundColor: "#241805",
                      color: C.amber,
                      padding: "2px 9px",
                      fontSize: 14,
                      fontWeight: 700,
                      letterSpacing: "0.14em",
                    }}
                  >
                    {`LVL ${data.steamLevel}`}
                  </div>
                )}
                <div
                  style={{
                    display: "flex",
                    border: `1px solid ${C.border}`,
                    backgroundColor: C.panel,
                    color: C.muted,
                    padding: "2px 9px",
                    fontSize: 13,
                    fontWeight: 600,
                    letterSpacing: "0.14em",
                  }}
                >
                  {regionCfg.code.toUpperCase()}
                </div>
              </div>

              <div
                style={{
                  display: "flex",
                  fontFamily: DISPLAY,
                  fontSize: 54,
                  lineHeight: 1,
                  letterSpacing: "0.02em",
                }}
              >
                {clampText(data.personaName, 22)}
              </div>
            </div>
          </div>

          {/* Right Archetype Callout */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-end",
              backgroundColor: C.panel,
              border: `1px solid ${C.amber}`,
              padding: "10px 18px",
              gap: 3,
            }}
          >
            <span
              style={{
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: "0.2em",
                color: C.amber,
              }}
            >
              {`${data.year} PLAYER ARCHETYPE`}
            </span>
            <span
              style={{
                fontFamily: DISPLAY,
                fontSize: 32,
                lineHeight: 1,
                color: "#FFFFFF",
                letterSpacing: "0.04em",
              }}
            >
              {data.archetype.title}
            </span>
            <span style={{ fontSize: 14, fontWeight: 500, color: C.muted }}>
              {clampText(data.archetype.subtitle, 46)}
            </span>
          </div>
        </div>

        {/* 4-column Honest Stats Strip */}
        <div style={{ display: "flex", gap: 14 }}>
          <StatTile
            label={`TOUCHED IN ${data.year}`}
            value={
              data.hasLastPlayedData ? String(data.gamesTouchedInYear) : "—"
            }
            sub={
              data.hasLastPlayedData
                ? `of ${data.totalGames} owned games booted`
                : `Steam last-played dates private`
            }
            accent={C.amber}
          />
          <StatTile
            label="SHAREABLE POOL"
            value={formatCardMoney(data.shareableRawValue, data.region)}
            sub={`${data.shareableGames} of ${data.totalGames} Family Share ready`}
            accent={C.crimson}
          />
          <StatTile
            label="LIFETIME HOURS"
            value={formatCardHours(data.totalLifetimeHours)}
            sub={`total across Steam library`}
            accent={C.blue}
          />
          {data.familySpotlight ? (
            <StatTile
              label="STEAM FAMILY"
              value={
                data.familySpotlight.playerSharePercent !== null
                  ? `${data.familySpotlight.playerSharePercent}% SHARE`
                  : `${data.familySpotlight.memberCount} MEMBERS`
              }
              sub={clampText(
                data.familySpotlight.uniqueFamilyGames > 0
                  ? `${data.familySpotlight.familyName} · ${data.familySpotlight.uniqueFamilyGames} games`
                  : `${data.familySpotlight.familyName} on SteamFT`,
                30
              )}
              accent={C.emerald}
            />
          ) : (
            <StatTile
              label="SEALED BACKLOG"
              value={`${data.unplayedGames}`}
              sub={`${unplayedPct}% of library at 0.0h`}
              accent={C.emerald}
            />
          )}
        </div>

        {/* Main Split: Hero #1 + Runners-Up */}
        <div style={{ flex: 1, display: "flex", gap: 16 }}>
          <HeroSpotlight game={hero} data={data} art={art} />

          <div
            style={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              backgroundColor: C.panel,
              border: `1px solid ${C.border}`,
              padding: "14px 18px",
              gap: 10,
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
                {data.hasLastPlayedData
                  ? `TOP ${data.year} ROTATION & HEAVY HITTERS`
                  : "TOP LIFETIME HEAVY HITTERS"}
              </span>
              {data.topValueGame && (
                <span style={{ fontSize: 13, fontWeight: 600, color: C.dim }}>
                  {`PRICIEST GEM: ${clampText(data.topValueGame.name, 18)} (${formatCardMoney(data.topValueGame.rawPrice, data.region)})`}
                </span>
              )}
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
              {runnersUp.length === 0 ? (
                <div
                  style={{
                    flex: 1,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: C.dim,
                    fontSize: 18,
                  }}
                >
                  Add more public Steam games to fill your rotation
                </div>
              ) : (
                runnersUp.map((g, idx) => (
                  <div
                    key={g.appid}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      backgroundColor: C.panelAlt,
                      border: `1px solid ${C.border}`,
                      padding: "6px 12px",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                      }}
                    >
                      <span
                        style={{
                          fontFamily: DISPLAY,
                          fontSize: 24,
                          color: C.crimson,
                          width: 30,
                        }}
                      >
                        {`0${idx + 2}`}
                      </span>
                      <GameArt
                        src={art.get(g.appid)}
                        name={g.name}
                        width={114}
                        height={53}
                        accent={C.crimson}
                      />
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: 2,
                        }}
                      >
                        <span
                          style={{
                            fontSize: 20,
                            fontWeight: 700,
                            color: "#FFFFFF",
                          }}
                        >
                          {clampText(g.name, 28)}
                        </span>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            fontSize: 13,
                            color: C.muted,
                          }}
                        >
                          <span>
                            {g.touchedInYear
                              ? `Played in ${data.year}`
                              : "All-time favorite"}
                          </span>
                          <span>·</span>
                          <span>
                            {g.familySharingExcluded
                              ? "No Family Share"
                              : "Family Share"}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "flex-end",
                      }}
                    >
                      <span
                        style={{
                          fontFamily: DISPLAY,
                          fontSize: 24,
                          color: "#FFFFFF",
                        }}
                      >
                        {formatCardHours(g.playtimeHours)}
                      </span>
                      <span style={{ fontSize: 12, color: C.dim }}>
                        {g.isFree
                          ? "Free"
                          : formatCardMoney(g.rawPrice, data.region)}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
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
            Free 2026 Steam & Family Wrapped · library value, sharing & fairness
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
