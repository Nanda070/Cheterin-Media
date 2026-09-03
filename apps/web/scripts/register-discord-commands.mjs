/**
 * One-shot: register/update global slash commands for the ChetMedia Discord bot.
 *
 * Usage (from apps/web, with env loaded):
 *   node scripts/register-discord-commands.mjs
 *
 * Requires DISCORD_BOT_TOKEN and DISCORD_CLIENT_ID (same as OAuth app / bot).
 * Global commands can take up to ~1 hour to appear; re-registering updates existing ones.
 *
 * Leave «Interactions Endpoint URL» empty in the Developer Portal — the Gateway
 * process (discord-presence.mjs) handles InteractionCreate.
 */
import {
  REST,
  Routes,
  SlashCommandBuilder,
} from "discord.js";

const token = process.env.DISCORD_BOT_TOKEN?.trim();
const clientId = process.env.DISCORD_CLIENT_ID?.trim();

if (!token || !clientId) {
  console.error(
    "DISCORD_BOT_TOKEN and DISCORD_CLIENT_ID are required to register slash commands.",
  );
  process.exit(1);
}

const commands = [
  new SlashCommandBuilder()
    .setName("info")
    .setDescription("О ChetMedia — сайт, статус и полезные ссылки"),
  new SlashCommandBuilder()
    .setName("schedule")
    .setDescription("Расписание онгоингов на ChetMedia"),
  new SlashCommandBuilder()
    .setName("search")
    .setDescription("Поиск аниме на ChetMedia")
    .addStringOption((opt) =>
      opt
        .setName("query")
        .setDescription("Название или ключевые слова")
        .setRequired(false),
    ),
  new SlashCommandBuilder()
    .setName("room")
    .setDescription("Watch Party — ссылка на комнату или вход")
    .addStringOption((opt) =>
      opt
        .setName("code")
        .setDescription("Код комнаты (если есть)")
        .setRequired(false),
    ),
].map((c) => c.toJSON());

const rest = new REST({ version: "10" }).setToken(token);

try {
  const result = await rest.put(Routes.applicationCommands(clientId), {
    body: commands,
  });
  const names = Array.isArray(result)
    ? result.map((c) => c.name).join(", ")
    : commands.map((c) => c.name).join(", ");
  console.log(`Registered ${commands.length} global slash command(s): ${names}`);
} catch (error) {
  console.error("Failed to register slash commands:", error);
  process.exit(1);
}
