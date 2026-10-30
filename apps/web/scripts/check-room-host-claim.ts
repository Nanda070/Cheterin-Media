/**
 * Phase A2/A3: guest host cookie token + no hostName takeover.
 * Usage: npx tsx scripts/check-room-host-claim.ts
 */
import fs from "node:fs";
import path from "node:path";
import {
  mintRoomHostToken,
  parseRoomHostToken,
  roomHostCookieName,
  roomHostCookieOptions,
  verifyRoomHostToken,
  ROOM_HOST_COOKIE_PREFIX,
} from "../src/lib/room/host-token";

let failed = 0;

function assert(cond: unknown, msg: string) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok: ${msg}`);
  }
}

const t0 = Date.now();
const a = mintRoomHostToken({ roomId: "room-1", code: "ABCDEF", now: t0 });
const b = mintRoomHostToken({ roomId: "room-1", code: "ABCDEF", now: t0 + 1000 });
assert(typeof a === "string" && a.split(".").length === 5, "mint shape");
assert(a !== b, "distinct issuedAt yields distinct tokens");
assert(verifyRoomHostToken(a, { roomId: "room-1", code: "ABCDEF", now: t0 }), "valid token accepted");
assert(!verifyRoomHostToken(a, { roomId: "room-2", code: "ABCDEF" }), "wrong room rejected");
assert(!verifyRoomHostToken(a, { roomId: "room-1", code: "ZZZZZZ" }), "wrong code rejected");
assert(!verifyRoomHostToken("garbage", { roomId: "room-1", code: "ABCDEF" }), "garbage rejected");
assert(!verifyRoomHostToken(null, { roomId: "room-1", code: "ABCDEF" }), "null rejected");

const parsed = parseRoomHostToken(a);
assert(parsed?.roomId === "room-1" && parsed.code === "ABCDEF", "parse fields");

const expired = mintRoomHostToken({
  roomId: "room-1",
  code: "ABCDEF",
  now: Date.now() - 8 * 24 * 60 * 60 * 1000,
});
assert(
  !verifyRoomHostToken(expired, { roomId: "room-1", code: "ABCDEF" }),
  "expired token rejected",
);

const opts = roomHostCookieOptions();
assert(opts.httpOnly === true, "cookie httpOnly");
assert(opts.sameSite === "lax", "cookie sameSite");
assert(opts.path === "/", "cookie path");
assert(roomHostCookieName("ab12").startsWith(ROOM_HOST_COOKIE_PREFIX), "cookie name prefix");

const root = path.join(__dirname, "..");
const route = fs.readFileSync(path.join(root, "src/app/api/rooms/route.ts"), "utf8");
const invite = fs.readFileSync(path.join(root, "src/app/api/rooms/invite/route.ts"), "utf8");
const hostClient = fs.readFileSync(path.join(root, "src/lib/room/host.ts"), "utf8");
const roomView = fs.readFileSync(path.join(root, "src/components/room-view.tsx"), "utf8");
const stream = fs.readFileSync(path.join(root, "src/app/api/rooms/stream/route.ts"), "utf8");

assert(route.includes("mintRoomHostToken"), "POST mints host token");
assert(route.includes("verifyRoomHostToken"), "route verifies host token");
assert(route.includes("publicRoom"), "GET uses publicRoom");
assert(
  !route.includes("claim && claim === room.hostName"),
  "route does not grant host via hostName claim",
);
assert(invite.includes("verifyRoomHostToken"), "invite verifies host token");
const access = fs.readFileSync(path.join(root, "src/lib/room/access.ts"), "utf8");
assert(access.includes("verifyRoomHostToken"), "shared isRoomHost verifies host token");
assert(
  stream.includes("verifyRoomHostToken") ||
    (stream.includes("isRoomHost") && stream.includes("readGuestHostToken")),
  "SSE stream honors guest host cookie (else Play/Pause sync get disabled)",
);
assert(
  !invite.includes("body.hostName.trim() === room.hostName"),
  "invite does not grant host via hostName",
);
assert(hostClient.includes("apiIsHost"), "client trusts apiIsHost");
assert(
  !hostClient.includes("claim && claim === opts.hostName"),
  "client does not grant host via localStorage==hostName",
);
assert(
  roomView.includes("Boolean(apiIsHost)") || roomView.includes("apiIsHost"),
  "room-view uses apiIsHost",
);
assert(!roomView.includes("v.trim() === room.hostName"), "room-view removed nick takeover");

if (failed) {
  console.error(`\n${failed} failure(s)`);
  process.exit(1);
}
console.log("\ncheck-room-host-claim: all ok");
