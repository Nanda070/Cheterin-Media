/**
 * Residual A2: rooms + imports routes must use Zod via parseJsonBody.
 * Usage: npx tsx scripts/check-rooms-imports-zod.ts
 */
import fs from "node:fs";
import path from "node:path";
import {
  listImportXmlBodySchema,
  roomPatchBodySchema,
  roomPostCreateBodySchema,
} from "../src/lib/validation";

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

const roomsRoute = read("src/app/api/rooms/route.ts");
assert(roomsRoute.includes("parseJsonBody"), "rooms route uses parseJsonBody");
assert(
  roomsRoute.includes("roomPostCreateBodySchema"),
  "rooms POST uses roomPostCreateBodySchema",
);
assert(
  roomsRoute.includes("roomPatchBodySchema"),
  "rooms PATCH uses roomPatchBodySchema",
);

for (const name of ["social", "mute", "invite"] as const) {
  const src = read(`src/app/api/rooms/${name}/route.ts`);
  assert(src.includes("parseJsonBody"), `rooms/${name} uses parseJsonBody`);
}

for (const name of [
  "import-xml",
  "import-diff",
  "anixart",
  "shikimori",
] as const) {
  const src = read(`src/app/api/lists/${name}/route.ts`);
  assert(src.includes("parseJsonBody"), `lists/${name} uses parseJsonBody`);
}

const csv = read("src/app/api/ratings/import-csv/route.ts");
assert(csv.includes("parseJsonBody"), "ratings/import-csv uses parseJsonBody");

const indexSrc = read("src/lib/validation/index.ts");
assert(indexSrc.includes('./rooms"') || indexSrc.includes("./rooms"), "index re-exports rooms");
assert(
  indexSrc.includes('./imports"') || indexSrc.includes("./imports"),
  "index re-exports imports",
);

const badCreate = roomPostCreateBodySchema.safeParse({});
assert(!badCreate.success, "room create rejects empty body");

const badPatch = roomPatchBodySchema.safeParse({ action: "nope" });
assert(!badPatch.success, "room patch rejects unknown action");

const badXml = listImportXmlBodySchema.safeParse({ xml: "" });
assert(!badXml.success, "import-xml rejects empty xml");

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll rooms/imports Zod checks passed.");
