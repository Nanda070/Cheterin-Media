/**
 * Write hardening: listed user-content POST/PUT/PATCH routes must import the
 * write limiter, and the X9 routes must parse bodies via parseJsonBody.
 * Usage: npx tsx scripts/check-write-limits.ts
 */
import fs from "node:fs";
import path from "node:path";

let failed = 0;

function assert(cond: unknown, msg: string) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok: ${msg}`);
  }
}

const root = path.join(__dirname, "..");

function read(rel: string) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

/** X8: routes that must be rate-limited on writes. */
const LIMITED_ROUTES = [
  "src/app/api/comments/route.ts",
  "src/app/api/threads/route.ts",
  "src/app/api/threads/bulk/route.ts",
  "src/app/api/threads/upload/route.ts",
  "src/app/api/threads/[publicId]/route.ts",
  "src/app/api/reactions/route.ts",
  "src/app/api/support/tickets/route.ts",
  "src/app/api/ratings/route.ts",
  "src/app/api/ratings/import-csv/route.ts",
  "src/app/api/collections/route.ts",
  "src/app/api/follows/route.ts",
  "src/app/api/friends/route.ts",
  "src/app/api/vibe/create/route.ts",
  "src/app/api/vibe/[code]/route.ts",
];

for (const rel of LIMITED_ROUTES) {
  const src = read(rel);
  assert(
    src.includes("enforceWriteLimit(") && src.includes('from "@/lib/http/write-limit"'),
    `${rel} applies enforceWriteLimit`,
  );
}

/** X9: routes that must validate bodies with parseJsonBody + a Zod schema. */
const PARSED_ROUTES = [
  "src/app/api/account/delete/route.ts",
  "src/app/api/categories/route.ts",
  "src/app/api/collections/route.ts",
  "src/app/api/comments/report/route.ts",
  "src/app/api/follows/route.ts",
  "src/app/api/friends/route.ts",
  "src/app/api/guest/merge/route.ts",
  "src/app/api/list-preferences/route.ts",
  "src/app/api/notifications/route.ts",
  "src/app/api/player/bookmarks/route.ts",
];

for (const rel of PARSED_ROUTES) {
  const src = read(rel);
  assert(src.includes("parseJsonBody("), `${rel} uses parseJsonBody`);
  assert(!/await req\.json\(\)/.test(src), `${rel} has no raw req.json()`);
}

const indexSrc = read("src/lib/validation/index.ts");
for (const mod of [
  "./account",
  "./categories",
  "./collections",
  "./comment-report",
  "./follows",
  "./friends",
  "./guest",
  "./list-preferences",
  "./notifications",
  "./bookmarks",
]) {
  assert(indexSrc.includes(`from "${mod}"`), `validation index re-exports ${mod}`);
}

if (failed > 0) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nall write-limit checks passed");
