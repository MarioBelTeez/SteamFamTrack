import { At, Cut, DARK, Picture, RED, display, edge, poly } from "@/app/api/bot/card/cards";
import { fitTitle, sliceWidths } from "@/lib/bot-cards";
import type { SharePicture } from "@/lib/wrapped-story";

export type WrappedFormat = "landscape" | "story";
export const SIZES: Record<WrappedFormat, { width: number; height: number }> = {
  landscape: { width: 1200, height: 675 },
  story: { width: 1080, height: 1920 },
};

const ADDRESS = "steamft.com/wrapped";

/** By address, or by appid for a game. */
export type WrappedPictures = Map<string | number, string>;

function Tag({ text, left, top, width, most }: { text: string; left: number; top: number; width: number; most: number }) {
  const size = fitTitle(text, width, most);
  return (
    <At
      left={left}
      top={top}
      backgroundColor={RED}
      padding={`${size * 0.16}px ${size * 0.28}px ${size * 0.06}px`}
      transform="rotate(-2deg)"
      transformOrigin="0% 0%"
      {...display(size)}
    >
      {text}
    </At>
  );
}

/** The game on top, and below it everyone in the family (or three facts) side by side. */
function Landscape({ picture, pictures }: { picture: SharePicture; pictures: WrappedPictures }) {
  const { width, height } = SIZES.landscape;
  const side = 42;
  const inner = width - side * 2;
  const title = fitTitle(picture.title, 1040, 132);
  const faces = picture.bands.some((b) => b.avatarUrl !== undefined);
  const bands = picture.bands.slice(0, 6);
  const widths = sliceWidths(bands.map((b) => b.weight), faces ? inner : width, 112);
  const top = 330;
  const tall = faces ? 236 : height - top;
  const lean = 26;
  const start = faces ? side : 0;
  return (
    <>
      <At left={0} top={0} width={width} height={faces ? height : top}>
        <Picture src={pictures.get(picture.appid ?? 0)} width={width} height={faces ? 560 : top} focus="50% 30%" />
      </At>
      <At left={0} top={0} width={width} height={height} backgroundImage="linear-gradient(0deg, #08060a 20%, rgba(8,6,10,0.35) 80%)" />
      <At left={0} top={0} width={900} height={height} backgroundImage="linear-gradient(90deg, rgba(8,6,10,0.75), rgba(8,6,10,0))" />
      <At left={side} top={58 + (132 - title) / 2} transform="rotate(-2deg)" transformOrigin="0% 50%" textShadow={edge(6)} {...display(title)}>
        {picture.title}
      </At>
      <Tag text={picture.tag} left={side} top={186} width={760} most={66} />
      <At left={side} top={278} fontSize={30} lineHeight={1.1} textShadow={edge(2)}>
        {picture.line}
      </At>
      {bands.map((band, i) => {
        const last = i === bands.length - 1;
        const left = start + widths.slice(0, i).reduce((sum, w) => sum + w, 0);
        const from = i === 0 ? 0 : -lean / 2 + 3;
        const wide = widths[i] - from + (last ? 0 : lean / 2 - 3);
        const cut = poly([i === 0 ? 0 : lean, 0], [wide, 0], [wide - (last ? 0 : lean), tall], [0, tall]);
        const size = fitTitle(band.big, widths[i] - (faces ? 16 : 60), faces ? (i === 0 ? 120 : 72) : 96);
        return (
          <div key={i} style={{ position: "absolute", display: "flex", left, top, width: widths[i], height: height - top }}>
            <Cut left={from} top={0} width={wide} height={tall} shape={cut}>
              <Picture src={pictures.get(band.avatarUrl ?? band.appid ?? 0)} name={faces ? band.name : ""} width={wide} height={tall} />
              {!faces && (
                <At left={0} top={0} width={wide} height={tall} backgroundImage="linear-gradient(0deg, #08060a 12%, rgba(8,6,10,0.1) 75%)" />
              )}
            </Cut>
            <At
              left={faces ? 8 : 30}
              top={faces ? tall - size * 0.74 : 128}
              transform="rotate(-3deg)"
              transformOrigin="0% 100%"
              textShadow={edge(5)}
              {...display(size)}
            >
              {band.big}
            </At>
            <div
              style={{
                position: "absolute",
                left: faces ? 6 : 32,
                top: faces ? tall + 22 : 232,
                width: widths[i] - (faces ? 14 : 64),
                maxHeight: faces ? 34 : 62,
                fontSize: faces ? Math.max(19, Math.min(28, (widths[i] - 14) / (Math.max(1, [...band.name].length) * 0.46))) : 27,
                lineHeight: 1.12,
                overflow: "hidden",
                ...(faces ? { textOverflow: "ellipsis", whiteSpace: "nowrap" } : {}),
              }}
            >
              {band.says}
            </div>
          </div>
        );
      })}
      <At left={width - side - 222} top={faces ? 632 : 20} fontSize={27} lineHeight={1}>
        {ADDRESS}
      </At>
    </>
  );
}

