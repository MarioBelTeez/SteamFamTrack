import crypto from "node:crypto";
import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChatInputCommandInteraction,
} from "discord.js";
import { familyWrappedCard, playerWrappedCard, type Drawn, type FamilyWrapped, type PlayerWrapped } from "./cards";
import { getApiBaseUrl, getSupabaseClient, siteUrl } from "./config";
import { connectText, lookupLink, problemReply, type DiscordLink } from "./links";
import { isProfileRegion, type ProfileRegion } from "./profile-state";
import { drawCard } from "./site";
import type { SavedFamilyData } from "./types";

const WRAPPED_TIMEOUT_MS = 22_000;

function publicWrappedUrl(): string {
  return siteUrl("/wrapped?utm_source=discord&utm_medium=wrapped_card");
}

function failureText(status: number | undefined): string {
  return status === 429
    ? "Too many people asked at once. Wait a few minutes, then try again."
    : "I could not make this Wrapped. Check that the Steam profile and game details are public, then try again in a few minutes.";
}

/** What the site knows about a year, or the status when it didn't work. */
async function fetchWrapped<T>(path: string, params: Record<string, string>): Promise<T | { status?: number }> {
  const url = new URL(`${getApiBaseUrl()}${path}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(WRAPPED_TIMEOUT_MS) });
    const body = (await res.json().catch(() => ({}))) as { wrapped?: T; error?: string };
    if (res.ok && body.wrapped) return body.wrapped;
    console.error("Wrapped failed:", res.status, body.error);
    return { status: res.status };
  } catch (err) {
    console.error("Wrapped request failed:", err);
    return {};
  }
}

/** The picture with its buttons, or the same in words when it can't be drawn. */
async function sendWrapped(
  interaction: ChatInputCommandInteraction,
  { card, words }: Drawn,
  year: number,
  profileUrl?: string
): Promise<void> {
  const picture = await drawCard(card);
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setLabel(`See your ${year} Wrapped`)
      .setStyle(ButtonStyle.Link)
      .setURL(publicWrappedUrl()),
    ...(profileUrl
      ? [new ButtonBuilder().setLabel("Steam profile").setStyle(ButtonStyle.Link).setURL(profileUrl)]
      : [])
  );
  await interaction.editReply({
    content: picture ? "" : words.slice(0, 2000),
    files: picture
      ? [
          new AttachmentBuilder(picture, { name: `steamft-wrapped-${year}.png` }).setDescription(
            words.slice(0, 1024)
          ),
        ]
      : [],
    components: [row],
    allowedMentions: { parse: [] },
  });
}

function signWrappedFamilyToken(slug: string): string | null {
  const secret =
    process.env.DISCORD_LINK_SECRET?.trim() ||
    process.env.SESSION_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    "";
  if (secret.length < 16) return null;

  const payloadB64 = Buffer.from(
    JSON.stringify({
      purpose: "wrapped-family",
      slug,
      exp: Date.now() + 10 * 60 * 1000,
    }),
    "utf8"
  ).toString("base64url");

  const sigB64 = crypto
    .createHmac("sha256", secret)
    .update(payloadB64)
    .digest("base64url");

  return `${payloadB64}.${sigB64}`;
}

async function lookupPreferredRegion(steamId64: string): Promise<ProfileRegion | null> {
  const db = getSupabaseClient();
  if (!db) return null;
  const { data: pref } = await db
    .from("steam_preferences")
    .select("preferred_region")
    .eq("steam_id64", steamId64)
    .maybeSingle();
  const raw = pref?.preferred_region ? String(pref.preferred_region) : "";
  return isProfileRegion(raw) ? raw : null;
}

export async function handleWrapped(
  interaction: ChatInputCommandInteraction,
  resolveFamily: (
    discordUserId: string,
    familyFilter: string | null
  ) => Promise<SavedFamilyData | string>
): Promise<void> {
  const explicitMode = interaction.options.getString("mode")?.toLowerCase();
  const hasSoloOpt = Boolean(
    interaction.options.getUser("user") ||
      interaction.options.getString("steam")?.trim()
  );
  const mode = explicitMode || (hasSoloOpt ? "player" : "family");
  const rawRegion = interaction.options.getString("region");
  const explicitRegion =
    rawRegion && isProfileRegion(rawRegion) ? rawRegion : null;

  await interaction.deferReply();

  if (mode === "family") {
    const familyOpt = interaction.options.getString("family");
    const famOrErr = await resolveFamily(interaction.user.id, familyOpt);
    if (typeof famOrErr === "string") {
      await interaction.editReply(problemReply(famOrErr));
      return;
    }

    const token = signWrappedFamilyToken(famOrErr.slug);
    if (!token) {
      console.error("Family Wrapped has no signing secret (DISCORD_LINK_SECRET).");
      await interaction.editReply({
        content: "Family Wrapped does not work right now. Please try again later.",
      });
      return;
    }

    const wrapped = await fetchWrapped<FamilyWrapped>("/api/wrapped/family", {
      slug: famOrErr.slug,
      region: explicitRegion ?? famOrErr.region,
      token,
    });
    if (!("memberStandings" in wrapped)) {
      await interaction.editReply({ content: failureText(wrapped.status) });
      return;
    }
    await sendWrapped(interaction, familyWrappedCard(wrapped, famOrErr.emblem), wrapped.year);
    return;
  }

  // Player Wrapped mode
  const steamArg = interaction.options.getString("steam")?.trim() || null;
  const targetUser = interaction.options.getUser("user") ?? interaction.user;
  let link: DiscordLink | null = null;
  try {
    link = await lookupLink(targetUser.id);
  } catch (err) {
    console.error("Failed to read the Steam connection:", err);
  }

  const query = steamArg || link?.steamId64;
  if (!query) {
    if (!link) {
      await interaction.editReply({
        content: "I could not check the Steam connection right now. Try again in a few minutes.",
      });
      return;
    }
    await interaction.editReply(
      targetUser.id === interaction.user.id
        ? problemReply(connectText(link))
        : { content: `<@${targetUser.id}> has not connected Steam yet. Use the \`steam\` option with their Steam profile link.` }
    );
    return;
  }

  const region: ProfileRegion =
    explicitRegion ??
    (link?.steamId64 ? await lookupPreferredRegion(link.steamId64) : null) ??
    "ma";

  const wrapped = await fetchWrapped<PlayerWrapped>("/api/wrapped/player", { query, region });
  if (!("personaName" in wrapped)) {
    await interaction.editReply({ content: failureText(wrapped.status) });
    return;
  }
  await sendWrapped(interaction, playerWrappedCard(wrapped), wrapped.year, wrapped.profileUrl);
}
