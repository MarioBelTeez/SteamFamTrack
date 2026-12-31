import crypto from "node:crypto";
import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChatInputCommandInteraction,
  EmbedBuilder,
} from "discord.js";
import { EMBED_COLOR, formatMoney, getApiBaseUrl, getSupabaseClient, siteUrl } from "./config";
import { connectText, lookupLink, problemReply, type DiscordLink } from "./links";
import { isProfileRegion, type ProfileRegion } from "./profile-state";
import type { SavedFamilyData } from "./types";

const WRAPPED_TIMEOUT_MS = 22_000;
const OG_TIMEOUT_MS = 20_000;

interface PlayerWrappedSummary {
  year: number;
  steamId64: string;
  personaName: string;
  profileUrl: string;
  avatarUrl: string;
  steamLevel: number | null;
  region: string;
  totalGames: number;
  shareableGames: number;
  hasLastPlayedData: boolean;
  gamesTouchedInYear: number;
  shareableRawValue: number;
  totalLifetimeHours: number;
}

interface FamilyWrappedSummary {
  year: number;
  slug: string;
  familyName: string;
  region: string;
  memberCount: number;
  uniqueCatalogGames: number;
  uniqueCatalogValue: number;
  hasLastPlayedData: boolean;
  gamesTouchedInYear: number;
  combinedLifetimeHours: number;
  mvpContributor: {
    name: string;
    sharePercent: number;
    totalRawValue: number;
  } | null;
}

function publicWrappedUrl(): string {
  return siteUrl("/wrapped?utm_source=discord&utm_medium=wrapped_card");
}

