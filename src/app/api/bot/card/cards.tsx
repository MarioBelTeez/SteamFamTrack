/* eslint-disable @next/next/no-img-element, jsx-a11y/alt-text */
import type { CSSProperties, ReactElement, ReactNode } from "react";
import {
  fitTitle,
  sliceWidths,
  type BotCard,
  type GameCard,
  type KosCard,
  type ProfileCard,
  type RowsCard,
  type SwapCard,
  type WallCard,
} from "@/lib/bot-cards";
import { monogram } from "@/lib/profile-card";

export const WIDTH = 1200;
export const HEIGHT = 675;

export const RED = "#e50000";
export const DARK = "#08060a";
const GREY = "#2a252d";
const SIDE = 42;
const INNER = WIDTH - SIDE * 2;
/** How far a cut leans. */
const LEAN = 26;

export interface Pictures {
  /** By address, or by appid for a game. */
  art: Map<string | number, string>;
  /** By the emblem they belong to. */
  emblems: Map<unknown, string>;
}

/** Where a game's box picture is kept: its wide one has the plain appid. */
export const coverKey = (appid: number) => `cover ${appid}`;

/** A hard dark shadow, so letters read on any picture. */
export const edge = (px: number) => `${px}px ${px}px 0 ${DARK}`;

export const poly = (...points: Array<[number, number]>) =>
  `polygon(${points.map(([x, y]) => `${x}px ${y}px`).join(", ")})`;

export function At({ children, ...style }: CSSProperties & { children?: ReactNode }) {
  return <div style={{ position: "absolute", display: "flex", ...style }}>{children}</div>;
}

/** A shape with a slanted side. The renderer cuts what is inside, never the shape's own colour. */
export function Cut({
  shape,
  color,
  children,
  ...place
}: { shape: string; color?: string; children?: ReactNode; width: number; height: number } & CSSProperties) {
  return (
    <At {...place} clipPath={shape} overflow="hidden">
      <At left={0} top={0} width={place.width} height={place.height} backgroundColor={color ?? "transparent"}>
        {children}
      </At>
    </At>
  );
}

export const display = (fontSize: number): CSSProperties => ({
  fontFamily: "Bebas Neue",
  fontSize,
  lineHeight: 1,
  whiteSpace: "pre",
});

function Frame({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        position: "relative",
        display: "flex",
        width: WIDTH,
        height: HEIGHT,
        overflow: "hidden",
        backgroundColor: DARK,
        color: "#fff",
        fontFamily: "Barlow Condensed",
        fontWeight: 700,
      }}
    >
      {children}
    </div>
  );
}

export function Picture({
  src,
  name = "",
  width,
  height,
  focus = "50% 35%",
  ...style
}: {
  src?: string;
  /** For the letters when there is no picture. */
  name?: string;
  width: number;
  height: number;
  focus?: string;
} & CSSProperties) {
  if (src) {
    return (
      <img
        src={src}
        width={width}
        height={height}
        style={{ width, height, objectFit: "cover", objectPosition: focus, flexShrink: 0, ...style }}
      />
    );
  }
  return (
    <div
      style={{
        ...display(Math.min(width, height) * 0.5),
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        width,
        height,
        flexShrink: 0,
        backgroundColor: GREY,
        ...style,
      }}
    >
      {name ? monogram(name) : ""}
    </div>
  );
}

function BigEmblem({ src, height, top }: { src: string; height: number; top: number }) {
  const width = Math.round((height * 292) / 306);
  return (
    <At left={WIDTH - SIDE - width} top={top} width={width} height={height}>
      <img src={src} width={width} height={height} />
    </At>
  );
}

/** The leaning title, with the family's emblem next to it. */
function Title({ text, emblem }: { text: string; emblem?: string }) {
  const room = INNER - (emblem ? 170 : 0);
  const size = fitTitle(text, room, 116);
  return (
    <>
      <At left={SIDE} top={92 - size / 2} transform="rotate(-2deg)" transformOrigin="0% 50%" {...display(size)}>
        {text}
      </At>
      {emblem && <BigEmblem src={emblem} height={158} top={8} />}
    </>
  );
}

