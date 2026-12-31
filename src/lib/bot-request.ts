import crypto from "node:crypto";

/** How old a message from the bot may be, so a copied one is soon useless. */
const MAX_AGE_MS = 2 * 60_000;

/** "bot." keeps these signatures apart from /link addresses, which use the same secret. */
export const botSignature = (secret: string, time: string, body: string): string =>
  crypto.createHmac("sha256", secret).update(`bot.${time}.${body}`).digest("base64url");

/** Whether our own Discord bot sent this. The same rule is in discord-bot/src/site.ts. */
export function isFromBot(
  headers: Pick<Headers, "get">,
  body: string,
  secret = process.env.DISCORD_LINK_SECRET?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim(),
  now = Date.now()
): boolean {
  const time = headers.get("x-bot-time") ?? "";
  const given = Buffer.from(headers.get("x-bot-signature") ?? "");
  if (!secret || !/^\d{13}$/.test(time) || Math.abs(now - Number(time)) > MAX_AGE_MS) return false;
  const expected = Buffer.from(botSignature(secret, time, body));
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

/** The JSON our bot sent, or null when it wasn't our bot. */
export async function readBotRequest<T>(req: Request): Promise<T | null> {
  const body = await req.text();
  if (!isFromBot(req.headers, body)) return null;
  try {
    const json: unknown = JSON.parse(body);
    return json && typeof json === "object" ? (json as T) : null;
  } catch {
    return null;
  }
}
