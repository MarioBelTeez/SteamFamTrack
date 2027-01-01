import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
} from "discord.js";
import {
  boardCard,
  boughtText,
  gameCard,
  kosCard,
  leaderboardCard,
  monthlyCard,
  owesCard,
  placeCard,
  seatsCard,
  swapCard,
  waitingText,
  type CheckedGame,
  type Drawn,
} from "./cards";
import { getApiBaseUrl, siteUrl } from "./config";
import {
  findMemberLibrary,
  resolveFamilyForDiscordUser,
  resolveFamilyOf,
  runAnalyze,
  simulateSwap,
} from "./families";
import { CONNECT_BUTTON_ID, connectText, handleLink, handleUnlink, lookupLink, problemReply } from "./links";
import { handleProfile } from "./profile";
import { CooldownTracker } from "./profile-state";
import { drawCard, fetchBoards, fetchReceipt, type BoardMetric, type Boards } from "./site";
import type { SavedFamilyData } from "./types";
import { handleWrapped } from "./wrapped";

type Reply = ChatInputCommandInteraction | ButtonInteraction;
type BoardKind = "players" | "families";

const METRICS: readonly BoardMetric[] = ["value", "games", "hours"];
const buttonCooldown = new CooldownTracker(2_000);
/** Each press reads a Steam library. */
const boughtCooldown = new CooldownTracker(10_000);

const row = (...buttons: ButtonBuilder[]) => new ActionRowBuilder<ButtonBuilder>().addComponents(buttons);
const press = (id: string, label: string, style = ButtonStyle.Secondary) =>
  new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
const open = (label: string, path: string) =>
  new ButtonBuilder()
    .setLabel(label)
    .setStyle(ButtonStyle.Link)
    .setURL(siteUrl(`${path}?utm_source=discord&utm_medium=bot`));
const wheelButton = () => press("sft:wheel", "Spin for who buys", ButtonStyle.Danger);

/** The picture with its buttons, or the same in words when the picture fails. */
async function message(drawn: Drawn, buttons: ButtonBuilder[], text = "") {
  const picture = await drawCard(drawn.card);
  // Names come from Steam, so nobody may be pinged by one.
  const shared = { components: buttons.length > 0 ? [row(...buttons)] : [], allowedMentions: { parse: [] }, embeds: [], attachments: [] };
  return picture
    ? {
        ...shared,
        content: text,
        files: [
          new AttachmentBuilder(picture, { name: "steamft.png" }).setDescription(drawn.words.slice(0, 1024)),
        ],
      }
    : { ...shared, content: drawn.words.slice(0, 2000), files: [] };
}

/** The family of whoever typed the command. Null when they were told what is missing. */
async function familyFor(interaction: ChatInputCommandInteraction): Promise<SavedFamilyData | null> {
  await interaction.deferReply();
  const family = await resolveFamilyForDiscordUser(
    interaction.user.id,
    interaction.options.getString("family")
  );
  if (typeof family !== "string") return family;
  await interaction.editReply(problemReply(family));
  return null;
}

function getBotChannelRestriction() {
  const guildId = process.env.BOT_ONLY_GUILD_ID?.trim();
  const list = (process.env.BOT_ONLY_CHANNEL_IDS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!guildId || list.length === 0) return null;
  return {
    guildId,
    allowedChannelIds: new Set(list),
    redirectChannelId: process.env.BOT_REDIRECT_CHANNEL_ID?.trim() || list[0],
  };
}

