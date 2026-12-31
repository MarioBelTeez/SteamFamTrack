import type { Client } from "discord.js";
import { getSupabaseClient, siteUrl } from "./config";

export type DmResult = "ok" | "blocked" | "error";

export interface PendingWelcome {
  id: string;
  discordUserId: string;
  kind: "solo" | "family";
  attempts: number;
}

export interface LfgWelcomeDeps {
  listPending(limit: number): Promise<PendingWelcome[]>;
  /** Atomically sets welcome_dm_at if still null; false means another process owns the row. */
  claim(id: string): Promise<boolean>;
  /** Clears the claim after a transient failure and counts the attempt. */
  release(id: string): Promise<void>;
  /** DMs are impossible (50007 or too many failures): status dm_blocked, claim cleared. */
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
export const MAX_WELCOME_ATTEMPTS = 5;
const DISCORD_CANNOT_DM = 50007;

export function buildWelcomeDm(kind: "solo" | "family"): string {
  const next =
    kind === "family"
      ? "Your family's free seats are now listed. When a player in your country is a good match, I will send you a message here."
      : "When a player or family in your country is a good match, I will send you a message here.";
  return [
    "You are now on the SteamFT list for finding a Steam Family.",
    next,
    "Nothing about you is shared until both sides say yes.",
    `You can pause or leave at any time: ${siteUrl("/lfg")}`,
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
        // Claim first so a crash after sending, or a second bot process, can't DM twice.
        if (!(await deps.claim(row.id))) continue;
        const outcome = await deps.sendDm(row.discordUserId, buildWelcomeDm(row.kind));
        if (outcome === "ok") {
          result.sent += 1;
        } else if (outcome === "blocked") {
          await deps.markBlocked(row.id);
          result.blocked += 1;
        } else {
          result.failed += 1;
          if (row.attempts + 1 >= MAX_WELCOME_ATTEMPTS) {
            await deps.markBlocked(row.id);
          } else {
            await deps.release(row.id);
          }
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
        .select("id, discord_user_id, kind, welcome_dm_attempts")
        .eq("status", "active")
        .is("welcome_dm_at", null)
        .order("welcome_dm_attempts", { ascending: true })
        .order("created_at", { ascending: true })
        .limit(limit);
      if (error) throw new Error(`LFG pending query failed: ${error.message}`);
      return (data ?? []).map((r) => ({
        id: String(r.id),
        discordUserId: String(r.discord_user_id),
        kind: r.kind === "family" ? "family" : "solo",
        attempts: Number(r.welcome_dm_attempts) || 0,
      }));
    },
    async claim(id) {
      const { data, error } = await db
        .from("lfg_profiles")
        .update({ welcome_dm_at: new Date().toISOString() })
        .eq("id", id)
        .eq("status", "active")
        .is("welcome_dm_at", null)
        .select("id");
      if (error) throw new Error(`LFG welcome claim failed: ${error.message}`);
      return (data?.length ?? 0) > 0;
    },
    async release(id) {
      const { data: row } = await db
        .from("lfg_profiles")
        .select("welcome_dm_attempts")
        .eq("id", id)
        .maybeSingle();
      const { error } = await db
        .from("lfg_profiles")
        .update({
          welcome_dm_at: null,
          welcome_dm_attempts: (Number(row?.welcome_dm_attempts) || 0) + 1,
        })
        .eq("id", id);
      if (error) throw new Error(`LFG welcome release failed: ${error.message}`);
    },
    async markBlocked(id) {
      const { error } = await db
        .from("lfg_profiles")
        .update({ status: "dm_blocked", welcome_dm_at: null, updated_at: new Date().toISOString() })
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
