// What the Discord bot asks to have drawn. The same shapes are in discord-bot/src/site.ts.

/** The whole family as one strip of pictures, wider for whoever brought more. */
export interface WallCard {
  type: "wall";
  title: string;
  emblem?: unknown;
  /** From most to least. */
  people: Array<{ name: string; avatarUrl: string; weight: number; label: string }>;
  /** The red strip at the bottom, about the last person, who gets a red frame. */
  strip?: string;
  /** A plain line there instead. */
  foot?: string;
}

/** A list of slanted strips with a picture behind each. */
export interface RowsCard {
  type: "rows";
  title?: string;
  emblem?: unknown;
  /** Number one, big, over their game. */
  top?: { line: string; big: string; art?: string; emblem?: unknown };
  rows: Array<{
    /** Place on the board. */
    rank?: number;
    face?: string;
    emblem?: unknown;
    name: string;
    line?: string;
    value: string;
    /** A game, or any Steam picture. */
    appid?: number;
    art?: string;
    /** Length of the strip compared to the longest, 0 to 1. */
    size?: number;
    /** Bought: grey, with the value as a stamp. */
    done?: boolean;
    /** The person asking: in red. */
    mine?: boolean;
  }>;
  foot?: string;
}

export interface KosCard {
  type: "kos";
  name: string;
  avatarUrl: string;
  /** "$296 short" */
  gap: string;
  line: string;
}

export interface SwapCard {
  type: "swap";
  out: { name: string; avatarUrl: string };
  in: { name: string; avatarUrl: string };
  /** "+$120" */
  big: string;
  line: string;
}

export interface GameCard {
  type: "game";
  appid: number;
  art?: string;
  name: string;
  price: string;
  /** The price without the discount. */
  was?: string;
  line: string;
  faces: string[];
}

export type BotCard = WallCard | RowsCard | KosCard | SwapCard | GameCard;

/** Font size that makes a line of Bebas Neue fit a width. */
export const fitTitle = (text: string, width: number, most: number): number =>
  Math.min(most, Math.floor(width / Math.max(1, [...text].length * 0.43)));

/** Widths of the wall's slices: nobody gets so thin that you can't see them. */
export function sliceWidths(weights: readonly number[], width: number, least = 108): number[] {
  if (weights.length === 0) return [];
  const floor = Math.min(least, width / weights.length);
  const rest = width - floor * weights.length;
  const total = weights.reduce((sum, w) => sum + Math.max(0, w), 0);
  return weights.map((w) => floor + rest * (total > 0 ? Math.max(0, w) / total : 1 / weights.length));
}

