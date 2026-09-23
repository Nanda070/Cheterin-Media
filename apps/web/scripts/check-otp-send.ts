/**
 * Invariant checks for OTP registration send (AUDIT-PLAN D6):
 *   - existing vs missing email → identical response shape (no enumeration leak)
 *   - per-email hourly limit / cooldown apply the same to both cases
 *   - SMTP failure mode is symmetric for both cases
 *   - IP / subnet rate limiting (route-level constants) actually trips
 *
 * Uses an isolated temp SQLite DB (auto-migrated by getDb()) and a stubbed
 * `sendMail` — no real network / SMTP calls.
 *
 * Usage (from apps/web): npx tsx scripts/check-otp-send.ts
 */
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Must be set before the first getDb() call (lazy-resolved). Isolated per run.
const tmpDbPath = path.join(
  os.tmpdir(),
  `chetmedia-check-otp-send-${process.pid}-${Date.now()}.db`,
);
process.env.DATABASE_URL = `file:${tmpDbPath}`;

let failed = 0;

function assert(cond: unknown, msg: string) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok: ${msg}`);
  }
}

async function main() {
  const { getDb } = await import("../src/lib/db");
  const { users, emailOtp } = await import("../src/lib/db/schema");
  const { eq } = await import("drizzle-orm");
  const { sendRegistrationOtp } = await import("../src/lib/auth/email-otp");
  const {
    OTP_SEND_IP_RATE,
    OTP_SEND_SUBNET_RATE,
    clientIpFromHeaders,
    consumeRateLimit,
    rateLimitKey,
    resetRateLimitStoreForTests,
    subnetForIp,
  } = await import("../src/lib/http/rate-limit");

  const db = getDb(); // triggers schema creation on the temp DB

  type SentMail = { to: string; subject: string; text: string };
  let sentMails: SentMail[] = [];
  let mailShouldFail = false;
  async function stubSendMail(opts: { to: string; subject: string; text: string; html: string }) {
    if (mailShouldFail) throw new Error("stubbed SMTP failure");
    sentMails.push({ to: opts.to, subject: opts.subject, text: opts.text });
  }

  // --- Seed one existing registered user ---
  const existingEmail = `existing-${randomUUID()}@example.test`;
  db.insert(users)
    .values({
      id: randomUUID(),
      email: existingEmail,
      username: `existing_${randomUUID().slice(0, 8)}`,
      passwordHash: "not-a-real-hash",
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .run();

  const missingEmail = `missing-${randomUUID()}@example.test`;

  // --- 1) Success shape parity: existing vs missing ---
  sentMails = [];
  const rExisting = await sendRegistrationOtp(existingEmail, { sendMail: stubSendMail });
  const rMissing = await sendRegistrationOtp(missingEmail, { sendMail: stubSendMail });

  assert(rExisting.ok === true, "existing email: send succeeds (no early reject)");
  assert(rMissing.ok === true, "missing email: send succeeds");
  assert(
    rExisting.ok && rMissing.ok && typeof rExisting.cooldownSec === "number" && typeof rMissing.cooldownSec === "number",
    "both responses carry a numeric cooldownSec",
  );
  assert(
    rExisting.ok && rMissing.ok && rExisting.cooldownSec === rMissing.cooldownSec,
    "cooldownSec is identical for existing vs missing email",
  );
  assert(
    Object.keys(rExisting).sort().join(",") === Object.keys(rMissing).sort().join(","),
    "response object shape (keys) identical for existing vs missing email",
  );
  assert(sentMails.length === 2, "both branches actually call sendMail (no skip-branch leak)");
  const existingMail = sentMails.find((m) => m.to === existingEmail);
  const missingMail = sentMails.find((m) => m.to === missingEmail);
  assert(!!existingMail && !!missingMail, "both emails were captured by the stub");
  assert(
    !!existingMail && !existingMail.text.match(/\b\d{6}\b/),
    "existing-account email does not contain a usable 6-digit OTP code",
  );
  assert(
    !!missingMail && !!missingMail.text.match(/\b\d{6}\b/),
    "missing-account (real registration) email does contain a 6-digit OTP code",
  );

  // --- 2) Cooldown parity: immediate resend blocked identically for both ---
  const rExisting2 = await sendRegistrationOtp(existingEmail, { sendMail: stubSendMail });
  const rMissing2 = await sendRegistrationOtp(missingEmail, { sendMail: stubSendMail });
  assert(rExisting2.ok === false, "existing email: cooldown blocks immediate resend");
  assert(rMissing2.ok === false, "missing email: cooldown blocks immediate resend");
  assert(
    !rExisting2.ok && !rMissing2.ok && typeof rExisting2.cooldownSec === "number" && typeof rMissing2.cooldownSec === "number",
    "both cooldown responses carry cooldownSec",
  );
  assert(
    !rExisting2.ok && !rMissing2.ok && rExisting2.error === rMissing2.error,
    "cooldown error message identical for existing vs missing email",
  );

  // --- 3) Hourly limit parity (backdate rows past the cooldown, within the hour) ---
  const OTP_MAX_PER_HOUR = 5;
  for (const email of [existingEmail, missingEmail]) {
    // Existing rows from steps 1-2 already count once; backdate them and add
    // more backdated rows so the *next* live send trips the hourly cap.
    const backdated = new Date(Date.now() - 5 * 60 * 1000); // 5 min ago: past 60s cooldown, within the hour
    db.update(emailOtp).set({ createdAt: backdated }).where(eq(emailOtp.email, email)).run();
    for (let i = 0; i < OTP_MAX_PER_HOUR - 1; i += 1) {
      db.insert(emailOtp)
        .values({
          id: randomUUID(),
          email,
          codeHash: "irrelevant",
          expiresAt: new Date(Date.now() - 1),
          attempts: 0,
          createdAt: backdated,
        })
        .run();
    }
  }
  const rExistingHourly = await sendRegistrationOtp(existingEmail, { sendMail: stubSendMail });
  const rMissingHourly = await sendRegistrationOtp(missingEmail, { sendMail: stubSendMail });
  assert(rExistingHourly.ok === false, "existing email: hourly cap blocks further sends");
  assert(rMissingHourly.ok === false, "missing email: hourly cap blocks further sends");
  assert(
    !rExistingHourly.ok && !rMissingHourly.ok && rExistingHourly.error === rMissingHourly.error,
    "hourly-limit error message identical for existing vs missing email",
  );

  // --- 4) SMTP failure symmetry: fresh emails, both branches fail the same way ---
  const existingEmail2 = `existing2-${randomUUID()}@example.test`;
  const missingEmail2 = `missing2-${randomUUID()}@example.test`;
  db.insert(users)
    .values({
      id: randomUUID(),
      email: existingEmail2,
      username: `existing2_${randomUUID().slice(0, 8)}`,
      passwordHash: "not-a-real-hash",
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .run();
  mailShouldFail = true;
  const rExistingFail = await sendRegistrationOtp(existingEmail2, { sendMail: stubSendMail });
  const rMissingFail = await sendRegistrationOtp(missingEmail2, { sendMail: stubSendMail });
  mailShouldFail = false;
  assert(rExistingFail.ok === false, "existing email: SMTP failure surfaces as failure (not silently ok)");
  assert(rMissingFail.ok === false, "missing email: SMTP failure surfaces as failure");
  assert(
    !rExistingFail.ok && !rMissingFail.ok && rExistingFail.error === rMissingFail.error,
    "SMTP-failure error message identical for existing vs missing email",
  );
  // Failed sends must not leave a usable OTP row behind.
  const leftoverExisting = db.select().from(emailOtp).where(eq(emailOtp.email, existingEmail2)).all();
  const leftoverMissing = db.select().from(emailOtp).where(eq(emailOtp.email, missingEmail2)).all();
  assert(leftoverExisting.length === 0, "existing email: failed send leaves no OTP row");
  assert(leftoverMissing.length === 0, "missing email: failed send leaves no OTP row");

  // --- 5) Invalid email format still rejects fast (not enumeration-sensitive) ---
  const rBadFormat = await sendRegistrationOtp("not-an-email", { sendMail: stubSendMail });
  assert(rBadFormat.ok === false, "malformed email rejected");

  // --- 6) Route-level IP + subnet rate limiting (AUDIT-PLAN D6 acceptance case) ---
  resetRateLimitStoreForTests();
  const fakeIp = `198.51.100.${(process.pid % 200) + 1}`;
  const fakeReq = new Request("http://localhost/api/auth/otp/send", {
    headers: { "cf-connecting-ip": fakeIp },
  });
  assert(clientIpFromHeaders(fakeReq) === fakeIp, "clientIpFromHeaders reads cf-connecting-ip");

  const ipKey = rateLimitKey("otp-send", "ip", fakeIp);
  for (let i = 0; i < OTP_SEND_IP_RATE.max; i += 1) {
    const r = await consumeRateLimit(ipKey, OTP_SEND_IP_RATE);
    assert(r.allowed, `otp-send ip hit ${i + 1}/${OTP_SEND_IP_RATE.max} allowed`);
  }
  const ipDenied = await consumeRateLimit(ipKey, OTP_SEND_IP_RATE);
  assert(!ipDenied.allowed, `otp-send ip: request #${OTP_SEND_IP_RATE.max + 1} from one IP → 429`);

  // Different IP, same /24 subnet — per-IP bucket is fresh, but the shared
  // subnet bucket should already be primed by the loop above (same subnet).
  const neighborIp = fakeIp.replace(/\.\d+$/, ".250");
  assert(
    subnetForIp(fakeIp) === subnetForIp(neighborIp),
    "fake IP and neighbor share the same /24 subnet key",
  );
  const subnetKey = rateLimitKey("otp-send", "subnet", subnetForIp(fakeIp));
  // Drain the subnet bucket directly (independent of the per-IP bucket above).
  let subnetDeniedAt = -1;
  for (let i = 0; i < OTP_SEND_SUBNET_RATE.max + 1; i += 1) {
    const r = await consumeRateLimit(subnetKey, OTP_SEND_SUBNET_RATE);
    if (!r.allowed) {
      subnetDeniedAt = i + 1;
      break;
    }
  }
  assert(
    subnetDeniedAt === OTP_SEND_SUBNET_RATE.max + 1,
    `otp-send subnet: request #${OTP_SEND_SUBNET_RATE.max + 1} from spread IPs in one /24 → 429`,
  );

  // Cleanup temp DB file (best-effort).
  try {
    fs.rmSync(tmpDbPath, { force: true });
  } catch {
    // ignore
  }

  if (failed) {
    console.error(`\n${failed} check(s) failed`);
    process.exit(1);
  }
  console.log("\nall otp-send checks passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