export async function handleInteraction(interaction: ChatInputCommandInteraction): Promise<void> {
  const name = interaction.commandName;
  if (name === "link") return handleLink(interaction);
  if (name === "unlink") return handleUnlink(interaction);

  const restriction = getBotChannelRestriction();
  if (
    restriction &&
    interaction.guildId === restriction.guildId &&
    !restriction.allowedChannelIds.has(interaction.channelId)
  ) {
    await interaction.reply({
      content: `SteamFT commands work in <#${restriction.redirectChannelId}>.`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  switch (name) {
    case "check":
      return handleCheck(interaction);
    case "kos":
      return handleKos(interaction);
    case "owes":
      return handleOwes(interaction);
    case "leaderboard":
      return handleLeaderboard(interaction);
    case "profile":
      return handleProfile(interaction);
    case "wrapped":
      return handleWrapped(interaction, resolveFamilyForDiscordUser);
    case "family":
      switch (interaction.options.getSubcommand()) {
        case "board":
          return handleBoard(interaction);
        case "monthly":
          return handleMonthly(interaction);
        case "simulate":
          return handleSimulate(interaction);
        case "waitlist":
          return handleWaitlist(interaction);
      }
  }
}

async function handleBoard(interaction: ChatInputCommandInteraction): Promise<void> {
  const family = await familyFor(interaction);
  if (!family) return;
  const { analysis } = await runAnalyze(family);
  if (analysis.members.length === 0) {
    await interaction.editReply(`Steam shows no games for anyone in ${family.name}. Their game lists may be private.`);
    return;
  }
  await interaction.editReply(
    await message(boardCard(family, analysis.members, analysis.currencySymbol, analysis), [
      wheelButton(),
      open("Open the board", "/"),
    ])
  );
}

async function handleMonthly(interaction: ChatInputCommandInteraction): Promise<void> {
  const family = await familyFor(interaction);
  if (!family) return;
  const [latest, before] = family.snapshots;
  if (!latest) {
    await interaction.editReply(
      `${family.name} has no monthly count yet. SteamFT saves one by itself at the end of the month.`
    );
    return;
  }
  // Only for the pictures: the numbers are the saved ones.
  const now = await runAnalyze(family).catch(() => null);
  const faces = new Map(now?.analysis.members.map((m) => [m.steamId64, m.avatarUrl]) ?? []);
  await interaction.editReply(
    await message(monthlyCard(family, latest, before ?? null, faces), [open("Open the board", "/")])
  );
}

async function handleSimulate(interaction: ChatInputCommandInteraction): Promise<void> {
  const family = await familyFor(interaction);
  if (!family) return;
  const leaves = interaction.options.getString("remove_name", true);
  const joins = interaction.options.getString("add_name", true);
  const { activeLibraries, waitlistLibraries, analysis } = await runAnalyze(family);

  const names = (list: typeof activeLibraries) => list.map((l) => l.member.name).join(", ");
  const out = findMemberLibrary(activeLibraries, leaves);
  if (!out) {
    await interaction.editReply({
      content: `Nobody in ${family.name} is called "${leaves}". Pick one of: ${names(activeLibraries)}`,
      allowedMentions: { parse: [] },
    });
    return;
  }
  const joining = findMemberLibrary(waitlistLibraries, joins);
  if (!joining) {
    await interaction.editReply({
      content:
        waitlistLibraries.length > 0
          ? `Nobody on the waiting list is called "${joins}". Pick one of: ${names(waitlistLibraries)}`
          : `The waiting list of ${family.name} is empty. Add someone on the site first.`,
      allowedMentions: { parse: [] },
      components: waitlistLibraries.length > 0 ? [] : [row(open("Open the waiting list", "/swap"))],
    });
    return;
  }
  await interaction.editReply(
    await message(
      swapCard(
        simulateSwap(activeLibraries, out, joining),
        { out: out.avatarUrl, in: joining.avatarUrl },
        analysis.currencySymbol
      ),
      [open("Try others on the site", "/swap")]
    )
  );
}

async function handleWaitlist(interaction: ChatInputCommandInteraction): Promise<void> {
  const family = await familyFor(interaction);
  if (!family) return;
  const steam = await runAnalyze(family).catch(() => null);
  const faces = new Map(steam?.activeLibraries.map((l) => [l.member.id, l.avatarUrl]) ?? []);
  await interaction.editReply(
    await message(seatsCard(family, faces), [open("Open the waiting list", "/swap")], waitingText(family))
  );
}

async function handleKos(interaction: ChatInputCommandInteraction): Promise<void> {
  const family = await familyFor(interaction);
  if (!family) return;
  const { analysis } = await runAnalyze(family);
  const drawn = kosCard(family, analysis.members, analysis.currencySymbol);
  await interaction.editReply(
    drawn ? await message(drawn, [wheelButton()]) : `Everyone in ${family.name} is even. Nobody to hunt.`
  );
}

async function handleCheck(interaction: ChatInputCommandInteraction): Promise<void> {
  await interaction.deferReply();
  const query = interaction.options.getString("game", true).trim();
  const found = await resolveFamilyForDiscordUser(
    interaction.user.id,
    interaction.options.getString("family")
  );
  const family = typeof found === "string" ? null : found;
  const connect = typeof found === "string" && problemReply(found).components.length > 0;

  const [res, steam] = await Promise.all([
    fetch(`${getApiBaseUrl()}/api/steam/check`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query, region: family?.region ?? "us" }),
      signal: AbortSignal.timeout(20_000),
    }),
    family ? runAnalyze(family).catch(() => null) : null,
  ]);
  const game = (await res.json().catch(() => ({}))) as Partial<CheckedGame>;
  if (!res.ok || !game.appid) {
    await interaction.editReply({
      content: `No game found for "${query}". Try its full name or its address on the Steam store.`,
      allowedMentions: { parse: [] },
    });
    return;
  }
  const owners =
    steam?.activeLibraries
      .filter((l) => l.games.some((g) => g.appid === game.appid))
      .map((l) => ({ name: l.member.name, avatarUrl: l.avatarUrl })) ?? null;
  const reply = await message(gameCard(game as CheckedGame, owners), [
    new ButtonBuilder().setLabel("Open on Steam").setStyle(ButtonStyle.Link).setURL(game.storeUrl ?? "https://store.steampowered.com"),
    ...(connect ? [press(CONNECT_BUTTON_ID, "Connect Steam to see who has it")] : []),
  ]);
  await interaction.editReply(reply);
}