/** For a phone: the game fills the top half, and everyone is stacked below, taller for whoever brought more. */
function Story({ picture, pictures }: { picture: SharePicture; pictures: WrappedPictures }) {
  const { width, height } = SIZES.story;
  const side = 60;
  const bands = picture.bands.slice(0, 6);
  const faces = bands.some((b) => b.avatarUrl !== undefined);
  const top = 860;
  const heights = sliceWidths(bands.map((b) => b.weight), height - top - 130, 118);
  const title = fitTitle(picture.title, width - side * 2, 230);
  const lean = 22;
  return (
    <>
      <At left={0} top={0} width={width} height={top + 60}>
        <Picture src={pictures.get(picture.appid ?? 0)} width={width} height={top + 60} focus="50% 30%" />
      </At>
      <At left={0} top={0} width={width} height={top + 62} backgroundImage="linear-gradient(0deg, #08060a 14%, rgba(8,6,10,0) 75%)" />
      <At left={side} top={600 - title} transform="rotate(-3deg)" transformOrigin="0% 100%" textShadow={edge(9)} {...display(title)}>
        {picture.title}
      </At>
      <Tag text={picture.tag} left={side} top={628} width={width - side * 2 - 70} most={112} />
      <div style={{ position: "absolute", display: "flex", left: side, top: 772, width: width - side * 2, fontSize: 38, lineHeight: 1.1 }}>
        {picture.line}
      </div>
      {bands.map((band, i) => {
        const y = top + heights.slice(0, i).reduce((sum, h) => sum + h, 0);
        const tall = heights[i] + lean - 8;
        const size = Math.min(fitTitle(band.big, 560, 230), heights[i] * 0.72);
        return (
          <div key={i} style={{ position: "absolute", display: "flex", left: 0, top: y, width, height: tall }}>
            <Cut left={0} top={0} width={width} height={tall} shape={poly([0, lean], [width, 0], [width, tall - lean], [0, tall])}>
              <Picture src={pictures.get(band.avatarUrl ?? band.appid ?? 0)} name={faces ? band.name : ""} width={width} height={tall} focus="50% 32%" />
              <At left={0} top={0} width={width} height={tall} backgroundImage="linear-gradient(90deg, rgba(8,6,10,0.88) 20%, rgba(8,6,10,0.05) 85%)" />
            </Cut>
            <div style={{ position: "absolute", display: "flex", left: side, top: 0, height: tall, width: width - side * 2, alignItems: "center" }}>
              <div style={{ display: "flex", flexShrink: 0, transform: "rotate(-2deg)", textShadow: edge(5), ...display(size) }}>{band.big}</div>
              <div style={{ display: "flex", marginLeft: 34, fontSize: faces ? 50 : 38, lineHeight: 1.1, textShadow: edge(3) }}>{band.says}</div>
            </div>
          </div>
        );
      })}
      <At left={side} bottom={42} {...display(58)}>
        {ADDRESS}
      </At>
    </>
  );
}

export function WrappedPicture({
  picture,
  pictures,
  format,
}: {
  picture: SharePicture;
  pictures: WrappedPictures;
  format: WrappedFormat;
}) {
  return (
    <div
      style={{
        position: "relative",
        display: "flex",
        ...SIZES[format],
        overflow: "hidden",
        backgroundColor: DARK,
        color: "#fff",
        fontFamily: "Barlow Condensed",
        fontWeight: 700,
      }}
    >
      {format === "story" ? <Story picture={picture} pictures={pictures} /> : <Landscape picture={picture} pictures={pictures} />}
    </div>
  );
}
