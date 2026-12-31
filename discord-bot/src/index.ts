import "dotenv/config";
import { Client, Events, GatewayIntentBits, MessageFlags } from "discord.js";
import { handleBotButton, handleInteraction, isBotButton, tell } from "./handlers";
import { handleProfileComponent } from "./profile";
import { isProfileCustomId } from "./profile-state";
import { startInboxDmPoller } from "./inbox-dm";
import { startLfgWelcomePoller } from "./lfg-welcome";

const token = process.env.DISCORD_TOKEN?.trim();

if (!token) {
  console.error("Missing DISCORD_TOKEN in environment variables.");
  process.exit(1);
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds],
});

client.once(Events.ClientReady, (readyClient) => {
  console.log(`SteamFT bot logged in as ${readyClient.user.tag}`);
  startLfgWelcomePoller(readyClient);
  startInboxDmPoller(readyClient);
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (interaction.isButton() && isBotButton(interaction.customId)) {
    try {
      await handleBotButton(interaction);
    } catch (err) {
      console.error("A button failed:", err);
      await tell(interaction, "That didn't work. Try again in a minute.").catch(() => undefined);
    }
    return;
  }

  if (
    (interaction.isButton() || interaction.isStringSelectMenu()) &&
    isProfileCustomId(interaction.customId)
  ) {
    try {
      await handleProfileComponent(interaction);
    } catch (err) {
      console.error("Unhandled /profile component error:", err);
      const content = "That didn't work. Type /profile again.";
      const reply =
        interaction.deferred || interaction.replied
          ? interaction.followUp({ content, flags: MessageFlags.Ephemeral })
          : interaction.reply({ content, flags: MessageFlags.Ephemeral });
      await reply.catch(() => undefined);
    }
    return;
  }

  if (!interaction.isChatInputCommand()) return;

  try {
    await handleInteraction(interaction);
  } catch (err) {
    console.error("A command failed:", err);
    const content = "That didn't work. Steam or SteamFT may be busy. Try again in a minute.";
    await (interaction.deferred || interaction.replied
      ? interaction.editReply({ content, components: [] })
      : interaction.reply({ content, flags: MessageFlags.Ephemeral })
    ).catch(() => undefined);
  }
});

client.login(token).catch((err) => {
  console.error("Failed to login Discord client:", err);
  process.exit(1);
});
