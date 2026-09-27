# ChetMedia test plan (coverage + e2e posture)

**Date:** 2026-09-24
**Scope:** What CI runs today, what smoke exists, and what stays residual.

## CI (GitHub Actions)

Workflow: [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) — Ubuntu, `apps/web`:

| Step | Hard fail? | Notes |
|------|------------|-------|
| `npm run lint` | yes | Blocking ESLint gate; 0 errors after D15 cleanup |
| `npm run typecheck` | yes | `tsc --noEmit` |
| `npm run smoke` | yes | Rate-limit, OTP, Fan API key и account-delete-media checks |
| `npm run build` | yes | `next build --webpack` with stub CI env |
| `npm run test:e2e` | yes | Chromium is installed in CI with `npx playwright install --with-deps chromium` |

Triggers: `push` / `pull_request` on `main`/`master`.

## Runnable smokes (local)

| Command | Needs server? | Purpose |
|---------|---------------|---------|
| `npm run smoke --prefix apps/web` | no | Rate-limit/OTP/API-key checks + account media cleanup/orphan sweep |
| `npm run check:schema --prefix apps/web` | no | Required tables and clean SQLite initialization |
| `npm run test:e2e --prefix apps/web` | yes (`next start` via Playwright `webServer`, or `PLAYWRIGHT_BASE_URL`) | Browser smoke: `/` + public status JSON |
| `npm run test:e2e --prefix apps/web` | same | Blocking CI smoke after Chromium installation and `seed-local-qa.ts`; local runs require a browser and QA seed |
| `python scripts/smoke.py` | yes (`:3000` + bridge `:5055`) | Practical HTTP checks (home/catalog/search/…) |

One-time: `npx playwright install chromium` (from `apps/web`).

## Rate-limit backends (D12)

- Non-production default: in-memory (no Redis).
- Production (`NODE_ENV=production`): `REDIS_URL` **required**; missing/unreachable Redis → fail-closed (deny), no memory fallback. Health: `rateLimitBackend` / `rateLimitBackendOk` on admin health.
- Non-prod with `REDIS_URL`: async APIs use Redis; connect failure → memory.
- XFF / X-Real-IP trusted only when `RATE_LIMIT_TRUST_FORWARDED=1`; prefer `CF-Connecting-IP`.
- See TECHNICAL §22. Smoke: `scripts/smoke-rate-limit.ts`.

## Coverage blind spots (residual)

- No Jest/Vitest harness yet — prefer targeted `tsx` scripts over a heavy framework until needed.
- Playwright: smoke only (home + status). Catalog / title / auth / HLS paths not automated.
- Live HTTP smoke (`scripts/smoke.py`) is **manual / post-deploy**, not CI (needs bridge + catalog + secrets).
- Auth / OAuth / upload / search / HLS deep paths — covered by code review + live QA checklist, not automated e2e.
- CI installs Chromium before the blocking Playwright smoke; broader catalog/title/auth/HLS coverage remains residual.

## Suggested expansion order (when capacity)

1. More `tsx` unit smokes for pure helpers (validation bounds, sniff, hls-policy parse).
2. Optional CI job that curls a **staging** URL (not production) if one exists.
3. Expand Playwright: `/catalog`, one title page — only after flake budget is acceptable.
4. Default `npx playwright install --with-deps chromium` in CI once smoke is stable.
