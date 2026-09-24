# -*- coding: utf-8 -*-
"""Create D4-clean snapshots of shared files, commit D4 only, restore sibling WIP."""
from __future__ import annotations

import json
import re
import shutil
import subprocess
from pathlib import Path

root = Path(r"C:/Users/adnan/Documents/Coding/Cheterin-Media")
backup = Path(r"C:/Users/adnan/AppData/Local/Temp/chetmedia-d4-final-backup")
backup.mkdir(parents=True, exist_ok=True)

paths = [
    "apps/web/src/lib/jobs/queue.ts",
    "apps/web/src/lib/db/schema.ts",
    "apps/web/src/lib/db/index.ts",
    "apps/web/package.json",
    "apps/web/src/lib/changelog/entries.ts",
    "apps/web/src/lib/whats-new.ts",
    "docs/TECHNICAL.md",
    "docs/AUDIT-PLAN-2026-09.md",
]
for rel in paths:
    src = root / rel
    if src.exists():
        dest = backup / rel.replace("/", "__")
        shutil.copy2(src, dest)
print("backed up", len(list(backup.iterdir())), "files")

# --- queue.ts: keep leases, strip EnqueueOptions / dedupe ---
queue = (root / "apps/web/src/lib/jobs/queue.ts").read_text(encoding="utf-8")
queue = queue.replace(
    "import { and, asc, eq, gte, inArray, isNull, lt, lte, or, sql } from \"drizzle-orm\";",
    "import { and, asc, eq, gte, isNull, lt, lte, or, sql } from \"drizzle-orm\";",
)
simple_enqueue = '''/** Enqueue a job. Returns the new job id. */
export function enqueueJob(
  type: JobType,
  payload?: Record<string, unknown> | null,
  scheduleAt = new Date(),
): string {
  const id = crypto.randomUUID();
  const now = new Date();
  getDb()
    .insert(backgroundJobs)
    .values({
      id,
      type,
      payload: payload ? JSON.stringify(payload) : null,
      status: "pending",
      attempts: 0,
      error: null,
      scheduledAt: scheduleAt,
      startedAt: null,
      finishedAt: null,
      createdAt: now,
    })
    .run();
  return id;
}

async function runJob'''
start = queue.find("export type EnqueueOptions")
end = queue.find("async function runJob")
if start < 0 or end < 0:
    if "EnqueueOptions" in queue:
        raise SystemExit("failed to locate EnqueueOptions/runJob markers")
else:
    queue = queue[:start] + simple_enqueue + queue[end + len("async function runJob") :]
    # simple_enqueue already ends with "async function runJob"
if "JOB_LEASE_MS" not in queue or "reclaimExpiredJobs" not in queue or "completeJob" not in queue:
    raise SystemExit("D4 lease API missing after strip")
if "EnqueueOptions" in queue or "inArray" in queue:
    raise SystemExit("dedupe remnants left in queue")
(root / "apps/web/src/lib/jobs/queue.ts").write_text(queue, encoding="utf-8", newline="\n")
print("queue: D4-only")

# --- schema: drop background_jobs.dedupeKey only ---
schema = (root / "apps/web/src/lib/db/schema.ts").read_text(encoding="utf-8")
schema2 = re.sub(
    r"\n  /\*\* Process that holds the lease; completion is conditional on still owning it\. \*/\n  workerId: text\(\"worker_id\"\),\n  /\*\* Cron dedupe key.*?\*/\n  dedupeKey: text\(\"dedupe_key\"\),\n  createdAt:",
    "\n  /** Process that holds the lease; completion is conditional on still owning it. */\n  workerId: text(\"worker_id\"),\n  createdAt:",
    schema,
    count=1,
    flags=re.S,
)
if schema2 == schema:
    # try without cron comment
    schema2 = schema.replace(
        '  workerId: text("worker_id"),\n  /** Cron dedupe key (e.g. job type, or `type:YYYY-MM-DD` for once-daily jobs). */\n  dedupeKey: text("dedupe_key"),\n',
        '  workerId: text("worker_id"),\n',
    )
if "dedupeKey: text(\"dedupe_key\")" in schema2.split("featureFlags")[0]:
    # still on background_jobs — force line remove between workerId and createdAt in that table
    schema2 = re.sub(
        r"(export const backgroundJobs = sqliteTable\(\"background_jobs\", \{[\s\S]*?workerId: text\(\"worker_id\"\),)\n  dedupeKey: text\(\"dedupe_key\"\),",
        r"\1",
        schema2,
        count=1,
    )
(root / "apps/web/src/lib/db/schema.ts").write_text(schema2, encoding="utf-8", newline="\n")
print("schema: lease only on background_jobs")

# --- index: keep lease cols/index; drop dedupe_key + unique index ---
idx = (root / "apps/web/src/lib/db/index.ts").read_text(encoding="utf-8")
idx = idx.replace("      worker_id TEXT,\n      dedupe_key TEXT,\n", "      worker_id TEXT,\n")
idx = re.sub(
    r"\n  addColumnIfMissing\(sqlite, \"background_jobs\", \"dedupe_key\", \"dedupe_key TEXT\"\);\n"
    r"  // Cron dedupe \(D5\):.*?\n"
    r"  // Partial index.*?\n"
    r"  createIndexIfMissing\(\n"
    r"    sqlite,\n"
    r"    \"CREATE UNIQUE INDEX IF NOT EXISTS idx_background_jobs_active_dedupe \" \+\n"
    r"      \"ON background_jobs\(type, dedupe_key\) WHERE dedupe_key IS NOT NULL AND status IN \('pending','running'\)\",\n"
    r"  \);",
    "",
    idx,
    count=1,
    flags=re.S,
)
if "active_dedupe" in idx:
    # fallback simpler strip
    idx = re.sub(
        r"\n  addColumnIfMissing\(sqlite, \"background_jobs\", \"dedupe_key\", \"dedupe_key TEXT\"\);[\s\S]*?"
        r"idx_background_jobs_active_dedupe[\s\S]*?\);\n",
        "\n",
        idx,
        count=1,
    )
