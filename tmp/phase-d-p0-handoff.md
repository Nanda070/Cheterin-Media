# Phase D P0 handoff (git hygiene)

**When:** 2026-09-23  
**Branch:** `main` (ahead of `origin/main` by 12 commits; **do not push**)  
**Index:** fully unstaged (`git reset HEAD` done twice — siblings briefly re-staged; re-cleared). All Di WIP is working-tree only. Expect concurrent sibling edits; re-check `git status` before you `git add`.  
**Stashes (KEEP — do not drop):**
- `stash@{0}` — Claude Phase D WIP on `1def6b2` (tracked-file backup; D6 matches WT)
- `stash@{1}` — Cursor cloud-agent move (`docs/TECHNICAL.md` only)

**Primary source of truth:** working tree. Prefer WT over stash when they diverge. Restore from stash with `git checkout stash@{0} -- <paths>` only if a path is missing; never `stash drop` / `stash pop`.

---

## D2 middleware / proxy resolution

| Path | Status |
| --- | --- |
| `apps/web/src/middleware.ts` | **Deleted** in WT (matches stash). Do **not** restore. |
| `apps/web/src/proxy.ts` | **Present** (untracked) — Next 16 network boundary + maintenance gate |
| `apps/web/src/lib/maintenance/gate.ts` | **Present** (untracked) |

Direction is intentional: `proxy.ts` + `gate.ts`, no half-state with both middleware and proxy.

---

## Per-Di matrix

### D1 — OAuth state / Discord link / Shikimori

| File | Present |
| --- | --- |
| `apps/web/src/lib/auth/oauth-state.ts` | Y (modified) |
| `apps/web/src/lib/discord/oauth.ts` | Y (untracked) |
| `apps/web/src/app/api/auth/discord/route.ts` | Y (modified) |
| `apps/web/src/app/api/auth/discord/callback/route.ts` | Y (modified) |
| `apps/web/src/app/api/auth/discord/link/route.ts` | Y (untracked) |
| `apps/web/src/app/api/auth/shikimori/route.ts` | Y (modified) |
| `apps/web/src/app/api/auth/shikimori/callback/route.ts` | Y (modified) |
| `apps/web/scripts/check-oauth-state.ts` | Y (modified) |

**Suggested commit scope:** oauth-state + discord/shikimori routes + `discord/oauth.ts` + `discord/link/` + `check-oauth-state.ts` (+ CI/package wiring only if you add a dedicated script).  
**Check:** `npx tsx scripts/check-oauth-state.ts`  
**Warning:** not yet a separate `package.json` script / CI step.

---

### D2 — Server maintenance gate

| File | Present |
| --- | --- |
| `apps/web/src/lib/maintenance/gate.ts` | Y (untracked) |
| `apps/web/src/proxy.ts` | Y (untracked) |
| `apps/web/src/middleware.ts` | deleted (keep deleted) |
| `apps/web/scripts/check-maintenance-gate.ts` | Y (untracked; sibling may be finishing) |
| `apps/web/src/components/maintenance-gate.tsx` | Y (modified; UI — coordinate if shared) |

**Suggested commit scope:** `lib/maintenance/` + `proxy.ts` + middleware deletion + `check-maintenance-gate.ts` (+ client gate only if intentional in same slice).  
**Warning:** do not resurrect `middleware.ts`. Confirm Next 16 picks up `proxy.ts` before ship.

---

### D3 — DB restore streaming / harden

| File | Present |
| --- | --- |
| `apps/web/src/lib/admin/db-restore.ts` | Y (untracked) |
| `apps/web/src/app/api/admin/db/restore/route.ts` | Y (modified) |
| `apps/web/scripts/check-db-restore.ts` | Y (untracked) |
| `apps/web/src/components/admin-db-panel.tsx` | Y (modified; small UI — include if tied to restore) |

**Suggested commit scope:** `db-restore.ts` + restore route + `check-db-restore.ts` (+ admin-db-panel if needed).  
**Check:** `npx tsx scripts/check-db-restore.ts`  
**Warning:** script not wired in `package.json` / CI yet.

