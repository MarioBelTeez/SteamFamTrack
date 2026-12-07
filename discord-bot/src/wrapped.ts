import crypto from "node:crypto";
import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChatInputCommandInteraction,
  EmbedBuilder,
} from "discord.js";
import { EMBED_COLOR, formatMoney, getApiBaseUrl, getSupabaseClient } from "./config";
import { isProfileRegion, type ProfileRegion } from "./profile-state";
import type { SavedFamilyData } from "./types";

const WRAPPED_TIMEOUT_MS = 22_000;
const OG_TIMEOUT_MS = 20_000;
const ACCENT_AMBER = 0xf59e0b;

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
  archetype: { title: string; subtitle: string };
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
  const raw = process.env.STEAMFT_PUBLIC_URL?.trim() || "https://steamft.com";
  return `${raw.replace(/\/+$/, "")}/wrapped?utm_source=discord&utm_medium=wrapped_card`;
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

async function lookupLinkedSteam(discordUserId: string): Promise<{
  steamId64: string | null;
  steamInput: string | null;
  preferredRegion: ProfileRegion | null;
}> {
  const db = getSupabaseClient();
  if (!db) {
    return { steamId64: null, steamInput: null, preferredRegion: null };
  }
  const { data } = await db
    .from("discord_links")
    .select("steam_id64, steam_input")
    .eq("discord_user_id", discordUserId)
    .maybeSingle();

  const steamId64 = data?.steam_id64 ? String(data.steam_id64) : null;
  const steamInput = data?.steam_input ? String(data.steam_input) : null;

  let preferredRegion: ProfileRegion | null = null;
  if (steamId64) {
    const { data: pref } = await db
      .from("steam_preferences")
      .select("preferred_region")
      .eq("steam_id64", steamId64)
      .maybeSingle();
    const raw = pref?.preferred_region ? String(pref.preferred_region) : "";
    if (isProfileRegion(raw)) preferredRegion = raw;
  }

  return { steamId64, steamInput, preferredRegion };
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
      await interaction.editReply({ content: famOrErr });
      return;
    }

    const token = signWrappedFamilyToken(famOrErr.slug);
    if (!token) {
      await interaction.editReply({
        content:
          "Wrapped signing secret is not configured on this bot (`DISCORD_LINK_SECRET` / `SUPABASE_SERVICE_ROLE_KEY`).",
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
      }),
      fetch(imgUrl.toString(), {
        signal: AbortSignal.timeout(OG_TIMEOUT_MS),
      }).catch(() => null),
    ]);

    const body = (await jsonRes.json().catch(() => ({}))) as {
      wrapped?: FamilyWrappedSummary;
      currencySymbol?: string;
      error?: string;
    };

    if (!jsonRes.ok || !body.wrapped) {
      await interaction.editReply({
        content: body.error || `Could not build Family Wrapped (${jsonRes.status}).`,
      });
      return;
    }

    const w = body.wrapped;
    const sym = body.currencySymbol || "$";
    const touchedPart = w.hasLastPlayedData
      ? `**${w.gamesTouchedInYear}** titles booted in ${w.year} · `
      : "";
    const mvpPart = w.mvpContributor
      ? `\n🏆 **Squad MVP:** ${w.mvpContributor.name} (${w.mvpContributor.sharePercent}% share)`
      : "";

    const embed = new EmbedBuilder()
      .setColor(ACCENT_AMBER)
      .setTitle(`✨ ${w.familyName} — ${w.year} Steam Family Wrapped`)
      .setDescription(
        `${touchedPart}**${formatMoney(w.uniqueCatalogValue, sym)}** shared pool (${w.uniqueCatalogGames} games) · **${w.combinedLifetimeHours.toLocaleString()}h** squad lifetime${mvpPart}`
      )
      .setFooter({
        text: `steamft.com/wrapped · ${w.memberCount} active members · ${w.region.toUpperCase()}`,
      })
      .setTimestamp();

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setLabel("Get Your 2026 Wrapped")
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
  const linked = await lookupLinkedSteam(targetUser.id);

  const query = steamArg || linked.steamId64 || linked.steamInput;
  if (!query) {
    const who =
      targetUser.id === interaction.user.id
        ? "Link your Steam account first with `/link` or pass `steam:<profile URL or ID>`."
        : `<@${targetUser.id}> hasn't linked a Steam account yet — pass \`steam:<profile URL or ID>\` instead.`;
    await interaction.editReply({ content: who });
    return;
  }

  const region: ProfileRegion =
    explicitRegion ?? linked.preferredRegion ?? "ma";

  const jsonUrl = new URL(`${getApiBaseUrl()}/api/wrapped/player`);
  jsonUrl.searchParams.set("query", query);
  jsonUrl.searchParams.set("region", region);

  const imgUrl = new URL(`${getApiBaseUrl()}/api/og/wrapped`);
  imgUrl.searchParams.set("query", query);
  imgUrl.searchParams.set("region", region);

  const [jsonRes, imgRes] = await Promise.all([
    fetch(jsonUrl.toString(), {
      signal: AbortSignal.timeout(WRAPPED_TIMEOUT_MS),
    }),
    fetch(imgUrl.toString(), {
      signal: AbortSignal.timeout(OG_TIMEOUT_MS),
    }).catch(() => null),
  ]);

  const body = (await jsonRes.json().catch(() => ({}))) as {
    wrapped?: PlayerWrappedSummary;
    currencySymbol?: string;
    error?: string;
  };

  if (!jsonRes.ok || !body.wrapped) {
    await interaction.editReply({
      content: body.error || `Could not build Steam Wrapped (${jsonRes.status}).`,
    });
    return;
  }

  const w = body.wrapped;
  const sym = body.currencySymbol || "$";
  const touchedPart = w.hasLastPlayedData
    ? `**${w.gamesTouchedInYear}** games booted in ${w.year} · `
    : "";

  const embed = new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setTitle(`✨ ${w.personaName} — ${w.year} Steam Wrapped`)
    .setURL(w.profileUrl)
    .setDescription(
      `**${w.archetype.title}** — *${w.archetype.subtitle}*\n${touchedPart}**${formatMoney(w.shareableRawValue, sym)}** shareable pool (${w.shareableGames}/${w.totalGames} games) · **${w.totalLifetimeHours.toLocaleString()}h** lifetime`
    )
    .setFooter({
      text: `steamft.com/wrapped · ${w.region.toUpperCase()}`,
    })
    .setTimestamp();

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setLabel("Get Your 2026 Wrapped")
      .setStyle(ButtonStyle.Link)
      .setURL(publicWrappedUrl()),
    new ButtonBuilder()
      .setLabel("Steam Profile")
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
