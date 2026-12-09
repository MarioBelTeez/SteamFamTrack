import type { Client } from "discord.js";
import { getSupabaseClient } from "./config";

export type DmResult = "ok" | "blocked" | "error";

export interface LfgWelcomeDeps {
  listPending(limit: number): Promise<Array<{ id: string; discordUserId: string; kind: "solo" | "family" }>>;
  markWelcomed(id: string): Promise<void>;
  markBlocked(id: string): Promise<void>;
  sendDm(discordUserId: string, content: string): Promise<DmResult>;
}

export interface LfgWelcomeTickResult {
  sent: number;
  blocked: number;
  failed: number;
  skipped: boolean;
}

const BATCH_SIZE = 20;
const DISCORD_CANNOT_DM = 50007;

export function buildWelcomeDm(kind: "solo" | "family"): string {
  const next =
    kind === "family"
      ? "Your family's open seats are listed. When a player in your country is a good fit, I'll DM you a match card here."
      : "When a player or family in your country is a good fit, I'll DM you a match card here.";
  return [
    "You're in the SteamFT LFG pool.",
    next,
    "Nothing about you is shared until both sides accept.",
    "Pause or leave any time: https://steamft.com/lfg",
  ].join("\n");
}

/**
 * Returns a tick function that sends welcome DMs to new pool members.
 * A tick that starts while another is running is skipped, so slow DMs never double-send.
 */
export function createLfgWelcomeTicker(deps: LfgWelcomeDeps): () => Promise<LfgWelcomeTickResult> {
  let running = false;
  return async () => {
    if (running) return { sent: 0, blocked: 0, failed: 0, skipped: true };
    running = true;
    try {
      const result: LfgWelcomeTickResult = { sent: 0, blocked: 0, failed: 0, skipped: false };
      const rows = await deps.listPending(BATCH_SIZE);
      for (const row of rows) {
        const outcome = await deps.sendDm(row.discordUserId, buildWelcomeDm(row.kind));
        if (outcome === "ok") {
          await deps.markWelcomed(row.id);
          result.sent += 1;
        } else if (outcome === "blocked") {
          await deps.markBlocked(row.id);
          result.blocked += 1;
        } else {
          result.failed += 1;
        }
      }
      return result;
    } finally {
      running = false;
    }
  };
}

export function startLfgWelcomePoller(client: Client, intervalMs = 30_000): void {
  const db = getSupabaseClient();
  if (!db) {
    console.log("LFG welcome poller disabled: Supabase is not configured.");
    return;
  }

  const tick = createLfgWelcomeTicker({
    async listPending(limit) {
      const { data, error } = await db
        .from("lfg_profiles")
        .select("id, discord_user_id, kind")
        .eq("status", "active")
        .is("welcome_dm_at", null)
        .order("created_at", { ascending: true })
        .limit(limit);
      if (error) throw new Error(`LFG pending query failed: ${error.message}`);
      return (data ?? []).map((r) => ({
        id: String(r.id),
        discordUserId: String(r.discord_user_id),
        kind: r.kind === "family" ? "family" : "solo",
      }));
    },
    async markWelcomed(id) {
      const { error } = await db
        .from("lfg_profiles")
        .update({ welcome_dm_at: new Date().toISOString() })
        .eq("id", id);
      if (error) throw new Error(`LFG welcome update failed: ${error.message}`);
    },
    async markBlocked(id) {
      const { error } = await db
        .from("lfg_profiles")
        .update({ status: "dm_blocked", updated_at: new Date().toISOString() })
        .eq("id", id);
      if (error) throw new Error(`LFG blocked update failed: ${error.message}`);
    },
    async sendDm(discordUserId, content) {
      try {
        const user = await client.users.fetch(discordUserId);
        await user.send({ content });
        return "ok";
      } catch (err) {
        const code = (err as { code?: unknown })?.code;
        if (code === DISCORD_CANNOT_DM) return "blocked";
        console.error(`LFG welcome DM to ${discordUserId} failed:`, err);
        return "error";
      }
    },
  });

  const run = () => {
    tick()
      .then((r) => {
        if (r.sent || r.blocked || r.failed) {
          console.log(`LFG welcome DMs: ${r.sent} sent, ${r.blocked} blocked, ${r.failed} failed`);
        }
      })
      .catch((err) => console.error("LFG welcome tick failed:", err));
  };

  console.log("LFG welcome poller started.");
  run();
  setInterval(run, intervalMs).unref?.();
}
