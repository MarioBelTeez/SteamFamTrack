import type { Client } from "discord.js";
import { getSupabaseClient, siteUrl } from "./config";
import type { DmResult } from "./lfg-welcome";
import { readLinkRow } from "./links";

// Sends the short "you have a new item" DM for inbox items. The website inbox is the
// record; this is only a pointer, so the text never names the family or the owner.
// A row is claimed before sending, so a crash or a second bot process never double-DMs.

export type InboxDmType =
  | "waitlist_added"
  | "replacement_notice"
  | "match_offer"
  | "match_revealed"
  | "family_public";

export interface PendingInboxDm {
  id: string;
  steamId64: string;
  type: InboxDmType;
  attempts: number;
}

export interface InboxDmDeps {
  listPending(limit: number): Promise<PendingInboxDm[]>;
  /** The Discord user to DM, or null when the person has no linked Discord or is not in BelTeez Studio. */
  resolveRecipient(steamId64: string): Promise<{ discordUserId: string } | null>;
  /** Atomically moves pending to claimed; false means another process owns the row. */
  claim(id: string): Promise<boolean>;
  /** Puts the row back to pending after a transient failure and counts the attempt. */
  release(id: string): Promise<void>;
  markSent(id: string): Promise<void>;
  /** Nobody to DM (no link, not a member): the bell is the only channel, never retried. */
  markSkipped(id: string): Promise<void>;
  /** DMs are impossible (50007 or too many failures): never retried. */
  markBlocked(id: string): Promise<void>;
  sendDm(discordUserId: string, content: string): Promise<DmResult>;
}

export interface InboxDmTickResult {
  sent: number;
  skippedItems: number;
  blocked: number;
  failed: number;
  /** True when the tick did nothing because another tick was still running. */
  skipped: boolean;
}

const BATCH_SIZE = 20;
export const MAX_INBOX_DM_ATTEMPTS = 5;
const DISCORD_CANNOT_DM = 50007;

const KNOWN_DM_TYPES: readonly InboxDmType[] = [
  "waitlist_added",
  "replacement_notice",
  "match_offer",
  "match_revealed",
  "family_public",
];

/** The DM type for a stored item type, or null when this bot has no message for it (so it is never sent the wrong one). */
export function parseInboxDmType(raw: unknown): InboxDmType | null {
  return KNOWN_DM_TYPES.find((t) => t === raw) ?? null;
}

export function buildInboxDm(type: InboxDmType): string {
  const site = siteUrl("");
  switch (type) {
    case "family_public":
      return `On 7 January, everyone can see your Steam Family's page on SteamFT. The owner can keep it private. See the page here: ${site}`;
    case "waitlist_added":
      return `Someone added you to the waiting list of a Steam Family on SteamFT. You can check it or remove yourself here: ${site}`;
    case "replacement_notice":
      return `You have a new message about your Steam Family on SteamFT. Read it here: ${site}`;
    case "match_offer":
      return `We found a new match for you on SteamFT. See it and answer here: ${site}`;
    case "match_revealed":
      return `You both said yes on SteamFT. See how to contact each other here: ${site}`;
  }
}

