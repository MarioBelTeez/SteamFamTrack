import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonInteraction,
  ButtonStyle,
  ChatInputCommandInteraction,
  EmbedBuilder,
  MessageFlags,
  StringSelectMenuBuilder,
  StringSelectMenuInteraction,
  type InteractionEditReplyOptions,
} from "discord.js";
import { EMBED_COLOR, formatMoney, getApiBaseUrl, getSupabaseClient } from "./config";
import {
  CooldownTracker,
  PROFILE_COMPARE_COOLDOWN_MS,
  PROFILE_EDIT_COOLDOWN_MS,
  buildProfileDiff,
  canEditCard,
  decodeProfileCustomId,
  encodeProfileCustomId,
  isCardExpired,
  isProfileRegion,
  type ProfileCardState,
  type ProfileRegion,
  type ProfileView,
} from "./profile-state";

const PROFILE_FETCH_TIMEOUT_MS = 20_000;
const OG_FETCH_TIMEOUT_MS = 18_000;
const CARD_FILE_NAME = "steam-profile.png";
const ACCENT_BLUE = 0x38bdf8;

const REGION_OPTIONS: Array<{ value: ProfileRegion; label: string; emoji: string }> = [
  { value: "ma", label: "MENA-USD (MA)", emoji: "🇲🇦" },
  { value: "us", label: "United States (US)", emoji: "🇺🇸" },
  { value: "eu", label: "Europe (EU)", emoji: "🇪🇺" },
  { value: "gb", label: "United Kingdom (GB)", emoji: "🇬🇧" },
  { value: "br", label: "Brazil (BR)", emoji: "🇧🇷" },
  { value: "jp", label: "Japan (JP)", emoji: "🇯🇵" },
];

const VIEW_BUTTONS: Array<{ view: ProfileView; label: string; emoji: string }> = [
  { view: "overview", label: "Overview", emoji: "📊" },
  { view: "value", label: "Most Valuable", emoji: "💎" },
  { view: "played", label: "Most Played", emoji: "⏱️" },
];

const editCooldown = new CooldownTracker(PROFILE_EDIT_COOLDOWN_MS);
const compareCooldown = new CooldownTracker(PROFILE_COMPARE_COOLDOWN_MS);
/** Messages currently being re-rendered — blocks double-click races on one card. */
const renderingMessages = new Set<string>();

interface ProfileGame {
  name: string;
  rawPrice: number;
  playtimeHours: number;
}

interface SteamProfile {
  steamId64: string;
  personaName: string;
  avatarUrl: string;
  profileUrl: string;
  steamLevel: number | null;
  region: string;
  totalGames: number;
  shareableGames: number;
  excludedGames: number;
  totalRawValue: number;
  shareableRawValue: number;
  avgGameValue: number;
  totalPlaytimeHours: number;
  topValueGames: ProfileGame[];
  topPlayedGames: ProfileGame[];
}

interface SteamProfileApiResponse {
  profile?: SteamProfile;
  currencySymbol?: string;
  error?: string;
}

type FetchedProfile = { profile: SteamProfile; symbol: string };

function publicSiteUrl(): string {
  const raw = process.env.STEAMFT_PUBLIC_URL?.trim() || "https://steamft.com";
  return raw.replace(/\/+$/, "");
}

function siteLink(): string {
  return `${publicSiteUrl()}/?utm_source=discord&utm_medium=profile_card`;
}

async function fetchProfile(steamQuery: string, region: ProfileRegion): Promise<FetchedProfile> {
  const url = new URL(`${getApiBaseUrl()}/api/steam/profile`);
  url.searchParams.set("query", steamQuery);
  url.searchParams.set("region", region);

  const res = await fetch(url.toString(), {
    signal: AbortSignal.timeout(PROFILE_FETCH_TIMEOUT_MS),
  });
  const data = (await res.json().catch(() => ({}))) as SteamProfileApiResponse;
  if (!res.ok || !data.profile) {
    throw new Error(data.error || `Could not load Steam profile (${res.status}).`);
  }
  return { profile: data.profile, symbol: data.currencySymbol || "$" };
}

async function fetchCardImage(state: ProfileCardState): Promise<Buffer | null> {
  const url = new URL(`${getApiBaseUrl()}/api/og/profile`);
  url.searchParams.set("query", state.steamId64);
  url.searchParams.set("region", state.region);
  url.searchParams.set("view", state.view);
  try {
    const res = await fetch(url.toString(), {
      signal: AbortSignal.timeout(OG_FETCH_TIMEOUT_MS),
    });
    if (!res.ok) {
      console.error(`/api/og/profile returned ${res.status}`);
      return null;
    }
    return Buffer.from(await res.arrayBuffer());
  } catch (err) {
    console.error("Failed to fetch /api/og/profile image:", err);
    return null;
  }
}

