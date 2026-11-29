/* eslint-disable @next/next/no-img-element -- Satori (next/og) renders raw <img>, not next/image */
import type { SteamProfileFlexData, SteamProfileFlexGame } from "@/lib/steam";
import {
  clampText,
  formatCardHours,
  formatCardMoney,
  monogram,
  type ProfileCardView,
} from "@/lib/profile-card";
import { STEAM_REGIONS } from "@/lib/types";

const C = {
  bg: "#08060A",
  panel: "#110B0F",
  panelAlt: "#140D12",
  border: "#2D1F25",
  crimson: "#E8002D",
  blue: "#38BDF8",
  text: "#F4F4F5",
  muted: "#A1A1AA",
  dim: "#71717A",
};

const DISPLAY = "Bebas Neue";

export interface ProfileCardImageProps {
  profile: SteamProfileFlexData;
  view: ProfileCardView;
  avatar: string | null;
  art: Map<number, string | null>;
}

type Metric = "value" | "played";

function metricLabel(g: SteamProfileFlexGame, metric: Metric, profile: SteamProfileFlexData) {
  return metric === "value"
    ? formatCardMoney(g.rawPrice, profile.region)
    : formatCardHours(g.playtimeHours);
}

function secondaryLabel(g: SteamProfileFlexGame, metric: Metric, profile: SteamProfileFlexData) {
  return metric === "value"
    ? `${formatCardHours(g.playtimeHours)} played`
    : g.rawPrice > 0
      ? formatCardMoney(g.rawPrice, profile.region)
      : "Free";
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
        style={{ width, height, objectFit: "cover", border: `1px solid ${C.border}` }}
      />
    );
  }
  // Graceful fallback: branded monogram tile when Steam art couldn't be fetched.
  return (
    <div
      style={{
        width,
        height,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        backgroundImage: `linear-gradient(135deg, ${C.panelAlt} 0%, #24121A 100%)`,
        border: `1px solid ${accent}`,
        color: accent,
        fontFamily: DISPLAY,
        fontSize: Math.max(16, Math.round(height * 0.5)),
        fontWeight: 400,
        letterSpacing: "0.06em",
      }}
    >
      {monogram(name)}
    </div>
  );
}

function Header({ profile, view, avatar }: Omit<ProfileCardImageProps, "art">) {
  const regionCfg = STEAM_REGIONS[profile.region];
  const viewLabel =
    view === "value" ? "MOST VALUABLE" : view === "played" ? "MOST PLAYED" : "OVERVIEW";
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
        <div
          style={{
            width: 84,
            height: 84,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            border: `4px solid ${C.crimson}`,
            backgroundColor: C.panelAlt,
            fontFamily: DISPLAY,
            fontSize: 40,
            fontWeight: 400,
          }}
        >
          {avatar ? (
            <img src={avatar} alt="" width={76} height={76} style={{ width: 76, height: 76 }} />
          ) : (
            monogram(profile.personaName)
          )}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", gap: 10 }}>
            <div
              style={{
                display: "flex",
                backgroundColor: C.crimson,
                padding: "3px 10px",
                fontSize: 15,
                fontWeight: 700,
                letterSpacing: "0.18em",
              }}
            >
              STEAMFT PROFILE FLEX
            </div>
            {profile.steamLevel !== null && (
              <div
                style={{
                  display: "flex",
                  border: `1px solid ${C.crimson}`,
                  backgroundColor: "#1A0A10",
                  padding: "3px 10px",
                  fontSize: 15,
                  fontWeight: 700,
                  letterSpacing: "0.14em",
                }}
              >
                {`LVL ${profile.steamLevel}`}
              </div>
            )}
          </div>
          <div style={{ display: "flex", fontFamily: DISPLAY, fontSize: 60, fontWeight: 400, lineHeight: 1, letterSpacing: "0.02em" }}>
            {clampText(profile.personaName, 24)}
          </div>
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 8 }}>
        <div
          style={{
            display: "flex",
            fontSize: 17,
            fontWeight: 700,
            letterSpacing: "0.18em",
            color: view === "played" ? C.blue : C.crimson,
          }}
        >
          {`// ${viewLabel}`}
        </div>
        <div
          style={{
            display: "flex",
            border: "1px solid #3F2730",
            backgroundColor: C.panelAlt,
            padding: "4px 12px",
            fontSize: 15,
            fontWeight: 700,
            color: "#E4E4E7",
          }}
        >
          {`${regionCfg.code.toUpperCase()} · ${regionCfg.currency}`}
        </div>
      </div>
    </div>
  );
}

