/**
 * Val Qauym partner link invariants (§24.8):
 *   - flag off → no outbound requests, no badges/panel, by-discord 404
 *   - Val Qauym down / timeout / 5xx → no badges and no panel (never "last known")
 *   - owner-disabled badge is not shown
 *   - panel scope helpers reject untagged rows; every mutation goes through them
 *   - by-discord: wrong key 401, hidden activity 404
 *   - attendance signature matches the reference vector
 *
 * Usage (from apps/web): npx tsx scripts/check-valqauym.ts
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { signAttendanceBody, valqauymEnabled, valqauymKeyMatches } from "../src/lib/valqauym/config";
import { fetchValqauymStatus, valqauymView } from "../src/lib/valqauym/membership";
import { handleByDiscord, type ByDiscordCard } from "../src/lib/valqauym/by-discord";
import { canHoldComment, isValqauymScoped } from "../src/lib/valqauym/scope";
import {
  EPISODE_SEC,
  resolveEpisodeSec,
  RETRY_WINDOW_MS,
  buildAttendanceBody,
  nextRetryDelayMs,
  watchedEnough,
} from "../src/lib/valqauym/attendance";
import { computeProfileBadges } from "../src/lib/profile/badges";

let failed = 0;
function assert(cond: unknown, msg: string) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok: ${msg}`);
  }
}

const ON = {
  VALQAUYM_ENABLED: "true",
  VALQAUYM_API_URL: "https://vq.test",
  VALQAUYM_API_KEY: "k-123",
  VALQAUYM_HMAC_SECRET: "test-secret",
};
const OFF = { ...ON, VALQAUYM_ENABLED: "false" };
const DISCORD = "123456789012345678";
const STATS = {
  currentStreak: 0,
  completedCount: 0,
  watchingCount: 0,
  completedFranchiseCount: 0,
  hasDropNightCreated: false,
};

function badgeIds(v: { member: boolean; admin: boolean }, show: boolean) {
  return computeProfileBadges({ id: "u1", role: "user", valqauym: { ...v, show } }, STATS).map(
    (b) => b.id,
  );
}

async function main() {
  // --- flag off ---
  assert(!valqauymEnabled({}), "flag defaults to off");
  assert(!valqauymEnabled(OFF), "VALQAUYM_ENABLED=false is off");
  let calls = 0;
  const spy = async () => {
    calls += 1;
    return new Response(JSON.stringify({ member: true, admin: true }));
  };
  const off = await fetchValqauymStatus(DISCORD, { env: OFF, fetchImpl: spy });
  assert(calls === 0 && !off.status.member && !off.status.admin, "flag off: no request to Val Qauym");
  const offView = valqauymView({ valqauymMember: true, valqauymAdmin: true, discordId: DISCORD }, OFF);
  assert(!offView.member && !offView.admin, "flag off: stored flags are ignored");
  assert(badgeIds(offView, true).every((id) => !id.startsWith("valqauym")), "flag off: no badges");
  let looked = 0;
  const offBy = handleByDiscord("k-123", DISCORD, () => (looked++, null), OFF);
  assert(offBy.status === 404 && looked === 0, "flag off: by-discord is 404 without DB lookup");
  const srcRoot = path.join(__dirname, "..", "src");
  const dropsRoute = fs.readFileSync(path.join(srcRoot, "app/api/drops/route.ts"), "utf8");
  assert(/valqauymEnabled\(\)/.test(dropsRoute), "flag off: /api/drops?community gated by flag");
  const panelLib = fs.readFileSync(path.join(srcRoot, "lib/valqauym/panel.ts"), "utf8");
  assert(
    /if \(!valqauymEnabled\(\)\) return null;/.test(panelLib),
    "flag off: panel gate returns null before any lookup",
  );
  assert(
    /user\.impersonating[\s\S]*if \(isTeam404Member\(user\)\) return user;/.test(panelLib),
    "Team 404 may open the panel (after flag + impersonation checks)",
  );

  // --- happy path ---
  const okRes = await fetchValqauymStatus(DISCORD, {
    env: ON,
    fetchImpl: async (url, init) => {
      const h = new Headers(init.headers);
      assert(url === `https://vq.test/api/integrations/chetmedia/member/${DISCORD}`, "member URL");
      assert(h.get("x-api-key") === "k-123", "X-Api-Key sent");
      assert(init.signal instanceof AbortSignal, "request has a timeout signal");
      return new Response(JSON.stringify({ member: true, admin: true }));
    },
  });
  assert(okRes.ok && okRes.status.member && okRes.status.admin, "member+admin parsed");
  assert(
    badgeIds(okRes.status, true).includes("valqauym_member") &&
      badgeIds(okRes.status, true).includes("valqauym_admin"),
    "member + admin badges shown",
  );
  const notMember = await fetchValqauymStatus(DISCORD, {
    env: ON,
    fetchImpl: async () => new Response(JSON.stringify({ member: false, admin: true })),
  });
  assert(!notMember.status.admin, "admin without membership is ignored");

  // --- Val Qauym down ---
  for (const [label, impl] of [
    ["throws", async () => { throw new TypeError("fetch failed"); }],
    ["timeout", async () => { throw new DOMException("timeout", "TimeoutError"); }],
    ["500", async () => new Response("x", { status: 500 })],
    ["401", async () => new Response("x", { status: 401 })],
    ["bad json", async () => new Response("<html>")],
  ] as const) {
    const r = await fetchValqauymStatus(DISCORD, { env: ON, fetchImpl: impl as never });
    assert(!r.ok && !r.status.member && !r.status.admin, `Val Qauym ${label}: no membership`);
    assert(badgeIds(r.status, true).length === 0, `Val Qauym ${label}: no badges`);
  }
  const membershipSrc = fs.readFileSync(path.join(srcRoot, "lib/valqauym/membership.ts"), "utf8");
  assert(
    /valqauymMember: status\.member,\s*valqauymAdmin: status\.admin/.test(membershipSrc),
    "failed check overwrites cached flags (no last-known)",
  );

  // --- badge toggle ---
  assert(badgeIds({ member: true, admin: true }, false).length === 0, "disabled badge is not shown");

  // --- panel scope ---
  assert(isValqauymScoped({ community: "valqauym" }), "tagged row in scope");
  assert(!isValqauymScoped({ community: null }), "untagged row out of scope");
  assert(!isValqauymScoped({ community: "other" }), "other community out of scope");
  assert(!isValqauymScoped(null), "missing row out of scope");
  assert(!canHoldComment({ member: false }) && canHoldComment({ member: true }), "hold only member comments");
  const cases = panelLib.split(/\n    case "/).slice(1);
  for (const c of cases) {
    const name = c.slice(0, c.indexOf('"'));
    if (name === "drop_create" || name === "room_create" || name === "room_mute") continue;
    const guarded = /scopedDrop\(|scopedRoom\(|canHoldComment\(/.test(c);
    assert(guarded, `panel action ${name} goes through a scope guard`);
  }
  assert(/community: VALQAUYM_COMMUNITY/.test(panelLib), "created drops/rooms get the tag");

  // --- by-discord ---
  const card: ByDiscordCard = { watching: null, watched_count: 3, profile_url: "https://x/u/a" };
  assert(handleByDiscord(null, DISCORD, () => card, ON).status === 401, "by-discord: missing key 401");
  assert(handleByDiscord("wrong", DISCORD, () => card, ON).status === 401, "by-discord: wrong key 401");
  assert(handleByDiscord("k-123", DISCORD, () => null, ON).status === 404, "by-discord: hidden/unlinked 404");
  const good = handleByDiscord("k-123", DISCORD, () => card, ON);
  assert(good.status === 200 && good.body === card, "by-discord: ok");
  assert(!valqauymKeyMatches("k-123", { ...ON, VALQAUYM_API_KEY: "" }), "empty server key never matches");
  const byRoute = fs.readFileSync(
    path.join(srcRoot, "app/api/public/by-discord/[discordId]/route.ts"),
    "utf8",
  );
  assert(/canSeeActivity\(null, user\)/.test(byRoute), "by-discord: only public activity");

  // --- attendance ---
  const body = buildAttendanceBody("drop-test-1", new Date("2026-10-30T18:44:00.000Z"), [
    "222222222222222222",
    "111111111111111111",
    "111111111111111111",
  ]);
  assert(
    body ===
      '{"drop_id":"drop-test-1","finished_at":"2026-10-30T18:44:00.000Z","discord_ids":["111111111111111111","222222222222222222"]}',
    "attendance body: stable, sorted, deduped",
  );
  assert(
    signAttendanceBody(body, "test-secret") ===
      "sha256=0ee49b675d0b569682e5e06f265182da79d1d504f95d9506547d5a992fae46a3",
    "attendance signature matches reference",
  );
  assert(!("coins" in JSON.parse(body)), "attendance body: no coins field when sum is unset");
  const withCoins = buildAttendanceBody(
    "drop-test-1",
    new Date("2026-10-30T18:44:00.000Z"),
    ["222222222222222222", "111111111111111111"],
    50,
  );
  assert(
    withCoins ===
      '{"drop_id":"drop-test-1","finished_at":"2026-10-30T18:44:00.000Z","coins":50,"discord_ids":["111111111111111111","222222222222222222"]}',
    "attendance body with coins: field order drop_id, finished_at, coins, discord_ids",
  );
  assert(
    signAttendanceBody(withCoins, "test-secret") ===
      "sha256=8260efce009801a69cfc1a43ee5648fc878b3c94cec3e823fe167c3481c8bf6c",
    "attendance signature with coins matches reference",
  );
  const start = new Date("2026-10-30T18:00:00Z");
  const at = (min: number) => new Date(start.getTime() + min * 60_000);
  const need = (EPISODE_SEC * 0.8) / 60;
  assert(watchedEnough({ joinedAt: at(-10), lastSeenAt: at(need) }, start), "80 % from start counts");
  assert(!watchedEnough({ joinedAt: at(-10), lastSeenAt: at(need - 1) }, start), "under 80 % does not");
  assert(!watchedEnough({ joinedAt: at(10), lastSeenAt: at(need + 5) }, start), "late joiner below 80 %");
  assert(resolveEpisodeSec(1420, 24) === 1420, "duration: room player wins");
  assert(resolveEpisodeSec(null, 45) === 2700, "duration: Shikimori minutes next");
  assert(resolveEpisodeSec(null, null) === EPISODE_SEC, "duration: 24 min fallback");
  assert(resolveEpisodeSec(5, 0) === EPISODE_SEC, "duration: implausible values ignored");
  assert(
    !watchedEnough({ joinedAt: at(0), lastSeenAt: at(30) }, start, resolveEpisodeSec(null, 45)),
    "duration: 30 min of a 45-min episode is under 80 %",
  );
  let total = 0;
  let n = 0;
  while (total < RETRY_WINDOW_MS && n < 100) total += nextRetryDelayMs(++n);
  assert(n > 3 && n < 20 && nextRetryDelayMs(50) === 6 * 3600_000, "retries back off within 24 h");

  await dbChecks();

  if (failed) {
    console.error(`\n${failed} check(s) failed`);
    process.exit(1);
  }
  console.log("\ncheck-valqauym: all ok");
}

/** Real SQLite: panel leaves untagged rows alone; outbox signs, retries, then sends. */
async function dbChecks() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "chetmedia-vq-"));
  process.env.DATABASE_URL = `file:${path.join(root, "vq.db")}`;
  Object.assign(process.env, ON);
  const { getDb, closeDb } = await import("../src/lib/db");
  const schema = await import("../src/lib/db/schema");
  const { runPanelAction } = await import("../src/lib/valqauym/panel");
  const { deliverPendingAttendance, enqueueFinishedDrops, requeueAttendance } = await import(
    "../src/lib/valqauym/attendance"
  );
  const { eq } = await import("drizzle-orm");
  const db = getDb();
  const now = new Date();
  const base = {
    title: "T",
    slug: "t",
    shikimoriId: 1,
    episode: 1,
    createdAt: now,
    updatedAt: now,
  };
  db.insert(schema.users)
    .values({ id: "u1", email: "a@x", username: "a", passwordHash: "x", discordId: DISCORD, createdAt: now, updatedAt: now })
    .run();
  const old = new Date(now.getTime() - 3 * 3600_000);
  db.insert(schema.dropNights)
    .values([
      { ...base, id: "plain", publicId: "p1", startsAt: new Date(now.getTime() + 3600_000), status: "scheduled" },
      { ...base, id: "vq", publicId: "p2", startsAt: old, status: "live", community: "valqauym", roomCode: "VQROOM" },
    ])
    .run();
  db.insert(schema.rooms)
    .values([
      { ...base, id: "r1", code: "PLAIN1", hostName: "h" },
      { ...base, id: "r2", code: "VQROOM", hostName: "h", community: "valqauym" },
    ])
    .run();
  db.insert(schema.roomMembers)
    .values({ id: "m1", roomId: "r2", memberId: "u:u1", userId: "u1", nickname: "a", joinedAt: old, lastSeenAt: new Date(old.getTime() + 25 * 60_000) })
    .run();
  const actor = { id: "adm", username: "adm" };
  for (const a of [
    { action: "drop_cancel", dropId: "plain" },
    { action: "drop_reschedule", dropId: "plain", startsAt: new Date(now.getTime() + 7200_000).toISOString() },
    { action: "drop_reward", dropId: "plain", reward: 10 },
    { action: "room_close", code: "PLAIN1" },
    { action: "room_mute", code: "PLAIN1", memberId: "u:u1" },
  ] as const) {
    const r = runPanelAction(actor, a as never);
    assert(!r.ok && r.status === 404, `db: ${a.action} on untagged row → 404`);
  }
  assert(db.select().from(schema.dropNights).where(eq(schema.dropNights.id, "plain")).get()?.status === "scheduled", "db: untagged drop untouched");
  assert(db.select().from(schema.rooms).where(eq(schema.rooms.code, "PLAIN1")).get(), "db: untagged room untouched");

  await enqueueFinishedDrops(now, async () => null);
  await enqueueFinishedDrops(now, async () => null);
  const rows = db.select().from(schema.valqauymAttendance).all();
  assert(rows.length === 1 && rows[0].dropId === "vq", "db: one outbox row per tagged drop");
  assert(JSON.parse(rows[0].body).discord_ids[0] === DISCORD, "db: attendee included");
  await deliverPendingAttendance(now, async () => new Response("down", { status: 503 }));
  const failedRow = db.select().from(schema.valqauymAttendance).get()!;
  assert(!failedRow.sentAt && failedRow.attempts === 1 && failedRow.nextAttemptAt > now, "db: failure schedules retry");
  let sig = "";
  await deliverPendingAttendance(failedRow.nextAttemptAt, async (_u, init) => {
    sig = new Headers(init.headers).get("x-signature") || "";
    return new Response("{}");
  });
  const sent = db.select().from(schema.valqauymAttendance).get()!;
  assert(sent.sentAt && sig === signAttendanceBody(sent.body, "test-secret"), "db: retry sends signed body");
  assert(!("coins" in JSON.parse(sent.body)), "db: no coins when panel sum unset");
  db.update(schema.dropNights).set({ valqauymReward: 30 }).where(eq(schema.dropNights.id, "vq")).run();
  requeueAttendance("vq", now);
  const resent = db.select().from(schema.valqauymAttendance).get()!;
  assert(JSON.parse(resent.body).coins === 30 && !resent.sentAt, "db: resend carries current panel sum");
  closeDb?.();
}

void main();