// ---------------------------------------------------------------------------
// What is left to buy
// ---------------------------------------------------------------------------

const MEMBERS_ONLY = (family: string) =>
  `You are on the waiting list of ${family}. Only its members can see what is left to buy.`;

const owesButtons = (familyId: string) => [
  press(`sft:bought:${familyId}`, "I bought mine", ButtonStyle.Danger),
  open("Open the receipts", "/buy"),
];

async function handleOwes(interaction: ChatInputCommandInteraction): Promise<void> {
  await interaction.deferReply();
  const link = await lookupLink(interaction.user.id);
  const family = link.steamId64
    ? await resolveFamilyOf(link.steamId64, interaction.options.getString("family"))
    : connectText(link);
  if (typeof family === "string" || !link.steamId64) {
    await interaction.editReply(problemReply(String(family)));
    return;
  }
  const receipt = await fetchReceipt(family.id, link.steamId64);
  if (!receipt) {
    await interaction.editReply({ content: MEMBERS_ONLY(family.name), allowedMentions: { parse: [] } });
    return;
  }
  const drawn = owesCard(family, receipt);
  await interaction.editReply(
    drawn
      ? await message(drawn, owesButtons(family.id))
      : {
          content: `Nobody in ${family.name} has anything left to buy. Spin the wheel to see who buys next.`,
          components: [row(wheelButton())],
          allowedMentions: { parse: [] },
        }
  );
}

async function handleBought(interaction: ButtonInteraction, familyId: string): Promise<void> {
  // Editing through the press also works in private chats the bot isn't in.
  await interaction.deferUpdate();
  const link = await lookupLink(interaction.user.id);
  if (!link.steamId64) {
    await interaction.followUp({ ...problemReply(connectText(link)), flags: MessageFlags.Ephemeral });
    return;
  }
  const family = await resolveFamilyOf(link.steamId64, null, familyId);
  if (typeof family === "string") {
    await tell(interaction, "This list belongs to another family. Type /owes to see yours.");
    return;
  }
  const receipt = await fetchReceipt(familyId, link.steamId64, true);
  if (!receipt) {
    await tell(interaction, MEMBERS_ONLY(family.name));
    return;
  }
  if (receipt.ticked.length > 0) {
    const drawn = owesCard(family, receipt);
    await interaction.editReply(
      drawn
        ? await message(drawn, owesButtons(familyId))
        : {
            content: `${family.name} bought everything.`,
            attachments: [],
            components: [row(wheelButton())],
            allowedMentions: { parse: [] },
          }
    );
  }
  await tell(interaction, boughtText(receipt, link.steamId64));
}

// ---------------------------------------------------------------------------
// Leaderboards
// ---------------------------------------------------------------------------

