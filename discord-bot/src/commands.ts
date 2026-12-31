import {
  ApplicationIntegrationType,
  InteractionContextType,
  SlashCommandBuilder,
} from "discord.js";

const integrationTypes = [
  ApplicationIntegrationType.GuildInstall,
  ApplicationIntegrationType.UserInstall,
];

const contexts = [
  InteractionContextType.Guild,
  InteractionContextType.BotDM,
  InteractionContextType.PrivateChannel,
];

export const commands = [
  new SlashCommandBuilder()
    .setName("link")
    .setDescription(
      "Connect your Steam account"
    )
    .setIntegrationTypes(integrationTypes)
    .setContexts(contexts),

  new SlashCommandBuilder()
    .setName("unlink")
    .setDescription(
      "Disconnect your Steam account"
    )
    .setIntegrationTypes(integrationTypes)
    .setContexts(contexts),

  new SlashCommandBuilder()
    .setName("family")
    .setDescription("Your Steam family")
    .setIntegrationTypes(integrationTypes)
    .setContexts(contexts)
    .addSubcommand((sub) =>
      sub
        .setName("board")
        .setDescription("Who carries the family and who buys next")
        .addStringOption((opt) =>
          opt
            .setName("family")
            .setDescription("Only if you are in more than one family: which one")
            .setRequired(false)
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName("monthly")
        .setDescription("How the family did this month")
        .addStringOption((opt) =>
          opt
            .setName("family")
            .setDescription("Only if you are in more than one family: which one")
            .setRequired(false)
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName("simulate")
        .setDescription("What changes if someone leaves and someone else joins")
        .addStringOption((opt) =>
          opt
            .setName("remove_name")
            .setDescription("Who would leave")
            .setRequired(true)
        )
        .addStringOption((opt) =>
          opt
            .setName("add_name")
            .setDescription("Who would join, from your waiting list")
            .setRequired(true)
        )
        .addStringOption((opt) =>
          opt
            .setName("family")
            .setDescription("Only if you are in more than one family: which one")
            .setRequired(false)
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName("waitlist")
        .setDescription("Who is waiting to join and when seats open")
        .addStringOption((opt) =>
          opt
            .setName("family")
            .setDescription("Only if you are in more than one family: which one")
            .setRequired(false)
        )
    ),

  new SlashCommandBuilder()
    .setName("check")
    .setDescription(
      "What a game costs, if it can be shared and who in your family has it"
    )
    .setIntegrationTypes(integrationTypes)
    .setContexts(contexts)
    .addStringOption((opt) =>
      opt
        .setName("game")
        .setDescription("The game's name or its address on the Steam store")
        .setRequired(true)
    )
    .addStringOption((opt) =>
      opt
        .setName("family")
        .setDescription("Only if you are in more than one family: which one")
        .setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName("kos")
    .setDescription(
      "Kill on sight: whoever brings the least to the family"
    )
    .setIntegrationTypes(integrationTypes)
    .setContexts(contexts)
    .addStringOption((opt) =>
      opt
        .setName("family")
        .setDescription("Only if you are in more than one family: which one")
        .setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName("owes")
    .setDescription("Who still has to buy what after the last spins")
    .setIntegrationTypes(integrationTypes)
    .setContexts(contexts)
    .addStringOption((opt) =>
      opt.setName("family").setDescription("Only if you are in more than one family: which one").setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName("leaderboard")
    .setDescription("The best players and families on SteamFT")
    .setIntegrationTypes(integrationTypes)
    .setContexts(contexts)
    .addStringOption((opt) =>
      opt
        .setName("who")
        .setDescription("Players or families")
        .setRequired(false)
        .addChoices({ name: "Players", value: "players" }, { name: "Families", value: "families" })
    )
    .addStringOption((opt) =>
      opt
        .setName("by")
        .setDescription("What counts")
        .setRequired(false)
        .addChoices(
          { name: "What the games are worth", value: "value" },
          { name: "Number of games", value: "games" },
          { name: "Hours played", value: "hours" }
        )
    ),

  new SlashCommandBuilder()
    .setName("profile")
    .setDescription(
      "Show off a Steam profile: level, hours, worth and top games"
    )
    .setIntegrationTypes(integrationTypes)
    .setContexts(contexts)
    .addUserOption((opt) =>
      opt
        .setName("user")
        .setDescription("Someone else on Discord")
        .setRequired(false)
    )
    .addStringOption((opt) =>
      opt
        .setName("steam")
        .setDescription("Any Steam profile, by its address or name")
        .setRequired(false)
    )
    .addStringOption((opt) =>
      opt
        .setName("region")
        .setDescription("Prices from which country")
        .setRequired(false)
        .addChoices(
          { name: "Morocco and Middle East (US dollars)", value: "ma" },
          { name: "United States", value: "us" },
          { name: "Europe", value: "eu" },
          { name: "United Kingdom", value: "gb" },
          { name: "Brazil", value: "br" },
          { name: "Japan", value: "jp" }
        )
    ),

  new SlashCommandBuilder()
    .setName("wrapped")
    .setDescription(
      "Your family's year on Steam, or just yours"
    )
    .setIntegrationTypes(integrationTypes)
    .setContexts(contexts)
    .addStringOption((opt) =>
      opt
        .setName("mode")
        .setDescription("The whole family or one player")
        .setRequired(false)
        .addChoices(
          { name: "The family", value: "family" },
          { name: "One player", value: "player" }
        )
    )
    .addUserOption((opt) =>
      opt
        .setName("user")
        .setDescription("Someone else on Discord")
        .setRequired(false)
    )
    .addStringOption((opt) =>
      opt
        .setName("steam")
        .setDescription("Any Steam profile, by its address or name")
        .setRequired(false)
    )
    .addStringOption((opt) =>
      opt
        .setName("family")
        .setDescription("Only if you are in more than one family: which one")
        .setRequired(false)
    )
    .addStringOption((opt) =>
      opt
        .setName("region")
        .setDescription("Prices from which country")
        .setRequired(false)
        .addChoices(
          { name: "Morocco and Middle East (US dollars)", value: "ma" },
          { name: "United States", value: "us" },
          { name: "Europe", value: "eu" },
          { name: "United Kingdom", value: "gb" },
          { name: "Brazil", value: "br" },
          { name: "Japan", value: "jp" }
        )
    ),
];

export const commandsJson = commands.map((cmd) => cmd.toJSON());
