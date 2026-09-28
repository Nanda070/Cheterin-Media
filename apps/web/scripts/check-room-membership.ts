/**
 * Phase B: room code entropy + membership token invariants.
 * Usage: npx tsx scripts/check-room-membership.ts
 */
import assert from "node:assert/strict";
import {
  makeRoomCode,
  roomCodeAlphabetSize,
  roomCodeMinEntropyBits,
} from "../src/lib/room/codes";
import {
  __resetRoomMemberSecretForTests,
  mintRoomMemberToken,
  verifyRoomMemberToken,
  roomMemberCookieName,
  memberTokenFromRequest,
} from "../src/lib/room/membership";

let failed = 0;

function check(cond: unknown, msg: string) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok: ${msg}`);
  }
}

process.env.AUTH_SECRET = "test-room-membership-secret-please-change";
__resetRoomMemberSecretForTests();

const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
check(roomCodeAlphabetSize() === alphabet.length, "alphabet size matches invite style");
check(roomCodeMinEntropyBits(6) >= 30, "6-char code ≥ ~30 bits entropy");

const code = makeRoomCode(6);
check(code.length === 6, "makeRoomCode length 6");
check(/^[A-Z2-9]+$/.test(code), "makeRoomCode uses safe alphabet");
check(!/[01OI]/.test(code), "makeRoomCode avoids ambiguous chars");

const samples = new Set(Array.from({ length: 40 }, () => makeRoomCode(6)));
check(samples.size >= 35, "makeRoomCode not stuck on Math.random collision pattern");

const roomId = "room-test-1";
const token = mintRoomMemberToken({
  roomId,
  memberId: "g:abc",
  nickname: "Тестер",
  userId: null,
});
check(Boolean(token.includes(".")), "minted token has segments");
check(verifyRoomMemberToken(token, roomId) != null, "verify accepts valid token");
check(verifyRoomMemberToken(token, "other-room") == null, "verify rejects wrong room");
check(verifyRoomMemberToken("tampered." + token, roomId) == null, "verify rejects garbage");
check(
  verifyRoomMemberToken(token, roomId, Math.floor(Date.now() / 1000) + 10 * 365 * 86400) ==
    null,
  "verify rejects expired",
);

const claims = verifyRoomMemberToken(token, roomId);
check(claims?.memberId === "g:abc", "claims expose memberId");
check(Boolean(claims?.nickname), "claims expose nickname");

check(
  roomMemberCookieName("ab12") === "chetmedia_rm_AB12",
  "cookie name uppercases room code",
);

const req = new Request("https://chetmedia.com/api/rooms", {
  headers: {
    "x-room-member-token": token,
  },
});
check(
  memberTokenFromRequest(req, "AB12", null) === token,
  "memberTokenFromRequest prefers header",
);

const bodyPref = memberTokenFromRequest(
  new Request("https://chetmedia.com/api/rooms"),
  "AB12",
  token,
);
check(bodyPref === token, "memberTokenFromRequest accepts body token");

// Source invariants: rooms route no longer uses Math.random for codes.
import fs from "node:fs";
import path from "node:path";

const roomsRoute = fs.readFileSync(
  path.join(__dirname, "../src/app/api/rooms/route.ts"),
  "utf8",
);
check(roomsRoute.includes("makeRoomCode"), "rooms route uses makeRoomCode");
check(!roomsRoute.includes("Math.random()"), "rooms route dropped Math.random codes");
check(roomsRoute.includes("membership_required"), "rooms route enforces membership");
check(roomsRoute.includes("rateLimitRoomChat"), "rooms route rate-limits chat");

const streamRoute = fs.readFileSync(
  path.join(__dirname, "../src/app/api/rooms/stream/route.ts"),
  "utf8",
);
check(streamRoute.includes("rateLimitRoomSse"), "SSE join is rate-limited");

const joinRoute = fs.readFileSync(
  path.join(__dirname, "../src/app/api/rooms/join/route.ts"),
  "utf8",
);
check(joinRoute.includes("issueRoomMembership"), "join issues membership");

const codesSrc = fs.readFileSync(
  path.join(__dirname, "../src/lib/room/codes.ts"),
  "utf8",
);
check(codesSrc.includes("getRandomValues"), "codes use crypto.getRandomValues");

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll room membership / entropy checks passed.");

// Keep assert imported for strict mode tooling.
assert.ok(true);