function failureText(status: number | undefined): string {
  return status === 429
    ? "Too many people asked at once. Wait a few minutes, then try again."
    : "I could not make this Wrapped. Check that the Steam profile and game details are public, then try again in a few minutes.";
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

    const region = explicitRegion ?? famOrErr.region;
    const jsonUrl = new URL(`${getApiBaseUrl()}/api/wrapped/family`);
    jsonUrl.searchParams.set("slug", famOrErr.slug);
    jsonUrl.searchParams.set("region", region);
    jsonUrl.searchParams.set("token", token);

    const imgUrl = new URL(`${getApiBaseUrl()}/api/og/wrapped/family`);
    imgUrl.searchParams.set("slug", famOrErr.slug);
    imgUrl.searchParams.set("region", region);
    imgUrl.searchParams.set("token", token);

    const [jsonRes, imgRes] = await Promise.all([
      fetch(jsonUrl.toString(), {
        signal: AbortSignal.timeout(WRAPPED_TIMEOUT_MS),
      }).catch((err) => {
        console.error("Family Wrapped request failed:", err);
        return null;
      }),
      fetch(imgUrl.toString(), {
        signal: AbortSignal.timeout(OG_TIMEOUT_MS),
      }).catch(() => null),
    ]);

    const body = ((await jsonRes?.json().catch(() => null)) ?? {}) as {
      wrapped?: FamilyWrappedSummary;
      currencySymbol?: string;
      error?: string;
    };

    if (!jsonRes?.ok || !body.wrapped) {
      console.error("Family Wrapped failed:", jsonRes?.status, body.error);
      await interaction.editReply({ content: failureText(jsonRes?.status) });
      return;
    }

    const w = body.wrapped;
    const sym = body.currencySymbol || "$";
    const touchedPart = w.hasLastPlayedData
      ? `**${w.gamesTouchedInYear}** games were played in ${w.year}.\n`
      : "";
    const mvpPart = w.mvpContributor
      ? `\n**${w.mvpContributor.name}** brings the most: ${w.mvpContributor.sharePercent}% of the value of all members' games.`
      : "";

    const embed = new EmbedBuilder()
      .setColor(EMBED_COLOR)
      .setTitle(`${w.familyName}: Steam Family Wrapped ${w.year}`)
      .setDescription(
        `${touchedPart}**${w.uniqueCatalogGames}** different games worth **${formatMoney(w.uniqueCatalogValue, sym)}** at full price.\n` +
          `**${w.combinedLifetimeHours.toLocaleString("en-US")}** hours played by all members, all years.${mvpPart}`
      )
      .setFooter({
        text: `SteamFT. ${w.memberCount} members. Prices: ${w.region.toUpperCase()}`,
      })
      .setTimestamp();

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setLabel("See your 2026 Wrapped")
        .setStyle(ButtonStyle.Link)
        .setURL(publicWrappedUrl())
    );

    if (imgRes && imgRes.ok) {
      const buf = Buffer.from(await imgRes.arrayBuffer());
      const file = new AttachmentBuilder(buf, {
        name: "steamft-family-wrapped-2026.png",
      });
      embed.setImage("attachment://steamft-family-wrapped-2026.png");
      await interaction.editReply({
        embeds: [embed],
        files: [file],
        components: [row],
      });
      return;
    }

    await interaction.editReply({ embeds: [embed], components: [row] });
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

  const jsonUrl = new URL(`${getApiBaseUrl()}/api/wrapped/player`);
  jsonUrl.searchParams.set("query", query);
  jsonUrl.searchParams.set("region", region);

  const imgUrl = new URL(`${getApiBaseUrl()}/api/og/wrapped`);
  imgUrl.searchParams.set("query", query);
  imgUrl.searchParams.set("region", region);

  const [jsonRes, imgRes] = await Promise.all([
    fetch(jsonUrl.toString(), {
      signal: AbortSignal.timeout(WRAPPED_TIMEOUT_MS),
    }).catch((err) => {
      console.error("Player Wrapped request failed:", err);
      return null;
    }),
    fetch(imgUrl.toString(), {
      signal: AbortSignal.timeout(OG_TIMEOUT_MS),
    }).catch(() => null),
  ]);

  const body = ((await jsonRes?.json().catch(() => null)) ?? {}) as {
    wrapped?: PlayerWrappedSummary;
    currencySymbol?: string;
    error?: string;
  };

  if (!jsonRes?.ok || !body.wrapped) {
    console.error("Player Wrapped failed:", jsonRes?.status, body.error);
    await interaction.editReply({ content: failureText(jsonRes?.status) });
    return;
  }

  const w = body.wrapped;
  const sym = body.currencySymbol || "$";
  const touchedPart = w.hasLastPlayedData
    ? `**${w.gamesTouchedInYear}** games played in ${w.year}.\n`
    : "";

  const embed = new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setTitle(`${w.personaName}: Steam Wrapped ${w.year}`)
    .setURL(w.profileUrl)
    .setDescription(
      `${touchedPart}**${w.totalGames}** games. **${w.shareableGames}** of them can be shared with a Steam Family.\n` +
        `The games that can be shared are worth **${formatMoney(w.shareableRawValue, sym)}** at full price.\n` +
        `**${w.totalLifetimeHours.toLocaleString("en-US")}** hours played, all years.`
    )
    .setFooter({
      text: `SteamFT. Prices: ${w.region.toUpperCase()}`,
    })
    .setTimestamp();

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setLabel("See your 2026 Wrapped")
      .setStyle(ButtonStyle.Link)
      .setURL(publicWrappedUrl()),
    new ButtonBuilder()
      .setLabel("Steam profile")
      .setStyle(ButtonStyle.Link)
      .setURL(w.profileUrl)
  );

  if (imgRes && imgRes.ok) {
    const buf = Buffer.from(await imgRes.arrayBuffer());
    const file = new AttachmentBuilder(buf, {
      name: "steamft-wrapped-2026.png",
    });
    embed.setImage("attachment://steamft-wrapped-2026.png");
    await interaction.editReply({
      embeds: [embed],
      files: [file],
      components: [row],
    });
    return;
  }

  await interaction.editReply({ embeds: [embed], components: [row] });
}
