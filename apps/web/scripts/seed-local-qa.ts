/**
 * Create local QA admin using the same getDb()/ensureSchema as the running app.
 * Usage: npx tsx scripts/seed-local-qa.ts
 */
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { eq, or, sql } from "drizzle-orm";
import { getDb, getDbPath } from "../src/lib/db";
import { sessions, userLists, users } from "../src/lib/db/schema";

const USERNAME = "localqa";
const EMAIL = "localqa@127.0.0.1";
const PASSWORD = "LocalQa!2026";

async function main() {
  console.log("db", getDbPath());
  const db = getDb();
  const passwordHash = await bcrypt.hash(PASSWORD, 12);
  const now = new Date();

  const existing = db
    .select()
    .from(users)
    .where(or(eq(users.email, EMAIL), sql`lower(${users.username}) = ${USERNAME}`))
    .get();

  let userId: string;
  if (existing) {
    userId = existing.id;
    db.update(users)
      .set({
        email: EMAIL,
        username: USERNAME,
        passwordHash,
        role: "admin",
        banned: false,
        telegramId: null,
        telegram2faEnabled: false,
        totpEnabled: false,
        totpSecret: null,
        totpBackupCodes: null,
        updatedAt: now,
      })
      .where(eq(users.id, userId))
      .run();
    console.log("updated", userId);
  } else {
    userId = randomUUID();
    db.insert(users)
      .values({
        id: userId,
        email: EMAIL,
        username: USERNAME,
        passwordHash,
        displayName: USERNAME,
        role: "admin",
        createdAt: now,
        updatedAt: now,
      })
      .run();
    console.log("created", userId);
  }

  // Seed one list row for CSV/JSON export body
  const listId = "qa-list-naruto";
  const listExisting = db.select().from(userLists).where(eq(userLists.id, listId)).get();
  if (!listExisting) {
    db.insert(userLists)
      .values({
        id: listId,
        userId,
        shikimoriId: 20,
        slug: "naruto",
        title: "Naruto",
        poster: null,
        status: "watching",
        score: 8,
        episodesWatched: 12,
        episodeNotifications: true,
        createdAt: now,
        updatedAt: now,
      })
      .run();
  } else {
    db.update(userLists)
      .set({ userId, updatedAt: now })
      .where(eq(userLists.id, listId))
      .run();
  }

  // Fresh session (drizzle timestamp = unix seconds via Date)
  db.delete(sessions).where(eq(sessions.userId, userId)).run();
  const sessionId = randomUUID();
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  db.insert(sessions)
    .values({
      id: sessionId,
      userId,
      expiresAt,
      createdAt: now,
      lastSeenAt: now,
    })
    .run();

  console.log("SESSION=" + sessionId);
  console.log(
    "verify",
    db
      .select({ id: users.id, username: users.username, role: users.role })
      .from(users)
      .where(eq(users.id, userId))
      .get(),
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