function Wall({ card, pictures }: { card: WallCard; pictures: Pictures }) {
  const people = card.people.slice(0, 6);
  const widths = sliceWidths(
    people.map((p) => p.weight),
    INNER
  );
  const top = 178;
  const height = card.foot ? 320 : 390;
  const last = people.length - 1;
  return (
    <Frame>
      <Title text={card.title} emblem={pictures.emblems.get(card.emblem)} />
      {people.map((p, i) => {
        const left = SIDE + widths.slice(0, i).reduce((sum, w) => sum + w, 0);
        const from = i === 0 ? 0 : -LEAN / 2 + 3;
        const width = widths[i] - from + (i === last ? 0 : LEAN / 2 - 3);
        const cut = poly([i === 0 ? 0 : LEAN, 0], [width, 0], [width - (i === last ? 0 : LEAN), height], [0, height]);
        const src = pictures.art.get(p.avatarUrl);
        // Fits the slice whatever the currency: long amounts get smaller.
        const size = fitTitle(p.label, widths[i] - 14, i === 0 ? 132 : 66);
        return (
          <div key={i} style={{ position: "absolute", display: "flex", left, top, width: widths[i], height: height + 70 }}>
            <Cut left={from} top={0} width={width} height={height} shape={cut}>
              <Picture src={src} name={p.name} width={width} height={height} />
            </Cut>
            <At
              left={i === 0 ? 12 : 4}
              top={height - size * 0.72}
              transform="rotate(-3deg)"
              transformOrigin="0% 100%"
              textShadow={edge(5)}
              {...display(size)}
            >
              {p.label}
            </At>
            <div
              style={{
                position: "absolute",
                left: i === 0 ? 0 : 4,
                top: height + 24,
                width: widths[i] - 12,
                fontSize: Math.max(19, Math.min(29, (widths[i] - 12) / (Math.max(1, [...p.name].length) * 0.46))),
                lineHeight: 1.1,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {p.name}
            </div>
          </div>
        );
      })}
      {card.foot && (
        <At left={SIDE} bottom={14} {...display(fitTitle(card.foot, INNER, 56))}>
          {card.foot}
        </At>
      )}
    </Frame>
  );
}

function Rows({ card, pictures }: { card: RowsCard; pictures: Pictures }) {
  const rows = card.rows.slice(0, 6);
  const top = card.top ? 324 : 170;
  const bottom = card.foot ? 78 : 30;
  const gap = 12;
  const height = Math.min(118, (HEIGHT - top - bottom - gap * (rows.length - 1)) / Math.max(1, rows.length));
  const topEmblem = card.top && pictures.emblems.get(card.top.emblem);
  // Alone on the board: the game fills the picture.
  const art = rows.length > 0 ? 390 : HEIGHT;
  const ranked = rows.some((r) => r.rank);
  const left = ranked ? SIDE + 62 : SIDE;
  const text = Math.min(38, height * 0.34);
  return (
    <Frame>
      {card.top && (
        <>
          <At left={0} top={0} width={WIDTH} height={art}>
            <Picture src={pictures.art.get(card.top.art ?? "")} width={WIDTH} height={art} focus="50% 30%" />
          </At>
          <At
            left={0}
            top={0}
            width={WIDTH}
            height={art + 2}
            backgroundImage={`linear-gradient(0deg, ${DARK} 8%, rgba(8,6,10,0) 75%)`}
          />
          <At
            left={0}
            top={0}
            width={900}
            height={art + 2}
            backgroundImage="linear-gradient(90deg, rgba(8,6,10,0.72), rgba(8,6,10,0))"
          />
          <At left={SIDE + 2} top={38} fontSize={50} lineHeight={1.1} textShadow={edge(3)}>
            {card.top.line}
          </At>
          <At
            left={SIDE}
            top={108}
            transform="rotate(-3deg)"
            transformOrigin="0% 50%"
            textShadow={edge(5)}
            {...display(fitTitle(card.top.big, 820, 180))}
          >
            {card.top.big}
          </At>
          {topEmblem && <BigEmblem src={topEmblem} height={270} top={26} />}
        </>
      )}
      {!card.top && card.title && <Title text={card.title} emblem={pictures.emblems.get(card.emblem)} />}
      {rows.map((r, i) => {
        const full = WIDTH - SIDE - left;
        const width = Math.round(full * (0.62 + 0.38 * Math.min(1, Math.max(0, r.size ?? 1))));
        const y = top + i * (height + gap);
        const face = r.face ? pictures.art.get(r.face) : undefined;
        const emblem = pictures.emblems.get(r.emblem);
        const back = pictures.art.get(r.art ?? r.appid ?? "");
        return (
          <div key={i} style={{ position: "absolute", display: "flex", left: 0, top: y, width: WIDTH, height }}>
            {r.rank && (
              <At left={SIDE} top={0} height={height} alignItems="center" {...display(Math.min(72, height * 0.8))}>
                {r.rank}
              </At>
            )}
            <Cut
              left={left}
              top={0}
              width={width}
              height={height}
              color={GREY}
              shape={poly([0, 0], [width, 0], [width - LEAN, height], [0, height])}
            >
              {back && (
                <At left={0} top={0} width={width} height={height}>
                  <Picture
                    src={back}
                    width={width}
                    height={height}
                    {...(r.done ? { filter: "grayscale(1)", opacity: 0.6 } : {})}
                  />
                </At>
              )}
              <At
                left={0}
                top={0}
                width={width}
                height={height}
                backgroundImage={
                  r.mine
                    ? "linear-gradient(90deg, rgb(229,0,0) 35%, rgba(229,0,0,0.25))"
                    : "linear-gradient(90deg, rgba(8,6,10,0.94) 25%, rgba(8,6,10,0.35))"
                }
              />
              <At
                left={0}
                top={0}
                width={width}
                height={height}
                alignItems="center"
                paddingLeft={16}
                paddingRight={LEAN + 26}
                justifyContent="space-between"
              >
                <div style={{ display: "flex", alignItems: "center", flexShrink: 1, minWidth: 0 }}>
                  {emblem ? (
                    <img
                      src={emblem}
                      width={Math.round((height - 14) / 1.08)}
                      height={height - 14}
                      style={{ width: Math.round((height - 14) / 1.08), height: height - 14, marginRight: 18 }}
                    />
                  ) : r.face ? (
                    <Picture
                      src={face}
                      name={r.name}
                      width={height - 24}
                      height={height - 24}
                      marginRight={18}
                      {...(r.done ? { filter: "grayscale(1)" } : {})}
                    />
                  ) : null}
                  <div style={{ display: "flex", flexDirection: "column", minWidth: 0, maxWidth: width - 330 - height }}>
                    {[r.name, r.line].map(
                      (line, k) =>
                        line && (
                          <div
                            key={k}
                            style={{
                              fontSize: r.line ? text : Math.max(text, Math.min(42, height * 0.5)),
                              lineHeight: 1.15,
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                              color: k ? "#e4dee6" : "#fff",
                            }}
                          >
                            {line}
                          </div>
                        )
                    )}
                  </div>
                </div>
                <div
                  style={{
                    ...display(fitTitle(r.value, 270, Math.min(64, height * 0.72))),
                    display: "flex",
                    flexShrink: 0,
                    textShadow: edge(3),
                    ...(r.done ? { transform: "rotate(-6deg)", border: "5px solid #fff", padding: "8px 14px 2px" } : {}),
                  }}
                >
                  {r.value}
                </div>
              </At>
            </Cut>
          </div>
        );
      })}
      {card.foot && (
        <At right={SIDE} bottom={16} {...display(52)}>
          {card.foot}
        </At>
      )}
    </Frame>
  );
}

/** The dial of the scope: 72 fine marks, every sixth one longer, none under the spikes. */
const DIAL = Array.from({ length: 72 }, (_, i) => i)
  .filter((i) => i % 18 !== 0)
  .map((i) => {
    const a = (i * Math.PI) / 36;
    const at = (r: number) => `${(82 + r * Math.cos(a)).toFixed(1)} ${(82 + r * Math.sin(a)).toFixed(1)}`;
    return `M${at(61)}L${at(i % 6 === 0 ? 56 : 59)}`;
  })
  .join("");

/** The rifle scope from the site's board, on the face of whoever buys next. */
function Kos({ card, pictures }: { card: KosCard; pictures: Pictures }) {
  const src = pictures.art.get(card.avatarUrl);
  const ring = 560;
  const x = 636;
  const y = (HEIGHT - ring) / 2;
  const name = fitTitle(card.name, 590, 150);
  const gap = fitTitle(card.gap, 500, 104);
  return (
    <Frame>
      <At left={x - 140} top={-80} width={840} height={840}>
        <Picture src={src} name={card.name} width={840} height={840} focus="50% 50%" filter="grayscale(1)" opacity={0.28} />
      </At>
      <At
        left={x - 140}
        top={0}
        width={840}
        height={HEIGHT}
        backgroundImage={`linear-gradient(90deg, ${DARK}, rgba(8,6,10,0) 60%)`}
      />
      <At left={x + 52} top={y + 52} width={ring - 104} height={ring - 104} borderRadius={ring} overflow="hidden">
        <Picture src={src} name={card.name} width={ring - 104} height={ring - 104} focus="50% 50%" />
      </At>
      <svg
        width={ring}
        height={ring}
        viewBox="0 0 164 164"
        fill="none"
        stroke={RED}
        strokeWidth="1"
        style={{ position: "absolute", left: x, top: y }}
      >
        <circle cx="82" cy="82" r="66" strokeWidth="3" />
        <circle cx="82" cy="82" r="61" strokeWidth="0.75" />
        <path d={DIAL} />
        <path d="M82 21V74M82 143V90M21 82H74M143 82H90M78 30h8M78 37h8M78 44h8M78 134h8M78 127h8M78 120h8" />
        <path fill={RED} stroke="none" d="M79.5 2h5L82 27ZM79.5 162h5L82 137ZM2 79.5v5L27 82ZM162 79.5v5L137 82Z" />
      </svg>
      <At left={SIDE} top={64} color="#fff" fontSize={46}>
        Kill on sight
      </At>
      <At left={SIDE} top={210 - name / 2} transform="rotate(-3deg)" transformOrigin="0% 50%" textShadow={edge(4)} {...display(name)}>
        {card.name}
      </At>
      <At
        left={0}
        top={330}
        height={132}
        paddingLeft={SIDE}
        paddingRight={70}
        paddingTop={10}
        alignItems="center"
        backgroundColor={RED}
        transform="rotate(-3deg)"
        transformOrigin="0% 50%"
        {...display(gap)}
      >
        {card.gap}
      </At>
      <div style={{ position: "absolute", left: SIDE, top: 520, width: 580, fontSize: 38, lineHeight: 1.2 }}>{card.line}</div>
    </Frame>
  );
}

/** Two halves: who would leave in grey, who would come in colour. */
function Swap({ card, pictures }: { card: SwapCard; pictures: Pictures }) {
  const height = 430;
  const lean = 90;
  const half = WIDTH / 2;
  const width = half + lean / 2 - 5;
  const size = fitTitle(card.big, 700, 170);
  const halves = [
    { who: card.out, left: 0, says: "out", cut: poly([0, 0], [width, 0], [width - lean, height], [0, height]) },
    { who: card.in, left: half - lean / 2 + 5, says: "in", cut: poly([lean, 0], [width, 0], [width, height], [0, height]) },
  ];
  return (
    <Frame>
      {halves.map(({ who, left, says, cut }) => (
        <Cut key={says} left={left} top={0} width={width} height={height} shape={cut}>
          <Picture
            src={pictures.art.get(who.avatarUrl)}
            name={who.name}
            width={width}
            height={height}
            {...(says === "out" ? { filter: "grayscale(1)", opacity: 0.55 } : {})}
          />
        </Cut>
      ))}
      {halves.map(({ who, says }) => {
        const text = `${who.name} ${says}`;
        return (
          <At
            key={says}
            top={26}
            {...(says === "out" ? { left: SIDE } : { right: SIDE })}
            textShadow={edge(4)}
            {...display(fitTitle(text, half - 110, 76))}
          >
            {text}
          </At>
        );
      })}
      <At
        left={0}
        top={height - size * 0.42}
        width={WIDTH}
        justifyContent="center"
        transform="rotate(-3deg)"
        textShadow={edge(7)}
        {...display(size)}
      >
        {card.big}
      </At>
      <div
        style={{
          position: "absolute",
          display: "flex",
          justifyContent: "center",
          textAlign: "center",
          left: 80,
          top: height + size * 0.62 + 6,
          width: WIDTH - 160,
          fontSize: 42,
          lineHeight: 1.2,
        }}
      >
        {card.line}
      </div>
    </Frame>
  );
}

function Game({ card, pictures }: { card: GameCard; pictures: Pictures }) {
  const faces = card.faces.slice(0, 6);
  const name = fitTitle(card.name, INNER, 112);
  const price = fitTitle(card.price, 420, 150);
  return (
    <Frame>
      <Picture src={pictures.art.get(card.appid)} width={WIDTH} height={HEIGHT} focus="50% 30%" />
      <At
        left={0}
        top={0}
        width={WIDTH}
        height={HEIGHT}
        backgroundImage={`linear-gradient(0deg, ${DARK} 22%, rgba(8,6,10,0) 80%)`}
      />
      <At left={SIDE} top={384 - name} transform="rotate(-2deg)" transformOrigin="0% 50%" textShadow={edge(4)} {...display(name)}>
        {card.name}
      </At>
      <At left={SIDE} top={412} alignItems="flex-end">
        <div style={{ ...display(price), display: "flex", backgroundColor: RED, padding: "12px 24px 0" }}>{card.price}</div>
        {card.was && (
          <div style={{ ...display(68), display: "flex", marginLeft: 22, color: "#d5cdd8", textDecoration: "line-through" }}>
            {card.was}
          </div>
        )}
      </At>
      <At right={SIDE} top={480}>
        {faces.map((f, i) => (
          <Picture key={i} src={pictures.art.get(f)} width={82} height={82} marginLeft={8} />
        ))}
      </At>
      <At left={SIDE} top={604} width={INNER} fontSize={40} lineHeight={1.1}>
        {card.line}
      </At>
    </Frame>
  );
}

/** Their face and what they own on top, their games as one wall across the bottom. */
function Profile({ card, pictures }: { card: ProfileCard; pictures: Pictures }) {
  const games = card.games.slice(0, 5);
  const wall = games.length > 0 ? 345 : 0;
  const top = HEIGHT - wall;
  const faceWidth = top - 10;
  const text = faceWidth + 24;
  const room = WIDTH - text - SIDE;
  const widths = sliceWidths(
    games.map((g) => g.weight),
    WIDTH,
    200
  );
  const name = fitTitle(card.name, room, 116);
  const big = fitTitle(card.big, room - 40, 132);
  return (
    <Frame>
      <At left={0} top={0} width={WIDTH} height={top}>
        <Picture src={pictures.art.get("behind")} width={WIDTH} height={top} focus="50% 25%" />
      </At>
      <At
        left={0}
        top={0}
        width={WIDTH}
        height={top}
        backgroundImage="linear-gradient(90deg, rgba(8,6,10,0.9) 35%, rgba(8,6,10,0.3))"
      />
      <Cut
        left={0}
        top={0}
        width={faceWidth}
        height={top - 8}
        shape={poly([0, 0], [faceWidth, 0], [faceWidth - 50, top - 8], [0, top - 8])}
      >
        <Picture src={pictures.art.get(card.avatarUrl)} name={card.name} width={faceWidth} height={top - 8} />
      </Cut>
      <At
        left={text}
        top={82 - name / 2}
        transform="rotate(-2deg)"
        transformOrigin="0% 50%"
        textShadow={edge(4)}
        {...display(name)}
      >
        {card.name}
      </At>
      <At
        left={text - 14}
        top={142}
        height={112}
        paddingLeft={24}
        paddingRight={24}
        paddingTop={10}
        alignItems="center"
        backgroundColor={RED}
        transform="rotate(-2deg)"
        transformOrigin="0% 50%"
        {...display(big)}
      >
        {card.big}
      </At>
      <At left={text - 14} top={270} fontSize={36} lineHeight={1.1} textShadow={edge(3)} whiteSpace="nowrap">
        {card.line}
      </At>
      {games.map((g, i) => {
        const first = i === 0;
        const last = i === games.length - 1;
        const from = first ? 0 : -LEAN / 2 + 3;
        const left = widths.slice(0, i).reduce((sum, w) => sum + w, 0);
        const width = widths[i] - from + (last ? 0 : LEAN / 2 - 3);
        const cover = pictures.art.get(coverKey(g.appid));
        const size = fitTitle(g.label, widths[i] - 34, g.says ? 120 : first ? 84 : 60);
        return (
          <div key={g.appid} style={{ position: "absolute", display: "flex", left, top, width: widths[i], height: wall }}>
            <Cut
              left={from}
              top={0}
              width={width}
              height={wall}
              color={GREY}
              shape={poly([first ? 0 : LEAN, 0], [width, 0], [width - (last ? 0 : LEAN), wall], [0, wall])}
            >
              {cover ? (
                <Picture src={cover} width={width} height={wall} focus={g.says ? "50% 30%" : "50% 8%"} {...(g.grey ? { filter: "grayscale(1)", opacity: 0.6 } : {})} />
              ) : (
                <div style={{ display: "flex", width, padding: "40px 30px 0 40px", fontSize: 34, lineHeight: 1.1 }}>{g.name}</div>
              )}
              <At
                left={0}
                top={wall - (g.says ? 240 : 150)}
                width={width}
                height={g.says ? 240 : 150}
                backgroundImage="linear-gradient(0deg, rgba(8,6,10,0.95) 15%, rgba(8,6,10,0))"
              />
            </Cut>
            <At
              left={first ? 20 : 12}
              top={wall - size - (g.says ? 78 : 8)}
              transform="rotate(-3deg)"
              transformOrigin="0% 100%"
              textShadow={edge(4)}
              {...display(size)}
            >
              {g.label}
            </At>
            {g.says && (
              <div style={{ position: "absolute", left: first ? 24 : 16, top: wall - 78, width: widths[i] - 50, fontSize: 30, lineHeight: 1.1, textShadow: edge(3) }}>
                {g.says}
              </div>
            )}
          </div>
        );
      })}
    </Frame>
  );
}

export function drawCard(card: BotCard, pictures: Pictures): ReactElement | null {
  switch (card.type) {
    case "wall":
      return <Wall card={card} pictures={pictures} />;
    case "rows":
      return <Rows card={card} pictures={pictures} />;
    case "kos":
      return <Kos card={card} pictures={pictures} />;
    case "swap":
      return <Swap card={card} pictures={pictures} />;
    case "game":
      return <Game card={card} pictures={pictures} />;
    case "profile":
      return <Profile card={card} pictures={pictures} />;
    default:
      return null;
  }
}