function StatsStrip({ profile }: { profile: SteamProfileFlexData }) {
  const stats = [
    { label: "CATALOG VALUE", value: formatCardMoney(profile.totalRawValue, profile.region), accent: true },
    { label: "SHAREABLE GAMES", value: `${profile.shareableGames} / ${profile.totalGames}`, accent: false },
    { label: "TOTAL PLAYTIME", value: formatCardHours(profile.totalPlaytimeHours), accent: false },
    { label: "AVG / GAME", value: formatCardMoney(profile.avgGameValue, profile.region), accent: false },
  ];
  return (
    <div style={{ display: "flex", gap: 14 }}>
      {stats.map((s) => (
        <div
          key={s.label}
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            gap: 4,
            padding: "10px 16px",
            backgroundColor: "#120C10",
            border: s.accent ? `2px solid ${C.crimson}` : `1px solid ${C.border}`,
          }}
        >
          <span style={{ fontSize: 15, fontWeight: 700, letterSpacing: "0.16em", color: C.muted }}>
            {s.label}
          </span>
          <span style={{ fontFamily: DISPLAY, fontSize: 38, fontWeight: 400, lineHeight: 1, color: s.accent ? C.crimson : "#FFFFFF" }}>
            {s.value}
          </span>
        </div>
      ))}
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return <div style={{ display: "flex", fontSize: 16, color: C.dim }}>{text}</div>;
}

function GameRow({
  game,
  rank,
  metric,
  profile,
  art,
  thumbW,
  thumbH,
  nameMax,
}: {
  game: SteamProfileFlexGame;
  rank: number;
  metric: Metric;
  profile: SteamProfileFlexData;
  art: Map<number, string | null>;
  thumbW: number;
  thumbH: number;
  nameMax: number;
}) {
  const accent = metric === "value" ? C.crimson : C.blue;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
      <div style={{ display: "flex", width: 28, fontFamily: DISPLAY, fontSize: 24, fontWeight: 400, color: C.dim }}>
        {String(rank).padStart(2, "0")}
      </div>
      <GameArt src={art.get(game.appid)} name={game.name} width={thumbW} height={thumbH} accent={accent} />
      <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: 2 }}>
        <span style={{ fontSize: 22, fontWeight: 600, color: C.text, lineHeight: 1.1 }}>{clampText(game.name, nameMax)}</span>
        <span style={{ fontSize: 16, fontWeight: 500, color: C.muted }}>{secondaryLabel(game, metric, profile)}</span>
      </div>
      <span style={{ fontFamily: DISPLAY, fontSize: 30, fontWeight: 400, color: accent }}>{metricLabel(game, metric, profile)}</span>
    </div>
  );
}

function ListPanel({
  title,
  games,
  metric,
  profile,
  art,
  empty,
}: {
  title: string;
  games: SteamProfileFlexGame[];
  metric: Metric;
  profile: SteamProfileFlexData;
  art: Map<number, string | null>;
  empty: string;
}) {
  return (
    <div
      style={{
        flex: 1,
        display: "flex",
        flexDirection: "column",
        gap: 8,
        padding: "12px 16px",
        backgroundColor: C.panel,
        border: `1px solid ${C.border}`,
      }}
    >
      <div
        style={{
          display: "flex",
          fontSize: 15,
          fontWeight: 700,
          letterSpacing: "0.16em",
          color: metric === "value" ? C.crimson : C.blue,
          borderBottom: `1px solid ${C.border}`,
          paddingBottom: 6,
        }}
      >
        {title}
      </div>
      {games.length === 0 ? (
        <EmptyState text={empty} />
      ) : (
        games.map((g, i) => (
          <GameRow key={g.appid} game={g} rank={i + 1} metric={metric} profile={profile} art={art} thumbW={118} thumbH={55} nameMax={24} />
        ))
      )}
    </div>
  );
}

/** "% of catalog value / playtime" meter for the #1 game in a spotlight view. */
function ShareMeter({
  hero,
  metric,
  profile,
  accent,
}: {
  hero: SteamProfileFlexGame;
  metric: Metric;
  profile: SteamProfileFlexData;
  accent: string;
}) {
  const part = metric === "value" ? hero.rawPrice : hero.playtimeHours;
  const total = metric === "value" ? profile.totalRawValue : profile.totalPlaytimeHours;
  const pct = total > 0 ? Math.min(100, (part / total) * 100) : 0;
  const pctLabel = pct >= 10 ? pct.toFixed(0) : pct.toFixed(1);
  return (
    <div style={{ marginTop: "auto", display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14, fontWeight: 700, letterSpacing: "0.14em", color: C.muted }}>
        <span>{metric === "value" ? "SHARE OF CATALOG VALUE" : "SHARE OF TOTAL PLAYTIME"}</span>
        <span style={{ color: accent }}>{`${pctLabel}%`}</span>
      </div>
      <div style={{ display: "flex", height: 8, width: "100%", backgroundColor: "#24161C" }}>
        <div style={{ display: "flex", height: 8, width: `${Math.max(pct, 1.5)}%`, backgroundColor: accent }} />
      </div>
    </div>
  );
}

