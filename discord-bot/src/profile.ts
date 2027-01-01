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
import { profileCard, type SteamProfile } from "./cards";
import { EMBED_COLOR, getApiBaseUrl, getSupabaseClient, siteUrl } from "./config";
import { connectText, lookupLink, problemReply, type DiscordLink } from "./links";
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
import { drawCard } from "./site";

const PROFILE_FETCH_TIMEOUT_MS = 20_000;
const CARD_FILE_NAME = "steam-profile.png";

const REGION_OPTIONS: Array<{ value: ProfileRegion; label: string }> = [
  { value: "ma", label: "Morocco and Middle East (US dollars)" },
  { value: "us", label: "United States" },
  { value: "eu", label: "Europe" },
  { value: "gb", label: "United Kingdom" },
  { value: "br", label: "Brazil" },
  { value: "jp", label: "Japan" },
];

/** "overview" is what older cards open with. It shows the most played games too. */
const VIEW_BUTTONS: Array<{ view: ProfileView; label: string }> = [
  { view: "played", label: "Most played" },
  { view: "value", label: "Most expensive" },
];

const CHECK_FAILED = "I could not check your Steam connection right now. Try again in a few minutes.";
const PROFILE_FAILED =
  "I could not read this Steam profile. Check that the profile and game details are public on Steam, then try again.";

const regionName = (region: ProfileRegion): string =>
  REGION_OPTIONS.find((o) => o.value === region)?.label ?? region.toUpperCase();

const editCooldown = new CooldownTracker(PROFILE_EDIT_COOLDOWN_MS);
const compareCooldown = new CooldownTracker(PROFILE_COMPARE_COOLDOWN_MS);
/** Messages currently being re-rendered — blocks double-click races on one card. */
const renderingMessages = new Set<string>();

interface SteamProfileApiResponse {
  profile?: SteamProfile;
  currencySymbol?: string;
  error?: string;
}

type FetchedProfile = { profile: SteamProfile; symbol: string };

function siteLink(): string {
  return siteUrl("/?utm_source=discord&utm_medium=profile_card");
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

function buildComponents(state: ProfileCardState, profileUrl: string) {
  const shown = state.view === "value" ? "value" : "played";
  const viewRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    VIEW_BUTTONS.map((b) =>
      new ButtonBuilder()
        .setCustomId(encodeProfileCustomId("v", { ...state, view: b.view }))
        .setLabel(b.label)
        .setStyle(b.view === shown ? ButtonStyle.Danger : ButtonStyle.Secondary)
        .setDisabled(b.view === shown)
    )
  );

  const regionRow = new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(encodeProfileCustomId("r", state))
      .setPlaceholder("Choose a country for prices")
      .addOptions(
        REGION_OPTIONS.map((o) => ({
          label: o.label,
          value: o.value,
          default: o.value === state.region,
        }))
      )
  );

  const actionRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(encodeProfileCustomId("c", state))
      .setLabel("Compare with me")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(encodeProfileCustomId("a", state))
      .setLabel("Open SteamFT")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setLabel("Steam profile").setStyle(ButtonStyle.Link).setURL(profileUrl)
  );

  return [viewRow, regionRow, actionRow];
}

/** The picture with its buttons, or the same in words when it can't be drawn. */
async function buildProfileMessage(
  { profile, symbol }: FetchedProfile,
  state: ProfileCardState
): Promise<InteractionEditReplyOptions> {
  const { card, words } = profileCard(profile, symbol, state.view === "value" ? "value" : "played");
  const picture = await drawCard(card);
  return {
    content: picture ? "" : words.slice(0, 2000),
    embeds: [],
    attachments: [],
    files: picture
      ? [new AttachmentBuilder(picture, { name: CARD_FILE_NAME }).setDescription(words.slice(0, 1024))]
      : [],
    components: buildComponents(state, profile.profileUrl),
    allowedMentions: { parse: [] },
  };
}

