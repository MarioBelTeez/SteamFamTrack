import { createClient } from "@supabase/supabase-js";

export const EMBED_COLOR = 0xe8002d; // BelTeez Crimson

export function getApiBaseUrl(): string {
  const raw =
    process.env.STEAMFAM_API_URL?.trim() ||
    process.env.STEAFAM_API_URL?.trim() ||
    "http://localhost:3000";
  return raw.replace(/\/+$/, "");
}

export function getSupabaseClient() {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;

  return createClient(url, key, {
    db: { schema: "steamfam" },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export function formatMoney(amount: number, symbol: string): string {
  return `${symbol}${amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatSignedMoney(delta: number, symbol: string): string {
  const abs = Math.abs(delta).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return delta >= 0 ? `+${symbol}${abs}` : `-${symbol}${abs}`;
}