function Spotlight({
  games,
  metric,
  profile,
  art,
}: {
  games: SteamProfileFlexGame[];
  metric: Metric;
  profile: SteamProfileFlexData;
  art: Map<number, string | null>;
}) {
  const accent = metric === "value" ? C.crimson : C.blue;
  const [hero, ...rest] = games;
  if (!hero) {
    return (
      <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", backgroundColor: C.panel, border: `1px solid ${C.border}` }}>
        <EmptyState text={metric === "value" ? "No paid games found" : "Playtime hidden or 0h"} />
      </div>
    );
  }
  return (
    <div style={{ flex: 1, display: "flex", gap: 16 }}>
      <div
        style={{
          width: 470,
          display: "flex",
          flexDirection: "column",
          backgroundColor: C.panel,
          border: `2px solid ${accent}`,
        }}
      >
        <GameArt src={art.get(hero.appid)} name={hero.name} width={466} height={218} accent={accent} />
        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 4, padding: "12px 16px 14px" }}>
          <span style={{ fontSize: 16, fontWeight: 700, letterSpacing: "0.18em", color: accent }}>
            {metric === "value" ? "#1 MOST VALUABLE" : "#1 MOST PLAYED"}
          </span>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontFamily: DISPLAY, fontSize: 38, fontWeight: 400, lineHeight: 1, color: "#FFFFFF" }}>{clampText(hero.name, 22)}</span>
            <span style={{ fontFamily: DISPLAY, fontSize: 42, fontWeight: 400, lineHeight: 1, color: accent }}>{metricLabel(hero, metric, profile)}</span>
          </div>
          <span style={{ fontSize: 17, fontWeight: 500, color: C.muted }}>{secondaryLabel(hero, metric, profile)}</span>
          <ShareMeter hero={hero} metric={metric} profile={profile} accent={accent} />
        </div>
      </div>
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-around",
          padding: "10px 16px",
          backgroundColor: C.panel,
          border: `1px solid ${C.border}`,
        }}
      >
        {rest.length === 0 ? (
          <EmptyState text="Only one qualifying game" />
        ) : (
          rest.map((g, i) => (
            <GameRow key={g.appid} game={g} rank={i + 2} metric={metric} profile={profile} art={art} thumbW={132} thumbH={62} nameMax={22} />
          ))
        )}
      </div>
    </div>
  );
}

function FooterWatermark() {
  return (
    <div
      style={{
        height: 46,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "0 40px",
        backgroundColor: "#0E080B",
        borderTop: `2px solid ${C.crimson}`,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <span style={{ fontFamily: DISPLAY, fontSize: 32, fontWeight: 400, letterSpacing: "0.08em", color: "#FFFFFF" }}>STEAMFT.COM</span>
        <span style={{ fontSize: 18, fontWeight: 500, color: C.muted }}>Free Steam Family tracker · contributions, fairness & library value</span>
      </div>
      <span style={{ fontSize: 16, fontWeight: 700, letterSpacing: "0.16em", color: C.crimson }}>BELTEEZ STUDIO</span>
    </div>
  );
}

export function ProfileCardImage({ profile, view, avatar, art }: ProfileCardImageProps) {
  const topValue = profile.topValueGames.slice(0, 5);
  const topPlayed = profile.topPlayedGames.slice(0, 5);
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
      <div style={{ position: "absolute", left: 0, top: 0, bottom: 46, width: 10, backgroundColor: C.crimson, display: "flex" }} />
      <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 14, padding: "26px 40px 16px 44px" }}>
        <Header profile={profile} view={view} avatar={avatar} />
        <StatsStrip profile={profile} />
        {view === "overview" ? (
          <div style={{ flex: 1, display: "flex", gap: 16 }}>
            <ListPanel title="TOP VALUABLE GAMES" games={topValue} metric="value" profile={profile} art={art} empty="No paid games found" />
            <ListPanel title="MOST PLAYED GAMES" games={topPlayed} metric="played" profile={profile} art={art} empty="Playtime hidden or 0h" />
          </div>
        ) : (
          <Spotlight games={view === "value" ? topValue : topPlayed} metric={view} profile={profile} art={art} />
        )}
      </div>
      <FooterWatermark />
    </div>
  );
}
