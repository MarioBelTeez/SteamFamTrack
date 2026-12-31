import { useId, type ReactNode } from "react";
import { pictureBox, tagInk, type Emblem as EmblemParts } from "@/lib/emblem";

const INK = "#08060a";
const PAPER = "#f4f0ea";

const sawPath = `M${Array.from({ length: 28 }, (_, i) => {
  const angle = (Math.PI * i) / 14 - Math.PI / 2;
  const reach = i % 2 ? 80 : 98;
  return `${(100 + reach * Math.cos(angle)).toFixed(1)} ${(136 + reach * Math.sin(angle)).toFixed(1)}`;
}).join("L")}Z`;

const SHAPES: Record<EmblemParts["shape"], string> = {
  Shield: "M20 44H180V150L100 232L20 150Z",
  Crest: "M20 44H180V130C180 180 140 214 100 232C60 214 20 180 20 130Z",
  Flag: "M20 44H180V232L100 200L20 232Z",
  Torn: "M20 44H180V214L160 232L140 210L120 230L100 208L80 232L60 210L40 228L20 212Z",
  Slash: "M46 44H192L154 232H8Z",
  Hex: "M100 38L182 86V184L100 232L18 184V86Z",
  Diamond: "M100 38L188 135L100 232L12 135Z",
  Coffin: "M62 42H138L180 104L146 232H54L20 104Z",
  Fang: "M20 62L58 42L100 64L142 42L180 62L170 150L100 232L30 150Z",
  Saw: sawPath,
};

const both = (d: string) => (
  <>
    <path d={d} />
    <path d={d} transform="matrix(-1 0 0 1 200 0)" />
  </>
);

const sword = (angle: number) => (
  <g transform={`rotate(${angle} 100 135)`}>
    <path d="M86 -8L100 -44L114 -8V214H86Z" fill={PAPER} />
    <path d="M100 -44L114 -8V214H100Z" fill="#a9a2a8" />
    <path d="M66 210H134V228H66ZM90 228H110V268H90Z" />
  </g>
);

const TOPS: Record<EmblemParts["top"], ReactNode> = {
  None: null,
  Crown: <path d="M54 50L44 2L76 24L100 -10L124 24L156 2L146 50Z" />,
  Horns: both("M44 62C6 52 -10 20 0 -16C14 14 44 20 84 30L84 62Z"),
  Wings: both("M34 150L-32 52L-2 74L-34 14L8 52L-8 -4L40 60Z"),
  Swords: (
    <>
      {sword(45)}
      {sword(-45)}
    </>
  ),
  Ears: both("M26 62L28 -8L92 50Z"),
};

/** Behind the picture. */
function FrameBack({ d, frame, color }: { d: string; frame: EmblemParts["frame"]; color: string }) {
  if (frame === "Drop") {
    return <path d={d} transform="translate(11 11)" fill={color} stroke={color} strokeWidth={8} />;
  }
  return frame === "Spiked" ? (
    <path d={d} fill="none" stroke={color} strokeWidth={30} strokeDasharray="7 9" />
  ) : null;
}

/** Around the picture: [colour, width] from the bottom up. */
function edges(frame: EmblemParts["frame"], color: string): Array<[string, number]> {
  switch (frame) {
    case "Heavy":
      return [[color, 20]];
    case "Double":
      return [
        [color, 20],
        [INK, 12],
        [color, 4],
      ];
    case "Drop":
      return [
        [INK, 14],
        ["#ffffff", 6],
      ];
    default:
      return [[color, 8]];
  }
}

/**
 * A family's emblem. `small` is for next to a line of text: only the picture and its edge, as the
 * rest would be a blur. Decoration, since the family's name is always beside it.
 */
export function Emblem(props: { emblem: EmblemParts; small?: boolean; className?: string }) {
  return <EmblemDrawing id={useId()} {...props} />;
}

/** The drawing on its own, without hooks, so the Discord cards can turn it into a picture. */
export function EmblemDrawing({
  id,
  emblem,
  small = false,
  className,
}: {
  id: string;
  emblem: EmblemParts;
  small?: boolean;
  className?: string;
}) {
  const { frame, color, style, tag } = emblem;
  const d = SHAPES[emblem.shape];
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255);
  return (
    <svg viewBox={small ? "0 28 200 216" : "-46 -38 292 306"} aria-hidden="true" className={className}>
      <defs>
        <clipPath id={`${id}clip`}>
          <path d={d} />
        </clipPath>
        {style !== "Full colour" && (
          <filter id={`${id}tone`} colorInterpolationFilters="sRGB">
            <feColorMatrix values=".3 .59 .11 0 0 .3 .59 .11 0 0 .3 .59 .11 0 0 0 0 0 1 0" />
            {style !== "Black and white" && (
              <feComponentTransfer>
                <feFuncR type="table" tableValues={`.03 ${r} 1`} />
                <feFuncG type="table" tableValues={`.02 ${g} 1`} />
                <feFuncB type="table" tableValues={`.04 ${b} 1`} />
              </feComponentTransfer>
            )}
          </filter>
        )}
        {style === "Comic dots" && (
          <pattern
            id={`${id}dots`}
            width="8"
            height="8"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(30)"
          >
            <circle cx="4" cy="4" r="2.3" fill={INK} />
          </pattern>
        )}
      </defs>
      {!small && (
        <>
          <g fill={color} stroke={INK} strokeWidth={4}>
            {TOPS[emblem.top]}
          </g>
          <FrameBack d={d} frame={frame} color={color} />
        </>
      )}
      <path d={d} fill={INK} />
      <g clipPath={`url(#${id}clip)`}>
        <image
          href={emblem.cover}
          {...pictureBox(emblem)}
          preserveAspectRatio="xMidYMid slice"
          filter={style === "Full colour" ? undefined : `url(#${id}tone)`}
        />
        {style === "Comic dots" && (
          <rect y="30" width="200" height="210" fill={`url(#${id}dots)`} opacity={0.5} />
        )}
      </g>
      {(small ? [[color, 14] as const] : edges(frame, color)).map(([stroke, width]) => (
        <path key={width} d={d} fill="none" stroke={stroke} strokeWidth={width} />
      ))}
      {!small && tag && (
        <g transform="translate(0 13) rotate(-5 100 196)">
          <path d="M26 178H182L172 220H16Z" fill={color} stroke={INK} strokeWidth={6} />
          <text
            x="99"
            y="213"
            textAnchor="middle"
            fontSize="40"
            letterSpacing="2"
            fill={tagInk(color)}
            className="font-display"
          >
            {tag}
          </text>
        </g>
      )}
    </svg>
  );
}
