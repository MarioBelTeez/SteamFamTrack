import crypto from "node:crypto";
import { getApiBaseUrl } from "./config";
import { sharedSecret } from "./links";
import type { SteamProfile } from "./cards";

// The site draws the pictures and holds the leaderboards and receipts. Each request is signed, so
// only this bot can ask. The shapes are the same as in the site's src/lib/bot-cards.ts.

const TIMEOUT_MS = 25_000;

export type BotCard =
  | {
      type: "wall";
      title: string;
      emblem?: unknown;
      people: Array<{ name: string; avatarUrl: string; weight: number; label: string }>;
      foot?: string;
    }
  | {
      type: "rows";
      title?: string;
      emblem?: unknown;
      top?: { line: string; big: string; art?: string; emblem?: unknown };
      rows: CardRow[];
      foot?: string;
    }
  | { type: "kos"; name: string; avatarUrl: string; gap: string; line: string }
  | {
      type: "swap";
      out: { name: string; avatarUrl: string };
      in: { name: string; avatarUrl: string };
      big: string;
      line: string;
    }
  | {
      type: "game";
      appid: number;
      art?: string;
      name: string;
      price: string;
      was?: string;
      line: string;
      faces: string[];
    }
  | {
      type: "profile";
      name: string;
      avatarUrl: string;
      big: string;
      line: string;
      games: Array<{ appid: number; name: string; weight: number; label: string; says?: string; grey?: boolean }>;
    };

export interface CardRow {
  rank?: number;
  face?: string;
  emblem?: unknown;
  name: string;
  line?: string;
  value: string;
  appid?: number;
  art?: string;
  size?: number;
  done?: boolean;
  mine?: boolean;
}

export type BoardMetric = "value" | "games" | "hours";

export interface BoardEntry {
  name: string;
  avatarUrl: string;
  games: number;
  value: number;
  hours: number;
  rank: Record<BoardMetric, number>;
  mine: boolean;
  topGame: { name: string; image: string } | null;
  emblem: unknown;
}

export interface Boards {
  ready: boolean;
  players: { total: number; entries: BoardEntry[] };
  families: { total: number; entries: BoardEntry[] };
  me: { hidden: boolean };
}

export interface Purchase {
  appid: number;
  name: string;
  headerImage: string;
  buyerSteamId64: string | null;
  buyerName: string;
  priceCents: number;
  currency: string;
  status: "owed" | "bought";
  check: "pending" | "ok" | "private";
  createdAt: string;
}

/** One true thing about someone, over the game it is about. */
export interface PlayerFact {
  appid: number;
  name: string;
  big: string;
  says: string;
  grey: boolean;
}

export interface Player {
  profile: SteamProfile;
  symbol: string;
  title: string | null;
  facts: PlayerFact[];
}

export interface Receipt {
  purchases: Purchase[];
  /** Pictures by Steam ID. */
  faces: Record<string, string>;
  /** Games of the person asking that Steam shows as bought since a moment ago. */
  ticked: string[];
}

/** The same rule as isFromBot in the site's src/lib/bot-request.ts. */
export const signBody = (secret: string, time: string, body: string): string =>
  crypto.createHmac("sha256", secret).update(`bot.${time}.${body}`).digest("base64url");

/** Sends something to the site with a signature that says it comes from this bot. */
export function postSigned(path: string, content: unknown, timeoutMs = TIMEOUT_MS): Promise<Response> {
  const secret = sharedSecret();
  if (!secret) throw new Error("The secret shared with the site is missing.");
  const body = JSON.stringify(content);
  const time = String(Date.now());
  return fetch(`${getApiBaseUrl()}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Bot-Time": time,
      "X-Bot-Signature": signBody(secret, time, body),
    },
    body,
    signal: AbortSignal.timeout(timeoutMs),
  });
}

async function ask(path: string, content: unknown): Promise<Response> {
  const res = await postSigned(`/api/bot/${path}`, content);
  if (!res.ok) throw new Error(`The site answered ${res.status} for ${path}`);
  return res;
}

/** Null when the picture fails: the reply is then in words. */
export async function drawCard(card: BotCard): Promise<Buffer | null> {
  try {
    return Buffer.from(await (await ask("card", card)).arrayBuffer());
  } catch (err) {
    console.error("Drawing a card failed:", err);
    return null;
  }
}

/** Someone's numbers, with the title they wear (or the one that fits them) and three facts. */
export const fetchPlayer = async (query: string, region: string): Promise<Player> =>
  (await (await ask("profile", { query, region })).json()) as Player;

/** Both leaderboards, as this Steam account sees them. Null for a visitor. */
export const fetchBoards = async (steamId64: string | null): Promise<Boards> =>
  (await (await ask("leaderboards", { steamId64 })).json()) as Boards;

/** Null when they may not see it: the receipts are for members, not for the waiting list. */
export async function fetchReceipt(
  familyId: string,
  steamId64: string,
  mine = false
): Promise<Receipt | null> {
  const res = await postSigned("/api/bot/purchases", { familyId, steamId64, mine });
  if (res.status === 403) return null;
  if (!res.ok) throw new Error(`The site answered ${res.status} for purchases`);
  return (await res.json()) as Receipt;
}