const boardButtons = (kind: BoardKind, metric: BoardMetric) => [
  press(`sft:lb:players:${metric}`, "Players", kind === "players" ? ButtonStyle.Danger : ButtonStyle.Secondary),
  press(`sft:lb:families:${metric}`, "Families", kind === "families" ? ButtonStyle.Danger : ButtonStyle.Secondary),
  press(`sft:me:${metric}`, "Where am I?"),
  open("Open the leaderboard", kind === "players" ? "/leaderboards" : "/leaderboards/families"),
];

async function boardMessage(kind: BoardKind, metric: BoardMetric) {
  // As a stranger sees it: a family that isn't open to everyone must not show up for a whole server.
  const drawn = leaderboardCard(await fetchBoards(null), kind, metric);
  return drawn
    ? message(drawn, boardButtons(kind, metric))
    : { content: "Nobody has been counted yet. The board fills up once a week." };
}

async function handleLeaderboard(interaction: ChatInputCommandInteraction): Promise<void> {
  await interaction.deferReply();
  const kind = interaction.options.getString("who") === "families" ? "families" : "players";
  const by = interaction.options.getString("by");
  await interaction.editReply(await boardMessage(kind, METRICS.find((m) => m === by) ?? "value"));
}

/** Whoever typed the command turns the shared picture. Others get their own that only they see. */
async function handleBoardButton(interaction: ButtonInteraction, kind: BoardKind, metric: BoardMetric) {
  const owner = interaction.message.interactionMetadata?.user.id;
  if (owner === interaction.user.id) await interaction.deferUpdate();
  else await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  await interaction.editReply(await boardMessage(kind, metric));
}

const notOnBoard = (boards: Boards): string =>
  boards.me.hidden
    ? "You're hidden from the leaderboard. You can show yourself again on the site."
    : "You aren't on the leaderboard yet. Everyone in a family on SteamFT is counted once a week, as long as their game list on Steam is public.";

async function handleWhereAmI(interaction: ButtonInteraction, metric: BoardMetric): Promise<void> {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const link = await lookupLink(interaction.user.id);
  if (!link.steamId64) {
    await interaction.editReply(problemReply(connectText(link)));
    return;
  }
  const boards = await fetchBoards(link.steamId64);
  const drawn = placeCard(boards, metric);
  const more = [open("Open the leaderboard", "/leaderboards")];
  await interaction.editReply(
    drawn ? await message(drawn, more) : { content: notOnBoard(boards), components: [row(...more)] }
  );
}

// ---------------------------------------------------------------------------
// Buttons
// ---------------------------------------------------------------------------

export const isBotButton = (customId: string): boolean => customId.startsWith("sft:");

async function handleWheel(interaction: ButtonInteraction): Promise<void> {
  try {
    await interaction.launchActivity();
  } catch (err) {
    // Not every chat can open it, some private messages for example.
    console.warn("Opening the Activity failed:", err instanceof Error ? err.message : err);
    await tell(interaction, `The wheel can't open here. Spin it on the site: ${siteUrl("/buy")}`);
  }
}

/** Tells only the person who pressed, whatever already happened to the interaction. */
export async function tell(interaction: Reply, content: string): Promise<void> {
  if (interaction.deferred && interaction.ephemeral) await interaction.editReply({ content, components: [] });
  else if (interaction.deferred || interaction.replied) {
    await interaction.followUp({ content, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
  } else await interaction.reply({ content, flags: MessageFlags.Ephemeral });
}

export async function handleBotButton(interaction: ButtonInteraction): Promise<void> {
  const [, action, first, second] = interaction.customId.split(":");
  if (action === "link") return handleLink(interaction);
  if (action === "wheel") return handleWheel(interaction);

  const wait = (action === "bought" ? boughtCooldown : buttonCooldown).hit(interaction.user.id);
  if (!wait.ok) return tell(interaction, `One moment. Try again in ${Math.ceil(wait.retryInMs / 1000)} seconds.`);

  if (action === "bought" && first) return handleBought(interaction, first);
  const metric = METRICS.find((m) => m === (action === "me" ? first : second));
  if (action === "me" && metric) return handleWhereAmI(interaction, metric);
  if (action === "lb" && metric && (first === "players" || first === "families")) {
    return handleBoardButton(interaction, first, metric);
  }
  return tell(interaction, "This button is too old. Type the command again.");
}
