import { ActivityType, Client, GatewayIntentBits } from "discord.js";

const token = process.env.DISCORD_BOT_TOKEN?.trim();
if (!token) {
  console.error("DISCORD_BOT_TOKEN is required for Discord bot presence.");
  process.exit(1);
}

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.once("clientReady", () => {
  client.user.setPresence({
    activities: [{ name: "аниме на chetmedia.com", type: ActivityType.Watching }],
    status: "online",
  });
  console.log(`Discord presence active as ${client.user.tag}`);
});

client.on("error", (error) => console.error("Discord client error:", error));
client.login(token);
