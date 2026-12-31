import crypto from "node:crypto";
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
} from "discord.js";
import { getApiBaseUrl, getSupabaseClient } from "./config";

const LINK_TTL_MS = 10 * 60 * 1000;
export const CONNECT_BUTTON_ID = "sft:link";

export const CONNECT_FIRST = "Connect your Steam account first. It takes one sign-in on Steam's own page.";
export const CONNECT_AGAIN =
  "Connect your Steam account once more. The older connections were never checked with Steam, so they stopped counting.";

/** The secret the site knows too. */
export function sharedSecret(): string | null {
  return (
    process.env.DISCORD_LINK_SECRET?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || null
  );
}

export interface DiscordLink {
  /** Only when the person proved it by signing in with Steam. */
  steamId64: string | null;
  /** There is a connection from before that was asked. */
  unconfirmed: boolean;
}

/** Reads one row of `discord_links`. A row without `verified_at` could have been typed by anyone. */
export function readLinkRow(row: Record<string, unknown> | null | undefined): DiscordLink {
  const id = typeof row?.steam_id64 === "string" ? row.steam_id64.trim() : "";
  const confirmed = Boolean(row?.verified_at) && /^\d{17}$/.test(id);
  return { steamId64: confirmed ? id : null, unconfirmed: Boolean(row) && !confirmed };
}

export async function lookupLink(discordUserId: string): Promise<DiscordLink> {
  const db = getSupabaseClient();
  if (!db) throw new Error("The bot has no database settings.");
  const { data, error } = await db
    .from("discord_links")
    // Everything, so a database without `verified_at` means "not confirmed" and not an error.
    .select("*")
    .eq("discord_user_id", discordUserId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return readLinkRow(data);
}

/** What to tell someone without a confirmed connection. */
export const connectText = (link: DiscordLink): string =>
  link.unconfirmed ? CONNECT_AGAIN : CONNECT_FIRST;

/**
 * A reply that explains what is wrong. When it is about connecting Steam it gets a button. The
 * button gives everyone who presses it their own address, so it is safe in a public channel.
 */
export function problemReply(text: string) {
  const connect = text === CONNECT_FIRST || text === CONNECT_AGAIN;
  return {
    content: text,
    components: connect
      ? [
          new ActionRowBuilder<ButtonBuilder>().addComponents(
            new ButtonBuilder()
              .setCustomId(CONNECT_BUTTON_ID)
              .setLabel("Connect Steam")
              .setStyle(ButtonStyle.Danger)
          ),
        ]
      : [],
  };
}

export function signDiscordLinkToken(
  secret: string,
  discordUserId: string,
  discordUsername?: string | null
): string {
  const username = discordUsername?.trim().slice(0, 64);
  const payload = Buffer.from(
    JSON.stringify({
      discordUserId,
      ...(username ? { discordUsername: username } : {}),
      exp: Date.now() + LINK_TTL_MS,
    }),
    "utf8"
  ).toString("base64url");
  return `${payload}.${crypto.createHmac("sha256", secret).update(payload).digest("base64url")}`;
}

/** /link and the "Connect Steam" button. Only the person themselves sees the answer. */
export async function handleLink(
  interaction: ChatInputCommandInteraction | ButtonInteraction
): Promise<void> {
  const secret = sharedSecret();
  if (!secret) {
    await interaction.reply({
      content: "Connecting doesn't work right now. Sign in on https://steamft.com instead.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }
  const token = signDiscordLinkToken(secret, interaction.user.id, interaction.user.username);
  await interaction.reply({
    content:
      "**Connect your Steam account**\n" +
      "Sign in on Steam's own page. SteamFT never sees your password. " +
      "This button is only for you and works for 10 minutes.",
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setLabel("Sign in with Steam")
          .setStyle(ButtonStyle.Link)
          .setURL(`${getApiBaseUrl()}/api/auth/steam?discord_link=${encodeURIComponent(token)}`)
      ),
    ],
    flags: MessageFlags.Ephemeral,
  });
}

export async function handleUnlink(interaction: ChatInputCommandInteraction): Promise<void> {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const db = getSupabaseClient();
  if (!db) throw new Error("The bot has no database settings.");
  const { data, error } = await db
    .from("discord_links")
    .delete()
    .eq("discord_user_id", interaction.user.id)
    .select("discord_user_id");
  if (error) throw new Error(error.message);
  await interaction.editReply(
    data && data.length > 0
      ? "Your Steam account is no longer connected to Discord. Your family stays as it is. Type /link to connect again."
      : "Your Steam account isn't connected. Type /link to connect it."
  );
}