(root / "apps/web/src/lib/db/index.ts").write_text(idx, encoding="utf-8", newline="\n")
print("index: lease only")

# --- package.json: only check:jobs ---
pkg = json.loads((root / "apps/web/package.json").read_text(encoding="utf-8"))
pkg["scripts"]["smoke"] = "tsx scripts/smoke-rate-limit.ts"
pkg["scripts"]["check:jobs"] = "tsx scripts/check-job-lease.ts"
(root / "apps/web/package.json").write_text(
    json.dumps(pkg, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n"
)
print("package.json: check:jobs only")

# --- changelog / whats-new D4 only ---
cl = (root / "apps/web/src/lib/changelog/entries.ts").read_text(encoding="utf-8")
# Ensure D4 entry exists at top after array open; remove other 2026-09-23 Phase D sibling entries for commit
d4_entry = '''  {
    id: "2026-09-23-phase-d4-job-leases",
    date: "2026-09-23",
    title: "Jobs: lease / crash recovery",
    items: [
      "Фоновые jobs больше не зависают в running после падения воркера: lease 10 мин + reclaim в pending",
      "Завершение job только владельцем lease — упавший воркер не перезапишет результат",
    ],
  },
'''
# remove any existing 2026-09-23 entries at head
cl2 = re.sub(
    r"export const CHANGELOG_ENTRIES: ChangelogEntry\[\] = \[\n(?:  \{\n    id: \"2026-09-23-[^\"]+\"[\s\S]*?  \},\n)+",
    "export const CHANGELOG_ENTRIES: ChangelogEntry[] = [\n" + d4_entry,
    cl,
    count=1,
)
(root / "apps/web/src/lib/changelog/entries.ts").write_text(cl2, encoding="utf-8", newline="\n")

wn = '''/**
 * «Что нового» — one-time banner content.
 *
 * On each deploy: bump `id` and replace `items` with short user-facing Russian lines.
 * localStorage key is scoped to `id`, so a new deploy shows the modal again.
 */
export type WhatsNewRelease = {
  /** Bump this string whenever you ship a new update notice. */
  id: string;
  /** Dialog title; defaults to «Что нового» in the UI if omitted. */
  title?: string;
  /** Optional ISO date shown under the title. */
  publishedAt?: string;
  /** Short Russian lines (keep to ~2). */
  items: string[];
};

export const WHATS_NEW: WhatsNewRelease = {
  id: "2026-09-23-phase-d4-job-leases",
  title: "Что нового · 23.09",
  publishedAt: "2026-09-23",
  items: [
    "Очередь задач устойчивее к сбоям: зависшие jobs возвращаются в работу",
    "Фоновые обновления каталога и уведомлений не «залипают» после рестарта",
  ],
};

/** localStorage key for this release; value `"1"` means dismissed. */
export function whatsNewStorageKey(id: string = WHATS_NEW.id): string {
  return `chetmedia:whats-new:v:${id}`;
}
'''
(root / "apps/web/src/lib/whats-new.ts").write_text(wn, encoding="utf-8", newline="\n")
print("changelog/whats-new: D4 only")

# TECHNICAL: HEAD jobs claim + lease; keep other HEAD content (ignore sibling D3/OTP for this commit)
head_tech = subprocess.check_output(
    ["git", "show", "HEAD:docs/TECHNICAL.md"], cwd=root, text=True, encoding="utf-8"
)
lease_block = (
    "**Claim:** `processJobQueue` делает `UPDATE … SET status='running' WHERE id=? AND status='pending'` "
    "и пропускает job, если `changes=0` (два воркера не берут один job). Attempts инкрементируются "
    "в том же UPDATE (`attempts = attempts + 1`).\n\n"
    "**Lease / crash recovery (D4):** claim пишет `worker_id` (`w{pid}-{rand}`, per-process) и "
    "`lease_until = now + JOB_LEASE_MS` (10 мин) в `background_jobs`. `processJobQueue` **до** выборки "
    "pending вызывает `reclaimExpiredJobs()`: `running` с истёкшим lease → `pending` "
    "(`error='lease_expired'`, lease/worker очищены, `scheduled_at=now`, attempts сохраняются), "
    "а при `attempts >= MAX_ATTEMPTS` → `failed`. Строки из старых БД без `lease_until` реклеймятся "
    "по возрасту `started_at`. Завершение только conditional: `completeJob` / `failJob` требуют "
    "`status='running' AND worker_id = <свой>`, поэтому упавший воркер, чей job уже перезабрали, "
    "не может переписать результат (`lost` в ответе cron). Check: `npm run check:jobs` "
    "(`scripts/check-job-lease.ts`).\n\n"
    "**New-episode detect**"
)
pat = re.compile(r"\*\*Claim:\*\*.*?\*\*New-episode detect\*\*", re.S)
if not pat.search(head_tech):
    raise SystemExit("TECHNICAL claim missing")
(root / "docs" / "TECHNICAL.md").write_text(
    pat.sub(lease_block, head_tech, count=1), encoding="utf-8", newline="\n"
)
print("TECHNICAL: D4-only")

print("prep done")
