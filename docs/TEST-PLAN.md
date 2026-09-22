# ChetMedia test plan (coverage + e2e posture)

**Date:** 2026-09-22  
**Scope:** What CI runs today, what smoke exists, and what stays deferred.

## CI (GitHub Actions)

Workflow: [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) — Ubuntu, `apps/web`:

| Step | Hard fail? | Notes |
|------|------------|-------|
| `npm run lint` | soft (`continue-on-error`) | Report ESLint without blocking ship |
| `npm run typecheck` | yes | `tsc --noEmit` |
| `npm run smoke` | yes | In-memory rate-limit unit smoke (no server) |
| `npm run build` | yes | `next build --webpack` with stub CI env |

Triggers: `push` / `pull_request` on `main`/`master`.

## Runnable smokes (local)

| Command | Needs server? | Purpose |
|---------|---------------|---------|
| `npm run smoke --prefix apps/web` | no | Rate-limiter allow/deny + header helpers |
| `python scripts/smoke.py` | yes (`:3000` + bridge `:5055`) | Practical HTTP checks (home/catalog/search/…) |

## Coverage blind spots (deferred)

- No Jest/Vitest harness yet — prefer targeted `tsx` scripts over a heavy framework until needed.
- No Playwright / full browser e2e in CI (AUDIT C4 SKIP).
- Live HTTP smoke (`scripts/smoke.py`) is **manual / post-deploy**, not CI (needs bridge + catalog + secrets).
- Redis-backed shared rate limits — deferred until multi-node (see TECHNICAL + AUDIT-PLAN).
- Auth / OAuth / upload / search / HLS deep paths — covered by code review + live QA checklist, not automated e2e.

## Suggested expansion order (when capacity)

1. More `tsx` unit smokes for pure helpers (validation bounds, sniff, hls-policy parse).
2. Optional CI job that curls a **staging** URL (not production) if one exists.
3. Playwright smoke: open `/`, `/catalog`, one title page — only after flake budget is acceptable.
