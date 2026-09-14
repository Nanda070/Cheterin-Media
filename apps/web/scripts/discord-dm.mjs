/**
 * One-shot: open a Discord DM channel and send a UTF-8 message.
 *
 * Prefer this over curl/PowerShell for Russian (or any non-ASCII) text.
 * Windows PowerShell → plink often replaces Cyrillic with `?` when piping
 * a here-string; Node always posts JSON as UTF-8 bytes.
 *
 * Usage (from apps/web, with DISCORD_BOT_TOKEN in env or .env.local):
 *   node scripts/discord-dm.mjs --to <userId> --file ./msg.txt
 *   node scripts/discord-dm.mjs --to <userId> --message-b64 <base64utf8>
 *   node scripts/discord-dm.mjs --to <id1> --to <id2> --message "…utf8…"
 *
 * Windows → remote (ASCII-safe):
 *   $b64 = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes((Get-Content -Raw -Encoding utf8 msg.txt)))
 *   plink … "cd /opt/chetmedia/apps/web && set -a && . ./.env.local && set +a && node scripts/discord-dm.mjs --to ID --message-b64 $b64"
 *
 * Never commit the bot token. Do not print the token.
 */
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

function loadEnvLocal() {
  const path = resolve(process.cwd(), ".env.local");
  if (!existsSync(path)) return;
  const text = readFileSync(path, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = val;
  }
}

function usage(exitCode = 1) {
  console.error(`Usage:
  node scripts/discord-dm.mjs --to <userId> [--to <userId>…] (--file path | --message-b64 b64 | --message text)

Env: DISCORD_BOT_TOKEN (or apps/web/.env.local)
Prefer --file or --message-b64 so shells cannot mangle UTF-8.`);
  process.exit(exitCode);
}

function parseArgs(argv) {
  const to = [];
  let file = null;
  let message = null;
  let messageB64 = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--to" && argv[i + 1]) {
      to.push(argv[++i]);
    } else if (a === "--file" && argv[i + 1]) {
      file = argv[++i];
    } else if (a === "--message" && argv[i + 1]) {
      message = argv[++i];
    } else if (a === "--message-b64" && argv[i + 1]) {
      messageB64 = argv[++i];
    } else if (a === "--help" || a === "-h") {
      usage(0);
    } else {
      console.error(`Unknown or incomplete arg: ${a}`);
      usage(1);
    }
  }
  return { to, file, message, messageB64 };
}

function resolveContent({ file, message, messageB64 }) {
  const sources = [file, message, messageB64].filter((x) => x != null).length;
  if (sources !== 1) {
    console.error("Provide exactly one of --file, --message, or --message-b64.");
    usage(1);
  }
  if (file) {
    return readFileSync(resolve(file), "utf8");
  }
  if (messageB64) {
    return Buffer.from(messageB64, "base64").toString("utf8");
  }
  return message;
}

async function openDm(token, recipientId) {
  const res = await fetch("https://discord.com/api/v10/users/@me/channels", {
    method: "POST",
    headers: {
      Authorization: `Bot ${token}`,
      "Content-Type": "application/json; charset=utf-8",
    },
    body: JSON.stringify({ recipient_id: recipientId }),
  });
  const body = await res.text();
  if (!res.ok) {
    throw new Error(`open DM ${recipientId}: HTTP ${res.status} ${body.slice(0, 200)}`);
  }
  const json = JSON.parse(body);
  if (!json.id) throw new Error(`open DM ${recipientId}: no channel id`);
  return json.id;
}

async function sendMessage(token, channelId, content) {
  const res = await fetch(`https://discord.com/api/v10/channels/${channelId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bot ${token}`,
      "Content-Type": "application/json; charset=utf-8",
    },
    // JSON.stringify emits UTF-16 JS strings as UTF-8 JSON; fetch sends those bytes.
    body: JSON.stringify({ content }),
  });
  const body = await res.text();
  if (!res.ok) {
    throw new Error(`send ${channelId}: HTTP ${res.status} ${body.slice(0, 200)}`);
  }
  return res.status;
}

loadEnvLocal();
const token = process.env.DISCORD_BOT_TOKEN?.trim();
if (!token) {
  console.error("DISCORD_BOT_TOKEN is required (env or apps/web/.env.local).");
  process.exit(1);
}

const args = parseArgs(process.argv.slice(2));
if (args.to.length === 0) usage(1);
const content = resolveContent(args).replace(/\r\n/g, "\n").trimEnd();
if (!content) {
  console.error("Message content is empty.");
  process.exit(1);
}
if (/[?]{4,}/.test(content) && !/[А-Яа-яЁё]/.test(content)) {
  console.error(
    "Refusing to send: message looks like mangled Cyrillic (????) with no Cyrillic letters. Re-encode as UTF-8 (--file or --message-b64).",
  );
  process.exit(1);
}
if (content.length > 2000) {
  console.error(`Message too long for Discord (${content.length} > 2000).`);
  process.exit(1);
}

let failed = 0;
for (const recipientId of args.to) {
  try {
    const channelId = await openDm(token, recipientId);
    const status = await sendMessage(token, channelId, content);
    console.log(`${recipientId} -> HTTP ${status}`);
  } catch (err) {
    failed += 1;
    console.error(err instanceof Error ? err.message : String(err));
  }
}
process.exit(failed ? 1 : 0);
