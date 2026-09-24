# -*- coding: utf-8 -*-
"""Prepare D4-only TECHNICAL + AUDIT-PLAN updates (UTF-8)."""
from __future__ import annotations

import re
import subprocess
from pathlib import Path

root = Path(__file__).resolve().parents[1]

# --- TECHNICAL: HEAD + lease paragraph only (no sibling OTP notes) ---
head_tech = subprocess.check_output(
    ["git", "show", "HEAD:docs/TECHNICAL.md"],
    cwd=root,
    text=True,
    encoding="utf-8",
)
lease_block = (
    "**Claim:** `processJobQueue` делает `UPDATE … SET status='running' WHERE id=? AND status='pending'` "
    "и пропускает job, если `changes=0` (два воркера не берут один job). Attempts инкрементируются "
    "в том же UPDATE (`attempts = attempts + 1`).\n"
    "\n"
    "**Lease / crash recovery (D4):** claim пишет `worker_id` (`w{pid}-{rand}`, per-process) и "
    "`lease_until = now + JOB_LEASE_MS` (10 мин) в `background_jobs`. `processJobQueue` **до** выборки "
    "pending вызывает `reclaimExpiredJobs()`: `running` с истёкшим lease → `pending` "
    "(`error='lease_expired'`, lease/worker очищены, `scheduled_at=now`, attempts сохраняются), "
    "а при `attempts >= MAX_ATTEMPTS` → `failed`. Строки из старых БД без `lease_until` реклеймятся "
    "по возрасту `started_at`. Завершение только conditional: `completeJob` / `failJob` требуют "
    "`status='running' AND worker_id = <свой>`, поэтому упавший воркер, чей job уже перезабрали, "
    "не может переписать результат (`lost` в ответе cron). Check: `npm run check:jobs` "
    "(`scripts/check-job-lease.ts`).\n"
    "\n"
    "**New-episode detect**"
)
pat = re.compile(r"\*\*Claim:\*\*.*?\*\*New-episode detect\*\*", re.S)
if not pat.search(head_tech):
    raise SystemExit("TECHNICAL claim block not found in HEAD")
(root / "docs" / "TECHNICAL.md").write_text(
    pat.sub(lease_block, head_tech, count=1), encoding="utf-8", newline="\n"
)
print("TECHNICAL: D4-only lease note applied")

# --- AUDIT-PLAN ---
audit_path = root / "docs" / "AUDIT-PLAN-2026-09.md"
text = audit_path.read_text(encoding="utf-8")

bullet = (
    "- **2026-09-23 — D4 (local, not pushed):** Job leases / crash recovery — "
    "`background_jobs.lease_until` + `worker_id`; `claimPendingJob` takes a 10m lease; "
    "`reclaimExpiredJobs` before each `processJobQueue` tick (`running` expired → `pending`, "
    "exhausted attempts → `failed`); `completeJob`/`failJob` conditional on owning worker. "
    "Check: `npm run check:jobs` (33 invariants). Reality matrix jobs stuck / D4 → закрыт в коде.\n"
)
if "— D4 (local, not pushed):**" not in text:
    needle = "- **2026-09-23 — Phase D Tests (plan only):**"
    if needle in text:
        text = text.replace(needle, bullet + needle, 1)
    else:
        raise SystemExit("AUDIT insert point missing")

text = text.replace(
    "| D1–D8 | Phase D high (mostly `backend`; D8=`infra/CI`; P0/P1/P2 tagged) | **IN PROGRESS** — D2 **DONE** local (2026-09-23); rest per siblings |",
    "| D1–D8 | Phase D high (mostly `backend`; D8=`infra/CI`; P0/P1/P2 tagged) | **IN PROGRESS** — D2+D4 **DONE** local (2026-09-23); rest per siblings |",
    1,
)
text = text.replace(
    "| D4 | **High** | `backend` | **P0 критично** | Job lease / crash recovery | ☐ backlog |",
    "| D4 | **High** | `backend` | **P0 критично** | Job lease / crash recovery | **DONE** (2026-09-23, local) |",
    1,
)

old_d4 = """#### D4. Jobs зависают после crash процесса — **High** — `backend` — **P0 критично** — ☐

- **Слой / важность:** backend · P0 must (очередь мёртвая после crash)
- **Проблема:** job в `running` не возвращается в очередь после падения воркера.
- **Файлы:** `apps/web/src/lib/jobs/queue.ts` (~228–285); cron/worker entry.
- **Fix:**
  - `leaseUntil`;
  - reclaim expired `running` → `pending`;
  - хранить `workerId`;
  - recovery sweep перед обработкой;
  - complete только через conditional update.
- **Effort:** M (поверх A7 atomic claim)"""

new_d4 = """#### D4. Jobs зависают после crash процесса — **High** — `backend` — **P0 критично** — **DONE** (2026-09-23, local)

- **Слой / важность:** backend · P0 must (очередь мёртвая после crash)
- **Проблема:** job в `running` не возвращается в очередь после падения воркера.
- **Файлы:** `apps/web/src/lib/jobs/queue.ts`; schema/migration `lease_until` / `worker_id`; cron tick via `processJobQueue`.
- **Done:**
  - `leaseUntil` (+ `JOB_LEASE_MS` = 10 мин) на claim;
  - `reclaimExpiredJobs`: expired `running` → `pending` (`error=lease_expired`); `attempts >= MAX_ATTEMPTS` → `failed`;
  - `workerId` per process; recovery sweep перед обработкой;
  - `completeJob` / `failJob` только conditional (`status=running AND worker_id=…`);
  - legacy rows без `lease_until` — reclaim по возрасту `started_at`;
  - check: `npm run check:jobs` (`scripts/check-job-lease.ts`, 33 invariants) + CI step.
- **Effort:** M (поверх A7 atomic claim)"""

if old_d4 not in text:
    raise SystemExit("D4 section not found exactly")
text = text.replace(old_d4, new_d4, 1)
text = text.replace(
    "- [ ] D4 — job lease reclaim: unit на `queue.ts`",
    "- [x] D4 — job lease reclaim: unit на `queue.ts` (`scripts/check-job-lease.ts`, 33 invariants, 2026-09-23, local)",
    1,
)

audit_path.write_text(text, encoding="utf-8", newline="\n")
print("AUDIT-PLAN: D4 marked DONE")
