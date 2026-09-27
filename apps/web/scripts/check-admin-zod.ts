/**
 * Residual A2: admin mega + high-risk admin mutating routes must use Zod.
 * Usage: npx tsx scripts/check-admin-zod.ts
 */
import fs from "node:fs";
import path from "node:path";
import {
  adminCachePostBodySchema,
  adminChallengePostBodySchema,
  adminDiskPostBodySchema,
  adminDmcaPatchBodySchema,
  adminDropsPatchBodySchema,
  adminFlagsPatchBodySchema,
  adminFlagsPostBodySchema,
  adminImpersonatePostBodySchema,
  adminJobsPostBodySchema,
  adminMatchingPostBodySchema,
  adminMegaGetQuerySchema,
  adminMegaPostBodySchema,
  adminReportsPatchBodySchema,
  adminRoomsDeleteBodySchema,
  adminRoomsPatchBodySchema,
  adminTicketTemplatesPostBodySchema,
  adminTicketsPatchBodySchema,
  adminUsersPatchBodySchema,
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

const routes: Array<{ file: string; schemas: string[] }> = [
  {
    file: "src/app/api/admin/mega/route.ts",
    schemas: ["parseJsonBody", "adminMegaPostBodySchema", "parseSearchParams", "adminMegaGetQuerySchema"],
  },
  {
    file: "src/app/api/admin/impersonate/route.ts",
    schemas: ["parseJsonBody", "adminImpersonatePostBodySchema"],
  },
  {
    file: "src/app/api/admin/users/route.ts",
    schemas: ["parseJsonBody", "adminUsersPatchBodySchema"],
  },
  {
    file: "src/app/api/admin/flags/route.ts",
    schemas: ["parseJsonBody", "adminFlagsPostBodySchema", "adminFlagsPatchBodySchema"],
  },
  {
    file: "src/app/api/admin/jobs/route.ts",
    schemas: ["parseJsonBody", "adminJobsPostBodySchema"],
  },
  {
    file: "src/app/api/admin/cache/route.ts",
    schemas: ["parseJsonBody", "adminCachePostBodySchema"],
  },
  {
    file: "src/app/api/admin/disk/route.ts",
    schemas: ["parseJsonBody", "adminDiskPostBodySchema"],
  },
  {
    file: "src/app/api/admin/challenge/route.ts",
    schemas: ["parseJsonBody", "adminChallengePostBodySchema"],
  },
  {
    file: "src/app/api/admin/dmca/route.ts",
    schemas: ["parseJsonBody", "adminDmcaPatchBodySchema"],
  },
  {
    file: "src/app/api/admin/drops/route.ts",
    schemas: ["parseJsonBody", "adminDropsPatchBodySchema"],
  },
  {
    file: "src/app/api/admin/matching/route.ts",
    schemas: ["parseJsonBody", "adminMatchingPostBodySchema"],
  },
  {
    file: "src/app/api/admin/rooms/route.ts",
    schemas: ["parseJsonBody", "adminRoomsDeleteBodySchema", "adminRoomsPatchBodySchema"],
  },
  {
    file: "src/app/api/admin/reports/route.ts",
    schemas: ["parseJsonBody", "adminReportsPatchBodySchema"],
  },
  {
    file: "src/app/api/admin/tickets/route.ts",
    schemas: ["parseJsonBody", "adminTicketsPatchBodySchema"],
  },
  {
    file: "src/app/api/admin/ticket-templates/route.ts",
    schemas: ["parseJsonBody", "adminTicketTemplatesPostBodySchema"],
  },
];

for (const { file, schemas } of routes) {
  const src = read(file);
  for (const name of schemas) {
    assert(src.includes(name), `${file} uses ${name}`);
  }
}

const indexSrc = read("src/lib/validation/index.ts");
assert(
  indexSrc.includes('./admin"') || indexSrc.includes("./admin"),
  "index re-exports admin",
);

assert(
  !adminMegaPostBodySchema.safeParse({}).success,
  "mega rejects empty body",
);
assert(
  !adminMegaPostBodySchema.safeParse({ action: "nope" }).success,
  "mega rejects unknown action",
);
assert(
  adminMegaPostBodySchema.safeParse({ action: "maintenance", enabled: true }).success,
  "mega accepts maintenance",
);
assert(
  !adminMegaPostBodySchema.safeParse({ action: "bump_watch", slug: "" }).success,
  "mega bump_watch rejects empty slug",
);
assert(
  adminMegaGetQuerySchema.safeParse({}).success,
  "mega GET defaults kind",
);
assert(
  !adminMegaGetQuerySchema.safeParse({ kind: "nope" }).success,
  "mega GET rejects unknown kind",
);

assert(
  !adminImpersonatePostBodySchema.safeParse({}).success,
  "impersonate rejects empty",
);
assert(
  adminImpersonatePostBodySchema.safeParse({ clear: true }).success,
  "impersonate accepts clear",
);
assert(
  adminImpersonatePostBodySchema.safeParse({ username: "nanda" }).success,
  "impersonate accepts username",
);

assert(
  !adminUsersPatchBodySchema.safeParse({}).success,
  "users patch rejects empty",
);
assert(
  adminUsersPatchBodySchema.safeParse({ userId: "u1", banned: true }).success,
  "users patch accepts ban",
);
assert(
  !adminUsersPatchBodySchema.safeParse({ userId: "u1", role: "god" }).success,
  "users patch rejects bad role",
);

assert(
  !adminFlagsPostBodySchema.safeParse({ key: "threads" }).success,
  "flags post requires enabled",
);
assert(
  adminFlagsPostBodySchema.safeParse({ key: "threads", enabled: false }).success,
  "flags post accepts known key",
);
assert(
  !adminFlagsPostBodySchema.safeParse({ key: "nope", enabled: true }).success,
  "flags post rejects unknown key",
);
assert(
  !adminFlagsPatchBodySchema.safeParse({ key: "threads" }).success,
  "flags patch needs enabled or rollout",
);
assert(
  adminFlagsPatchBodySchema.safeParse({ key: "threads", rolloutPercent: 50 }).success,
  "flags patch accepts rollout",
);

assert(
  adminJobsPostBodySchema.safeParse({ type: "catalog_refresh" }).success,
  "jobs accepts enqueue type",
);
assert(
  adminJobsPostBodySchema.safeParse({ action: "retry", id: "job-1" }).success,
  "jobs accepts retry",
);
assert(
  adminJobsPostBodySchema.safeParse({ action: "prune" }).success,
  "jobs accepts prune",
);
assert(
  !adminJobsPostBodySchema.safeParse({ type: "not_a_job" }).success,
  "jobs rejects unknown type",
);

assert(
  adminCachePostBodySchema.safeParse({ action: "refresh_catalog" }).success,
  "cache accepts refresh",
);
assert(
  !adminCachePostBodySchema.safeParse({ action: "nope" }).success,
  "cache rejects unknown",
);
assert(
  adminDiskPostBodySchema.safeParse({ action: "purge_fetch_cache" }).success,
  "disk accepts purge",
);
assert(
  !adminChallengePostBodySchema.safeParse({ title: "" }).success,
  "challenge rejects empty title",
);
assert(
  adminDmcaPatchBodySchema.safeParse({ id: "t1", status: "resolved" }).success,
  "dmca accepts status",
);
assert(
  !adminDmcaPatchBodySchema.safeParse({ id: "t1", status: "nope" }).success,
  "dmca rejects bad status",
);
assert(
  adminDropsPatchBodySchema.safeParse({ id: "d1", action: "cancel" }).success,
  "drops accepts cancel",
);
assert(
  adminMatchingPostBodySchema.safeParse({ shikimoriId: 1 }).success,
  "matching accepts shikimoriId",
);
assert(
  !adminMatchingPostBodySchema.safeParse({ shikimoriId: 0 }).success,
  "matching rejects id 0",
);
assert(
  !adminRoomsDeleteBodySchema.safeParse({}).success,
  "rooms delete requires id or code",
);
assert(
  adminRoomsPatchBodySchema.safeParse({
    roomId: "r1",
    action: "clear_messages",
  }).success,
  "rooms patch clear_messages",
);
assert(
  !adminReportsPatchBodySchema.safeParse({ action: "resolve" }).success,
  "reports requires id(s)",
);
assert(
  adminReportsPatchBodySchema.safeParse({
    reportId: "r1",
    action: "dismiss",
  }).success,
  "reports accepts dismiss",
);
assert(
  adminTicketsPatchBodySchema.safeParse({
    id: "t1",
    status: "closed",
  }).success,
  "tickets accepts status",
);
assert(
  !adminTicketTemplatesPostBodySchema.safeParse({ title: "x", body: "" }).success,
  "ticket-templates rejects empty body",
);

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll admin Zod checks passed.");