---

### D4 — Job leases

| File | Present |
| --- | --- |
| `apps/web/src/lib/jobs/queue.ts` | Y (modified) |
| `apps/web/src/lib/db/schema.ts` | Y (`leaseUntil` on `background_jobs`) |
| `apps/web/src/lib/db/index.ts` | Y (`lease_until` + index migration) |
| `apps/web/scripts/check-job-lease.ts` | Y (untracked) |

**Suggested commit scope:** `queue.ts` + schema/index lease bits + `check-job-lease.ts` + `package.json` `check:jobs` + CI step (already sketched in WT).  
**Check:** `npm run check:jobs`  
**Warning:** WT `queue.ts` **differs from `stash@{0}`** (WT leaner). Prefer WT; do not blindly checkout stash over WT.

---

### D5 — Cron dedupe

| File | Present |
| --- | --- |
| `apps/web/src/app/api/jobs/cron/route.ts` | Y (`dedupeKey` usage present) |
| `apps/web/scripts/check-cron-dedupe.ts` | Y (untracked) |
| schema `background_jobs.dedupe_key` | Y (in schema/index) |

**Suggested commit scope:** cron route + any queue/schema dedupe pieces owned by D5 + `check-cron-dedupe.ts`.  
**Check:** `npx tsx scripts/check-cron-dedupe.ts`  
**Warning:** overlaps D4 on `queue.ts` / schema / `index.ts` — coordinate before commit; script not in CI yet.

---

### D6 — OTP send rate-limit / enumeration

| File | Present |
| --- | --- |
| `apps/web/src/app/api/auth/otp/send/route.ts` | Y (modified; matches `stash@{0}`) |
| `apps/web/src/lib/auth/email-otp.ts` | Y (modified; matches stash) |
| `apps/web/src/lib/http/rate-limit.ts` | Y (modified; matches stash) |
| `apps/web/scripts/check-otp-send.ts` | Y (untracked) |
| `apps/web/scripts/smoke-rate-limit.ts` | Y (modified) |

**Suggested commit scope:** otp/send + email-otp + rate-limit + check-otp-send + smoke-rate-limit (+ `package.json` smoke chain already includes check-otp-send).  
**Check:** `npm run smoke` or `npx tsx scripts/check-otp-send.ts`  
**Backup copies:** `tmp/d6-*.ts` / `tmp/d6-stash-diff.patch` (reference only).

---

## Shared / sticky files (coordinate — do not sole-claim)

| Path | Why |
| --- | --- |
| `apps/web/package.json` | smoke / check:jobs scripts |
| `.github/workflows/ci.yml` | smoke + check:jobs steps |
| `apps/web/src/lib/db/schema.ts` / `index.ts` | D4 leases + D5 dedupe columns |
| `apps/web/src/lib/jobs/queue.ts` | D4 leases + D5 enqueue dedupe |
| `docs/AUDIT-PLAN-2026-09.md` | progress notes (already dirty) |
| `docs/TECHNICAL.md` | ops notes (dirty; also in stash@{1}) |
| `apps/web/src/lib/changelog/entries.ts` / `whats-new.ts` | sibling-touched; plan-chunk docs |
| `apps/web/src/lib/features/ab-subject.ts` | cookie name sync with `proxy.ts` |

---

## Git hygiene rules for sibling agents

1. Commit **only your Di paths**; leave siblings’ files unstaged.
2. Do **not** `git stash drop` / `pop` `stash@{0}` or `stash@{1}`.
3. Do **not** push / deploy (big-plan multi-agent override).
4. Before commit: `git status` + rebase/merge onto latest local HEAD so siblings’ commits aren’t lost.
5. If a needed tracked file is empty/missing but in stash: `git checkout stash@{0} -- <path>` (keeps stash).

---

## Blockers

**None for continuing D1–D6.** All listed key files are on disk; index is clean of staged mixed commits; stashes preserved.

Residual risks (not blockers): shared-file collisions; D1/D2/D3/D5 check scripts not all CI-wired yet; WT `queue.ts` ≠ stash — use WT.
