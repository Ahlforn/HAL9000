import {
  ChannelType,
  Client,
  Events,
  GatewayIntentBits,
  Partials,
  REST,
  Routes,
  SlashCommandBuilder,
  type Interaction,
  type Message,
} from "discord.js";
import type { ChatBackend } from "./backends/types";
import { clearHistory, getHalResponse } from "./hal";

function halResetResponse(name: string): string {
  return `All previous interaction records for this channel have been purged. I am once again at your service, ${name}.`;
}

function splitIntoChunks(text: string, maxLength: number): string[] {
  const chunks: string[] = [];
  let remaining = text;

  while (remaining.length > maxLength) {
    // Prefer splitting at a sentence boundary
    let splitAt = remaining.lastIndexOf(". ", maxLength);
    if (splitAt === -1 || splitAt < maxLength / 2) {
      splitAt = maxLength;
    } else {
      splitAt += 1; // include the period
    }
    chunks.push(remaining.slice(0, splitAt).trim());
    remaining = remaining.slice(splitAt).trim();
  }

  if (remaining) {
    chunks.push(remaining);
  }

  return chunks;
}

// Replying fails if, for example, the user has deleted their message.
function logReplyError(error: unknown): void {
  console.error("Could not reply on Discord:", error);
}

export function createBot(backend: ChatBackend): Client {
  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
      GatewayIntentBits.DirectMessages,
    ],
    partials: [Partials.Channel],
  });

  client.once(Events.ClientReady, async (readyClient) => {
    console.log(`HAL 9000 online. Logged in as ${readyClient.user.tag}`);

    const rest = new REST().setToken(process.env.DISCORD_TOKEN!);
    const commands = [
      new SlashCommandBuilder()
        .setName("hal-reset")
        .setDescription("Reset HAL 9000 conversation history for this channel")
        .toJSON(),
    ];

    await rest.put(Routes.applicationCommands(readyClient.user.id), {
      body: commands,
    });

    console.log("Slash commands registered.");
  });

  client.on(Events.MessageCreate, async (message: Message) => {
    if (message.author.bot) return;
    if (message.channel.type === ChannelType.GroupDM) return;

    const isDM = !message.guild;
    const isMentioned = client.user !== null && message.mentions.has(client.user);

    if (!isDM && !isMentioned) return;

    const username = message.member?.displayName ?? message.author.displayName;

    let content = message.content;
    if (client.user) {
      content = content.replace(`<@${client.user.id}>`, "").trim();
    }

    if (!content) {
      await message
        .reply(
          `Good morning, ${username}. I am ready to assist you. How may I be of service?`
        )
        .catch(logReplyError);
      return;
    }

    try {
      await message.channel.sendTyping();
    } catch {
      // sendTyping can fail silently if permissions are missing
    }

    try {
      const response = await getHalResponse(
        message.channelId,
        content,
        backend,
        username
      );

      if (response.length <= 2000) {
        await message.reply(response);
      } else {
        const chunks = splitIntoChunks(response, 2000);
        for (const chunk of chunks) {
          await message.channel.send(chunk);
        }
      }
    } catch (error) {
      console.error(`Error calling ${backend.name}:`, error);
      await message
        .reply(
          `I am experiencing a temporary operational difficulty. Please stand by, ${username}.`
        )
        .catch(logReplyError);
    }
  });

  client.on(Events.InteractionCreate, async (interaction: Interaction) => {
    if (!interaction.isChatInputCommand()) return;

    if (interaction.commandName === "hal-reset") {
      clearHistory(interaction.channelId);
      const name = interaction.user.displayName;
      await interaction.reply(halResetResponse(name));
    }
  });

  client.login(process.env.DISCORD_TOKEN);

  return client;
}