function buildComponents(state: ProfileCardState, profileUrl: string) {
  const viewRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    VIEW_BUTTONS.map((b) =>
      new ButtonBuilder()
        .setCustomId(encodeProfileCustomId("v", { ...state, view: b.view }))
        .setLabel(b.label)
        .setEmoji(b.emoji)
        .setStyle(b.view === state.view ? ButtonStyle.Primary : ButtonStyle.Secondary)
        .setDisabled(b.view === state.view)
    )
  );

  const regionRow = new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(encodeProfileCustomId("r", state))
      .setPlaceholder("Switch pricing region")
      .addOptions(
        REGION_OPTIONS.map((o) => ({
          label: o.label,
          value: o.value,
          emoji: o.emoji,
          default: o.value === state.region,
        }))
      )
  );

  const actionRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(encodeProfileCustomId("c", state))
      .setLabel("Compare with Me")
      .setEmoji("⚔️")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(encodeProfileCustomId("a", state))
      .setLabel("Launch Activity")
      .setEmoji("🎮")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setLabel("steamft.com").setStyle(ButtonStyle.Link).setURL(siteLink()),
    new ButtonBuilder().setLabel("Steam Profile").setStyle(ButtonStyle.Link).setURL(profileUrl)
  );

  return [viewRow, regionRow, actionRow];
}

function buildEmbed(p: SteamProfile, sym: string, state: ProfileCardState): EmbedBuilder {
  const levelLabel = p.steamLevel !== null ? ` · LVL ${p.steamLevel}` : "";
  const viewLabel = VIEW_BUTTONS.find((b) => b.view === state.view)?.label ?? "Overview";
  return new EmbedBuilder()
    .setColor(state.view === "played" ? ACCENT_BLUE : EMBED_COLOR)
    .setTitle(`🎮 ${p.personaName}${levelLabel}`)
    .setURL(p.profileUrl)
    .setDescription(
      `**${formatMoney(p.totalRawValue, sym)}** raw catalog value · **${p.shareableGames}/${p.totalGames}** shareable games · **${p.totalPlaytimeHours.toLocaleString()}h** played`
    )
    .setFooter({
      text: `steamft.com · ${viewLabel} · ${state.region.toUpperCase()} · Avg ${formatMoney(p.avgGameValue, sym)}/game`,
    })
    .setTimestamp();
}

function addFallbackFields(embed: EmbedBuilder, p: SteamProfile, sym: string, view: ProfileView) {
  if (p.avatarUrl) embed.setThumbnail(p.avatarUrl);
  if (view !== "played" && p.topValueGames.length > 0) {
    embed.addFields({
      name: "Top Valuable Games",
      value: p.topValueGames
        .slice(0, 5)
        .map((g, i) => `${i + 1}. **${g.name}** — ${formatMoney(g.rawPrice, sym)}`)
        .join("\n"),
      inline: true,
    });
  }
  if (view !== "value" && p.topPlayedGames.length > 0) {
    embed.addFields({
      name: "Most Played Games",
      value: p.topPlayedGames
        .slice(0, 5)
        .map((g, i) => `${i + 1}. **${g.name}** — ${g.playtimeHours}h`)
        .join("\n"),
      inline: true,
    });
  }
}

/** Builds the full card message (embed + PNG + controls). Falls back to text fields if the PNG fails. */
async function buildProfileMessage(
  fetched: FetchedProfile,
  state: ProfileCardState,
  image: Buffer | null
): Promise<InteractionEditReplyOptions> {
  const { profile: p, symbol } = fetched;
  const embed = buildEmbed(p, symbol, state);
  const components = buildComponents(state, p.profileUrl);

  if (image) {
    embed.setImage(`attachment://${CARD_FILE_NAME}`);
    return {
      embeds: [embed],
      files: [new AttachmentBuilder(image, { name: CARD_FILE_NAME })],
      attachments: [],
      components,
    };
  }

  addFallbackFields(embed, p, symbol, state.view);
  return { embeds: [embed], files: [], attachments: [], components };
}