/** null when the check itself failed. */
async function checkLink(discordUserId: string): Promise<DiscordLink | null> {
  try {
    return await lookupLink(discordUserId);
  } catch (err) {
    console.error("Failed to read the Steam connection:", err);
    return null;
  }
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
    const link = await checkLink(targetUser?.id ?? interaction.user.id);
    if (!link) {
      await interaction.editReply(CHECK_FAILED);
      return;
    }
    steamQuery = link.steamId64;
    if (!steamQuery) {
      await interaction.editReply(
        targetUser && targetUser.id !== interaction.user.id
          ? `**${targetUser.username}** has not connected Steam yet. Use the \`steam\` option with their Steam profile link.`
          : problemReply(connectText(link))
      );
      return;
    }
    if (!region) region = await lookupPreferredRegion(steamQuery);
  }

  const effectiveRegion: ProfileRegion = region ?? "ma";

  let fetched: FetchedProfile;
  try {
    fetched = await fetchProfile(steamQuery, effectiveRegion);
  } catch (err) {
    console.error("Failed to load a Steam profile:", err);
    await interaction.editReply(PROFILE_FAILED);
    return;
  }

  const state: ProfileCardState = {
    ownerId: interaction.user.id,
    steamId64: fetched.profile.steamId64,
    region: effectiveRegion,
    view: "played",
  };
  await interaction.editReply(await buildProfileMessage(fetched, state));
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
    await replyEphemeral(interaction, "This button does not work any more. Type `/profile` to get a new card.");
    return;
  }

  if (decoded.action === "a") {
    await handleLaunchActivity(interaction);
    return;
  }

  if (isCardExpired(interaction.message.createdTimestamp)) {
    // Strip the stale controls so nobody else trips over them, then explain.
    await interaction.update({ components: [] }).catch(() => undefined);
    await replyEphemeral(interaction, "These buttons are too old. Type `/profile` to get a new card.");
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
      `Only <@${decoded.ownerId}> can change this card. Type \`/profile\` to get your own, or press **Compare with me**.`
    );
    return;
  }

  // For "v" the encoded view is the target view; for "r" the target region comes from the select.
  const { ownerId, steamId64, region, view } = decoded;
  let nextRegion: ProfileRegion = region;
  if (decoded.action === "r") {
    const picked = interaction.isStringSelectMenu() ? interaction.values[0] : null;
    if (!isProfileRegion(picked)) {
      await replyEphemeral(interaction, "I do not know this country. Choose one from the list.");
      return;
    }
    nextRegion = picked;
  }

  await rerenderCard(interaction, { ownerId, steamId64, region: nextRegion, view });
}

async function rerenderCard(interaction: ProfileComponentInteraction, next: ProfileCardState) {
  const messageId = interaction.message.id;
  if (renderingMessages.has(messageId)) {
    await replyEphemeral(interaction, "Your last change is still loading. Wait a moment.");
    return;
  }
  const cd = editCooldown.hit(interaction.user.id);
  if (!cd.ok) {
    await replyEphemeral(interaction, `Please wait ${Math.ceil(cd.retryInMs / 1000)} seconds, then try again.`);
    return;
  }

  renderingMessages.add(messageId);
  try {
    await interaction.deferUpdate();
    const fetched = await fetchProfile(next.steamId64, next.region);
    await interaction.editReply(await buildProfileMessage(fetched, next));
  } catch (err) {
    console.error("Failed to re-render /profile card:", err);
    await replyEphemeral(interaction, "I could not update the card. Try again in a minute.").catch(
      () => undefined
    );
  } finally {
    renderingMessages.delete(messageId);
  }
}

async function handleCompare(interaction: ProfileComponentInteraction, state: ProfileCardState) {
  const cd = compareCooldown.hit(interaction.user.id);
  if (!cd.ok) {
    await replyEphemeral(interaction, `Please wait ${Math.ceil(cd.retryInMs / 1000)} seconds before you compare again.`);
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const link = await checkLink(interaction.user.id);
  if (!link) {
    await interaction.editReply(CHECK_FAILED);
    return;
  }
  const mySteam = link.steamId64;
  if (!mySteam) {
    await interaction.editReply(problemReply(connectText(link)));
    return;
  }
  if (mySteam === state.steamId64) {
    await interaction.editReply("This is your own card. Ask a friend to press **Compare with me**.");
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
    console.error("Failed to load both Steam profiles:", err);
    await interaction.editReply(
      "I could not read both Steam profiles. Check that both are public on Steam, then try again."
    );
    return;
  }

  const diff = buildProfileDiff(mine.profile, theirs.profile, theirs.symbol);
  const mark = (value: string, w: string, side: "mine" | "theirs") =>
    w === side ? `**${value}**` : value;
  const embed = new EmbedBuilder()
    .setColor(EMBED_COLOR)
    .setTitle(`${mine.profile.personaName} and ${theirs.profile.personaName}`)
    .setDescription(`**${diff.verdict}**\nThe higher number is in bold. Prices: ${regionName(state.region)}.`)
    .addFields(
      { name: "What", value: diff.rows.map((r) => r.label).join("\n"), inline: true },
      {
        name: `You (${mine.profile.personaName})`.slice(0, 256),
        value: diff.rows.map((r) => mark(r.mine, r.winner, "mine")).join("\n"),
        inline: true,
      },
      {
        name: theirs.profile.personaName.slice(0, 256),
        value: diff.rows.map((r) => mark(r.theirs, r.winner, "theirs")).join("\n"),
        inline: true,
      },
      { name: "Your number minus theirs", value: diff.rows.map((r) => `${r.label}: ${r.delta}`).join("\n") }
    )
    .setFooter({ text: "SteamFT" })
    .setTimestamp();

  await interaction.editReply({
    embeds: [embed],
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setLabel("See your Steam Family on SteamFT").setStyle(ButtonStyle.Link).setURL(siteLink())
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
      `I could not open SteamFT inside Discord here. Open it in your browser: ${siteLink()}`
    ).catch(() => undefined);
  }
}
