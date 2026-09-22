# ChetMedia test plan (coverage + e2e posture)

**Date:** 2026-09-22  
**Scope:** What CI runs today, what smoke exists, and what stays residual.

## CI (GitHub Actions)

Workflow: [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) — Ubuntu, `apps/web`:

| Step | Hard fail? | Notes |
|------|------------|-------|
| `npm run lint` | soft (`continue-on-error`) | Report ESLint without blocking ship |
| `npm run typecheck` | yes | `tsc --noEmit` |
| `npm run smoke` | yes | Rate-limit unit smoke (no server; memory path) |
| `npm run build` | yes | `next build --webpack` with stub CI env |
| `npm run test:e2e:ci` | soft (`continue-on-error`) | Playwright smoke; **skips** if Chromium missing or `PLAYWRIGHT_SKIP=1` |

Triggers: `push` / `pull_request` on `main`/`master`.

## Runnable smokes (local)

| Command | Needs server? | Purpose |
|---------|---------------|---------|
| `npm run smoke --prefix apps/web` | no | Rate-limiter allow/deny + header helpers |
| `npm run test:e2e --prefix apps/web` | yes (`next start` via Playwright `webServer`, or `PLAYWRIGHT_BASE_URL`) | Browser smoke: `/` + public status JSON |
| `npm run test:e2e:ci --prefix apps/web` | same | Same as above, but exits 0 if browsers not installed |
| `python scripts/smoke.py` | yes (`:3000` + bridge `:5055`) | Practical HTTP checks (home/catalog/search/…) |

One-time: `npx playwright install chromium` (from `apps/web`).

## Rate-limit backends

- Default: in-memory (no Redis).
- Optional: set `REDIS_URL` — async limiter APIs use Redis; connect failure → memory (site boots either way). See TECHNICAL §22.

## Coverage blind spots (residual)

- No Jest/Vitest harness yet — prefer targeted `tsx` scripts over a heavy framework until needed.
- Playwright: smoke only (home + status). Catalog / title / auth / HLS paths not automated.
- Live HTTP smoke (`scripts/smoke.py`) is **manual / post-deploy**, not CI (needs bridge + catalog + secrets).
- Auth / OAuth / upload / search / HLS deep paths — covered by code review + live QA checklist, not automated e2e.
- CI does not install Chromium by default (optional enable via install step).

## Suggested expansion order (when capacity)

1. More `tsx` unit smokes for pure helpers (validation bounds, sniff, hls-policy parse).
2. Optional CI job that curls a **staging** URL (not production) if one exists.
3. Expand Playwright: `/catalog`, one title page — only after flake budget is acceptable.
4. Default `npx playwright install --with-deps chromium` in CI once smoke is stable.
