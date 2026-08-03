/**
 * One-off admin upsert. Does not store credentials in the repo.
 *
 * Usage (from apps/web):
 *   npx tsx scripts/create-admin.ts --username Nanda --email you@example.com --password '***'
 *
 * Or via env:
 *   ADMIN_USERNAME=Nanda ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='***' npx tsx scripts/create-admin.ts
 */
import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import Database from "better-sqlite3";

const ROUNDS = 12;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(__dirname, "..");

function arg(name: string): string | undefined {
  const flag = `--${name}`;
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && process.argv[idx + 1] && !process.argv[idx + 1]!.startsWith("--")) {
    return process.argv[idx + 1];
  }
  const pref = `${flag}=`;
  const hit = process.argv.find((a) => a.startsWith(pref));
  return hit ? hit.slice(pref.length) : undefined;
}

function usage(): never {
  console.error(
    "Usage: npx tsx scripts/create-admin.ts --username <name> --email <email> --password <pass>\n" +
      "   or: ADMIN_USERNAME=… ADMIN_EMAIL=… ADMIN_PASSWORD=… npx tsx scripts/create-admin.ts",
  );
  process.exit(1);
}

async function main() {
  const username = (arg("username") || process.env.ADMIN_USERNAME || "").trim();
  const email = (arg("email") || process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  const password = arg("password") || process.env.ADMIN_PASSWORD || "";

  if (!username || !email || !password) usage();

  const dbPath =
    process.env.DATABASE_URL?.replace(/^file:/, "") ||
    path.join(webRoot, "data", "chetmedia.db");

  const passwordHash = await bcrypt.hash(password, ROUNDS);
  const now = Math.floor(Date.now() / 1000);
  const sqlite = new Database(dbPath);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");

  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY NOT NULL,
      email TEXT NOT NULL UNIQUE,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      display_name TEXT,
      bio TEXT,
      avatar_url TEXT,
      discord_id TEXT,
      role TEXT NOT NULL DEFAULT 'user',
      banned INTEGER NOT NULL DEFAULT 0,
      banned_at INTEGER,
      email_verified_at INTEGER,
      email_pending TEXT,
      totp_secret TEXT,
      totp_enabled INTEGER NOT NULL DEFAULT 0,
      totp_backup_codes TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);

  // Safe upgrades if an older users table already exists.
  const cols = new Set(
    (sqlite.prepare("PRAGMA table_info(users)").all() as Array<{ name: string }>).map(
      (c) => c.name,
    ),
  );
  const add = (name: string, ddl: string) => {
    if (!cols.has(name)) sqlite.exec(`ALTER TABLE users ADD COLUMN ${ddl}`);
  };
  add("bio", "bio TEXT");
  add("avatar_url", "avatar_url TEXT");
  add("discord_id", "discord_id TEXT");
  add("role", "role TEXT NOT NULL DEFAULT 'user'");
  add("banned", "banned INTEGER NOT NULL DEFAULT 0");
  add("banned_at", "banned_at INTEGER");
  add("email_verified_at", "email_verified_at INTEGER");
  add("email_pending", "email_pending TEXT");
  add("totp_secret", "totp_secret TEXT");
  add("totp_enabled", "totp_enabled INTEGER NOT NULL DEFAULT 0");
  add("totp_backup_codes", "totp_backup_codes TEXT");

  const existing = sqlite
    .prepare(
      `SELECT id, username, email, role FROM users
       WHERE lower(email) = lower(?) OR lower(username) = lower(?)`,
    )
    .get(email, username) as
    | { id: string; username: string; email: string; role: string }
    | undefined;

  if (existing) {
    sqlite
      .prepare(
        `UPDATE users
         SET email = ?, username = ?, password_hash = ?, role = 'admin',
             display_name = COALESCE(display_name, ?), updated_at = ?
         WHERE id = ?`,
      )
      .run(email, username, passwordHash, username, now, existing.id);
    console.log(`Updated admin user id=${existing.id} username=${username} role=admin`);
  } else {
    const id = randomUUID();
    sqlite
      .prepare(
        `INSERT INTO users (id, email, username, password_hash, display_name, role, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'admin', ?, ?)`,
      )
      .run(id, email, username, passwordHash, username, now, now);
    console.log(`Created admin user id=${id} username=${username} role=admin`);
  }

  const row = sqlite
    .prepare(`SELECT id, username, email, role FROM users WHERE lower(username) = lower(?)`)
    .get(username) as { id: string; username: string; email: string; role: string };
  console.log("Verified:", JSON.stringify(row));
  sqlite.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
