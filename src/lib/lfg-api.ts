import { NextResponse, type NextRequest } from "next/server";
import { getSteamUserFromRequest, type SteamFamDb } from "./family-access";
import { checkRateLimit, getClientIp } from "./rate-limit";
import type { SteamSessionUser } from "./steam-auth";
import { getSteamFamDb } from "./supabase";

export const NO_STORE = { "Cache-Control": "no-store" };

export function lfgError(status: number, code: string, error: string, extra?: object) {
  return NextResponse.json({ error, code, ...extra }, { status, headers: NO_STORE });
}

export function lfgJson(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export interface LfgRouteContext {
  user: SteamSessionUser | null;
  db: SteamFamDb;
  apiKey: string;
}

/** Shared guard for /api/lfg/*: rate limit, DB and Steam key availability. */
export function getLfgContext(
  req: NextRequest,
  limitPerMinute = 30
): LfgRouteContext | NextResponse {
  const ip = getClientIp(req.headers);
  if (!checkRateLimit(`lfg:${limitPerMinute}:${ip}`, limitPerMinute, 60_000).allowed) {
    return lfgError(429, "rate_limited", "Too many requests. Please wait a moment.");
  }
  const db = getSteamFamDb();
  const apiKey = process.env.STEAM_API_KEY?.trim();
  if (!db || !apiKey) {
    return lfgError(503, "unavailable", "LFG is not configured on this server.");
  }
  return { user: getSteamUserFromRequest(req), db, apiKey };
}

export async function readJsonBody(req: NextRequest): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    return null;
  }
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}