async function lookupLinkedSteam(discordUserId: string) {
  const db = getSupabaseClient();
  if (!db) return { db: null, steamId64: null, steamInput: null } as const;
  const { data } = await db
    .from("discord_links")
    .select("steam_id64, steam_input")
    .eq("discord_user_id", discordUserId)
    .maybeSingle();
  return {
    db,
    steamId64: data?.steam_id64 ? String(data.steam_id64) : null,
    steamInput: data?.steam_input ? String(data.steam_input) : null,
  } as const;
}

async function lookupPreferredRegion(steamId64: string): Promise<ProfileRegion | null> {
  const db = getSupabaseClient();
  if (!db) return null;
  const { data } = await db
    .from("steam_preferences")
    .select("preferred_region")
    .eq("steam_id64", steamId64)
    .maybeSingle();
  return isProfileRegion(data?.preferred_region) ? data.preferred_region : null;
}

// ---------------------------------------------------------------------------
// /profile slash command
// ---------------------------------------------------------------------------

export async function handleProfile(interaction: ChatInputCommandInteraction): Promise<void> {
  await interaction.deferReply();

  const targetUser = interaction.options.getUser("user");
  const explicitSteam = interaction.options.getString("steam")?.trim() || null;
  const regionOpt = interaction.options.getString("region")?.trim() || null;
  let region: ProfileRegion | null = isProfileRegion(regionOpt) ? regionOpt : null;
  let steamQuery = explicitSteam;

  if (!steamQuery) {
    const link = await lookupLinkedSteam(targetUser?.id ?? interaction.user.id);
    if (!link.db) {
      await interaction.editReply(
        "Supabase is not configured on this bot. Pass a `steam` profile URL/SteamID64 directly."
      );
      return;
    }
    steamQuery = link.steamId64 || link.steamInput;
    if (!steamQuery) {
      await interaction.editReply(
        targetUser && targetUser.id !== interaction.user.id
          ? `**${targetUser.username}** hasn't linked their Steam account yet. They can run \`/link\` or you can pass the \`steam\` option directly.`
          : "Link your Steam account first with `/link`, or pass a Steam URL / vanity name in the `steam` option."
      );
      return;
    }
    if (!region && link.steamId64) region = await lookupPreferredRegion(link.steamId64);
  }

  const effectiveRegion: ProfileRegion = region ?? "ma";

  let fetched: FetchedProfile;
  try {
    fetched = await fetchProfile(steamQuery, effectiveRegion);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Network error";
    await interaction.editReply(`Failed to load Steam profile: ${msg}`);
    return;
  }

  const state: ProfileCardState = {
    ownerId: interaction.user.id,
    steamId64: fetched.profile.steamId64,
    region: effectiveRegion,
    view: "overview",
  };
  const image = await fetchCardImage(state);
  await interaction.editReply(await buildProfileMessage(fetched, state, image));
}

// ---------------------------------------------------------------------------
// Card components (buttons + region select)
// ---------------------------------------------------------------------------

type ProfileComponentInteraction = ButtonInteraction | StringSelectMenuInteraction;

async function replyEphemeral(interaction: ProfileComponentInteraction, content: string) {
  if (interaction.deferred || interaction.replied) {
    await interaction.followUp({ content, flags: MessageFlags.Ephemeral });
  } else {
    await interaction.reply({ content, flags: MessageFlags.Ephemeral });
  }
}

export async function handleProfileComponent(interaction: ProfileComponentInteraction): Promise<void> {
  const decoded = decodeProfileCustomId(interaction.customId);
  if (!decoded) {
    await replyEphemeral(interaction, "This card control is invalid. Run `/profile` again.");
    return;
  }

  if (decoded.action === "a") {
    await handleLaunchActivity(interaction);
    return;
  }

  if (isCardExpired(interaction.message.createdTimestamp)) {
    // Strip the stale controls so nobody else trips over them, then explain.
    await interaction.update({ components: [] }).catch(() => undefined);
    await replyEphemeral(interaction, "⌛ This card's controls expired. Run `/profile` for a fresh one.");
    return;
  }

  if (decoded.action === "c") {
    await handleCompare(interaction, decoded);
    return;
  }

  // v / r — these re-render the shared message, so only the owner may do it.
  if (!canEditCard(interaction.user.id, decoded.ownerId)) {
    await replyEphemeral(
      interaction,
      `🔒 Only <@${decoded.ownerId}> can flip this card. Run \`/profile\` for your own, or tap **Compare with Me**.`
    );
    return;
  }

  // For "v" the encoded view is the target view; for "r" the target region comes from the select.
  const { ownerId, steamId64, region, view } = decoded;
  let nextRegion: ProfileRegion = region;
  if (decoded.action === "r") {
    const picked = interaction.isStringSelectMenu() ? interaction.values[0] : null;
    if (!isProfileRegion(picked)) {
      await replyEphemeral(interaction, "Unknown region.");
      return;
    }
    nextRegion = picked;
  }

  await rerenderCard(interaction, { ownerId, steamId64, region: nextRegion, view });
}

