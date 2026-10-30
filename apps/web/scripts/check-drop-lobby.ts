/**
 * Drop Night lobby: guest identity token + body schema invariants.
 * Usage: npx tsx scripts/check-drop-lobby.ts
 */
import {
  __resetDropGuestSecretForTests,
  guestDisplayName,
  mintDropGuestToken,
  verifyDropGuestToken,
} from "../src/lib/drops/guest";
import { dropCreateBodySchema, dropLobbyPostBodySchema } from "../src/lib/validation/drops";

let failed = 0;
function check(cond: unknown, msg: string) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok: ${msg}`);
  }
}

process.env.AUTH_SECRET = "test-drop-guest-secret-please-change";
__resetDropGuestSecretForTests();

const { guestId, token } = mintDropGuestToken();
check(verifyDropGuestToken(token) === guestId, "valid token round-trips to guest id");
check(verifyDropGuestToken(null) === null, "missing token rejected");
check(verifyDropGuestToken(token.slice(0, -2) + "xx") === null, "tampered signature rejected");
const forged = token.split(".");
forged[1] = "someoneelse";
check(verifyDropGuestToken(forged.join(".")) === null, "swapped guest id rejected");
const exp = mintDropGuestToken({ nowSec: 1000 });
check(verifyDropGuestToken(exp.token, 1000 + 31 * 86400) === null, "expired token rejected");
const second = mintDropGuestToken();
check(second.guestId !== guestId, "each guest gets distinct id (vote key independent of nick)");

check(guestDisplayName("Admin").endsWith("(гость)"), "guest sender always carries guest suffix");
check(guestDisplayName("").startsWith("Гость"), "empty nick falls back");

check(dropLobbyPostBodySchema.safeParse({ action: "chat", message: "hi" }).success, "chat ok");
check(!dropLobbyPostBodySchema.safeParse({ action: "chat", message: "   " }).success, "blank chat rejected");
check(!dropLobbyPostBodySchema.safeParse({ action: "chat", message: "x".repeat(401) }).success, "long chat rejected");
check(!dropLobbyPostBodySchema.safeParse({ action: "nope" }).success, "unknown action rejected");
const v = dropLobbyPostBodySchema.safeParse({ action: "vote" });
check(v.success && v.data.action === "vote" && v.data.choice === "keep", "vote defaults to keep");
check(dropLobbyPostBodySchema.safeParse({ action: "vote", choice: "ep:5" }).success, "ep vote ok");
check(!dropLobbyPostBodySchema.safeParse({ action: "vote", choice: "<script>" }).success, "arbitrary choice rejected");

check(
  dropCreateBodySchema.safeParse({ title: "t", slug: "s", shikimoriId: 1, startsAt: "2030-01-01T00:00:00Z" }).success,
  "drop create ok",
);
check(!dropCreateBodySchema.safeParse({ title: "t", slug: "s", shikimoriId: 1, startsAt: "bad" }).success, "bad date rejected");
check(
  !dropCreateBodySchema.safeParse({ title: "t", slug: "s", shikimoriId: 1, startsAt: "2030-01-01", poster: "javascript:x" }).success,
  "non-http poster rejected",
);

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\ncheck-drop-lobby: all ok");