export function createInboxDmTicker(deps: InboxDmDeps): () => Promise<InboxDmTickResult> {
  let running = false;
  return async () => {
    if (running) return { sent: 0, skippedItems: 0, blocked: 0, failed: 0, skipped: true };
    running = true;
    try {
      const result: InboxDmTickResult = {
        sent: 0,
        skippedItems: 0,
        blocked: 0,
        failed: 0,
        skipped: false,
      };
      const rows = await deps.listPending(BATCH_SIZE);
      for (const row of rows) {
        if (!(await deps.claim(row.id))) continue;
        let recipient: { discordUserId: string } | null;
        try {
          recipient = await deps.resolveRecipient(row.steamId64);
        } catch {
          // A database hiccup is not "nobody to DM" and nothing was sent yet, so
          // the row goes back for another try (or is given up on at the limit).
          result.failed += 1;
          if (row.attempts + 1 >= MAX_INBOX_DM_ATTEMPTS) {
            await deps.markBlocked(row.id);
          } else {
            await deps.release(row.id);
          }
          continue;
        }
        if (!recipient) {
          await deps.markSkipped(row.id);
          result.skippedItems += 1;
          continue;
        }
        const outcome = await deps.sendDm(recipient.discordUserId, buildInboxDm(row.type));
        if (outcome === "ok") {
          await deps.markSent(row.id);
          result.sent += 1;
        } else if (outcome === "blocked") {
          await deps.markBlocked(row.id);
          result.blocked += 1;
        } else {
          result.failed += 1;
          if (row.attempts + 1 >= MAX_INBOX_DM_ATTEMPTS) {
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

export function startInboxDmPoller(client: Client, intervalMs = 30_000): void {
  const db = getSupabaseClient();
  if (!db) {
    console.log("Inbox DM poller disabled: Supabase is not configured.");
    return;
  }

  const setStatus = async (id: string, patch: Record<string, unknown>, action: string) => {
    const { error } = await db.from("inbox_items").update(patch).eq("id", id);
    if (error) throw new Error(`Inbox DM ${action} failed: ${error.message}`);
  };

  const tick = createInboxDmTicker({
    async listPending(limit) {
      const { data, error } = await db
        .from("inbox_items")
        .select("id, recipient_steam_id64, type, dm_attempts")
        .eq("dm_status", "pending")
        .eq("state", "new")
        .in("type", [...KNOWN_DM_TYPES])
        .order("dm_attempts", { ascending: true })
        .order("created_at", { ascending: true })
        .limit(limit);
      if (error) throw new Error(`Inbox DM pending query failed: ${error.message}`);
      return (data ?? []).flatMap((r) => {
        const type = parseInboxDmType(r.type);
        if (!type) return [];
        return [
          {
            id: String(r.id),
            steamId64: String(r.recipient_steam_id64),
            type,
            attempts: Number(r.dm_attempts) || 0,
          },
        ];
      });
    },
    async resolveRecipient(steamId64) {
      const { data, error } = await db
        .from("discord_links")
        .select("*")
        .eq("steam_id64", steamId64)
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw new Error(`Inbox DM recipient lookup failed: ${error.message}`);
      // Only someone who confirmed that this Steam account is theirs.
      if (!readLinkRow(data).steamId64 || data?.belteez_member !== true) return null;
      return { discordUserId: String(data.discord_user_id) };
    },
    async claim(id) {
      const { data, error } = await db
        .from("inbox_items")
        .update({ dm_status: "claimed" })
        .eq("id", id)
        .eq("dm_status", "pending")
        .select("id");
      if (error) throw new Error(`Inbox DM claim failed: ${error.message}`);
      return (data?.length ?? 0) > 0;
    },
    async release(id) {
      const { data: row } = await db
        .from("inbox_items")
        .select("dm_attempts")
        .eq("id", id)
        .maybeSingle();
      await setStatus(
        id,
        { dm_status: "pending", dm_attempts: (Number(row?.dm_attempts) || 0) + 1 },
        "release"
      );
    },
    async markSent(id) {
      await setStatus(id, { dm_status: "sent", dm_sent_at: new Date().toISOString() }, "sent update");
    },
    async markSkipped(id) {
      await setStatus(id, { dm_status: "skipped" }, "skipped update");
    },
    async markBlocked(id) {
      await setStatus(id, { dm_status: "blocked" }, "blocked update");
    },
    async sendDm(discordUserId, content) {
      try {
        const user = await client.users.fetch(discordUserId);
        await user.send({ content });
        return "ok";
      } catch (err) {
        const code = (err as { code?: unknown })?.code;
        if (code === DISCORD_CANNOT_DM) return "blocked";
        console.error(`Inbox DM to ${discordUserId} failed:`, err);
        return "error";
      }
    },
  });

  const run = () => {
    tick()
      .then((r) => {
        if (r.sent || r.skippedItems || r.blocked || r.failed) {
          console.log(
            `Inbox DMs: ${r.sent} sent, ${r.skippedItems} skipped, ${r.blocked} blocked, ${r.failed} failed`
          );
        }
      })
      .catch((err) => console.error("Inbox DM tick failed:", err));
  };

  console.log("Inbox DM poller started.");
  run();
  setInterval(run, intervalMs).unref?.();
}
