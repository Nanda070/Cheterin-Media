/**
 * Phase 0 PoC — classic Discord Rich Presence via local IPC (discord-rpc).
 *
 * No bot token. Discord Desktop must be running on this machine.
 *
 * Usage (PowerShell):
 *   $env:DISCORD_RPC_CLIENT_ID = "YOUR_APPLICATION_ID"
 *   node set-activity.mjs
 *
 * Default client_id = ChetMedia Discord Application (public). Override with
 * DISCORD_RPC_CLIENT_ID or DISCORD_CLIENT_ID. Never set DISCORD_BOT_TOKEN here.
 * See docs/SPIKE-DESKTOP-DISCORD-RPC-2026-09.md.
 */

import DiscordRPC from "discord-rpc";

/** Public Application ID — same ChetMedia Discord app as site OAuth/bot (not a secret). */
const DEFAULT_CLIENT_ID = "1533660325725868084";
const clientId =
  (process.env.DISCORD_RPC_CLIENT_ID || process.env.DISCORD_CLIENT_ID || "").trim() ||
  DEFAULT_CLIENT_ID;

const WATCH_URL = "https://chetmedia.com";
const HOLD_MS = Number(process.env.DISCORD_RPC_HOLD_MS || 20_000);

DiscordRPC.register(clientId);
const rpc = new DiscordRPC.Client({ transport: "ipc" });

function log(msg) {
  console.log(`[chetmedia-rpc-poc] ${msg}`);
}

rpc.on("ready", async () => {
  log(`IPC ready (user=${rpc.user?.username ?? "?"}, client_id=${clientId})`);

  const startedAt = Math.floor(Date.now() / 1000);
  try {
    await rpc.setActivity({
      details: "Playing ChetMedia",
      state: "Spike PoC · watch",
      startTimestamp: startedAt,
      largeImageKey: "chetmedia",
      largeImageText: "ChetMedia",
      buttons: [{ label: "Открыть ChetMedia", url: WATCH_URL }],
      instance: false,
    });
    log(`SET_ACTIVITY ok — hold ${HOLD_MS}ms then CLEAR (check Discord profile / Recent Activity)`);
  } catch (err) {
    log(`SET_ACTIVITY failed: ${err?.message || err}`);
    log("Hint: upload Rich Presence Art Assets (e.g. key «chetmedia») in Discord Dev Portal if image missing.");
    process.exitCode = 2;
    try {
      await rpc.destroy();
    } catch {
      /* ignore */
    }
    return;
  }

  setTimeout(async () => {
    try {
      await rpc.clearActivity();
      log("CLEAR_ACTIVITY ok");
    } catch (err) {
      log(`CLEAR_ACTIVITY failed: ${err?.message || err}`);
    }
    try {
      await rpc.destroy();
    } catch {
      /* ignore */
    }
    process.exit(0);
  }, HOLD_MS);
});

rpc.on("disconnected", () => {
  log("IPC disconnected");
});

log(`Connecting with client_id=${clientId}`);
log("Discord Desktop must be running. Connecting IPC…");

rpc.login({ clientId }).catch((err) => {
  log(`login/IPC failed: ${err?.message || err}`);
  if (/Could not connect|ENOENT|ECONNREFUSED/i.test(String(err))) {
    log("Discord Desktop does not appear to be running (or IPC pipes unavailable).");
  }
  process.exit(1);
});