async function rerenderCard(interaction: ProfileComponentInteraction, next: ProfileCardState) {
  const messageId = interaction.message.id;
  if (renderingMessages.has(messageId)) {
    await replyEphemeral(interaction, "⏳ Still rendering the last change — give it a second.");
    return;
  }
  const cd = editCooldown.hit(interaction.user.id);
  if (!cd.ok) {
    await replyEphemeral(interaction, `⏳ Slow down — try again in ${Math.ceil(cd.retryInMs / 1000)}s.`);
    return;
  }

  renderingMessages.add(messageId);
  try {
    await interaction.deferUpdate();
    const [fetched, image] = await Promise.all([
      fetchProfile(next.steamId64, next.region),
      fetchCardImage(next),
    ]);
    await interaction.editReply(await buildProfileMessage(fetched, next, image));
  } catch (err) {
    console.error("Failed to re-render /profile card:", err);
    const msg = err instanceof Error ? err.message : "Unknown error";
    await replyEphemeral(interaction, `Couldn't update the card: ${msg}`).catch(() => undefined);
  } finally {
    renderingMessages.delete(messageId);
  }
}

async function handleCompare(interaction: ProfileComponentInteraction, state: ProfileCardState) {
  const cd = compareCooldown.hit(interaction.user.id);
  if (!cd.ok) {
    await replyEphemeral(interaction, `⏳ Compare is on cooldown — try again in ${Math.ceil(cd.retryInMs / 1000)}s.`);
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const link = await lookupLinkedSteam(interaction.user.id);
  const mySteam = link.steamId64 || link.steamInput;
  if (!mySteam) {
    await interaction.editReply("Link your Steam account with `/link` first, then tap **Compare with Me** again.");
    return;
  }
  if (link.steamId64 === state.steamId64) {
    await interaction.editReply("That's your own card — share it and let someone else hit **Compare with Me**. 😎");
    return;
  }

  let mine: FetchedProfile;
  let theirs: FetchedProfile;
  try {
    [mine, theirs] = await Promise.all([
      fetchProfile(mySteam, state.region),
      fetchProfile(state.steamId64, state.region),
    ]);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Network error";
    await interaction.editReply(`Couldn't load both profiles: ${msg}`);
    return;
  }

  const diff = buildProfileDiff(mine.profile, theirs.profile, theirs.symbol);
  const mark = (w: string, side: "mine" | "theirs") => (w === side ? " 🏆" : "");
  const embed = new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setTitle(`⚔️ ${mine.profile.personaName} vs ${theirs.profile.personaName}`)
    .setDescription(`**${diff.verdict}** · ${state.region.toUpperCase()} pricing`)
    .addFields(
      { name: "Stat", value: diff.rows.map((r) => r.label).join("\n"), inline: true },
      {
        name: `You (${mine.profile.personaName})`.slice(0, 256),
        value: diff.rows.map((r) => `${r.mine}${mark(r.winner, "mine")}`).join("\n"),
        inline: true,
      },
      {
        name: theirs.profile.personaName.slice(0, 256),
        value: diff.rows.map((r) => `${r.theirs}${mark(r.winner, "theirs")}`).join("\n"),
        inline: true,
      },
      { name: "Δ (you − them)", value: diff.rows.map((r) => `\`${r.label}\` ${r.delta}`).join("\n") }
    )
    .setFooter({ text: "steamft.com · Compare with Me" })
    .setTimestamp();

  await interaction.editReply({
    embeds: [embed],
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setLabel("Track your Steam Family on steamft.com").setStyle(ButtonStyle.Link).setURL(siteLink())
      ),
    ],
  });
}

async function handleLaunchActivity(interaction: ProfileComponentInteraction) {
  try {
    await interaction.launchActivity();
  } catch (err) {
    // Activities can't launch in every context (e.g. some DMs / user-installed contexts).
    console.warn("launchActivity failed, falling back to link:", err instanceof Error ? err.message : err);
    await replyEphemeral(
      interaction,
      `Couldn't launch the SteamFT Activity here. Open it on the web instead: ${siteLink()}`
    ).catch(() => undefined);
  }
}
