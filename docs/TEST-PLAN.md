# ChetMedia test plan (coverage + e2e posture)

**Date:** 2026-09-27
**Scope:** What CI runs today, what smoke exists, and what stays residual.

## CI (GitHub Actions)

Workflow: [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) — Ubuntu, `apps/web`:

| Step | Hard fail? | Notes |
|------|------------|-------|
| `npm run lint` | yes (errors) | 0 ESLint **errors** in UI after D15; React Compiler compatibility rules are at `warn` and currently **0** warnings in `src/` (cleared 2026-09-27). Scripts may still have unrelated lint errors. |
| `npm run typecheck` | yes | `tsc --noEmit` |
| `npm run smoke` | yes | Rate-limit, OTP, Fan API key, account-delete-media (+ sibling checks currently wired into smoke) |
| `npm run check:invariants` | yes | Remaining `check-*` (schema, jobs, cron, oauth, search, maintenance, db-restore, episode/franchise/notify, health-probes) |
| `npm run build` | yes | `next build --webpack` with stub CI env |
| Playwright (`test:e2e:ci`) | soft | Optional: `continue-on-error`. Missing browsers/build → exit **2** (not silent green). Intentional local skip: `PLAYWRIGHT_SKIP=1` |

Triggers: `push` / `pull_request` on `main`/`master`.

## Lint debt (documented)

- React Compiler compatibility rules (`set-state-in-effect`, `refs`, …) stay at **warn** by policy.
- **2026-09-27:** UI/`src` compiler warnings cleared (was ~90) via `useSyncExternalStore`, derive-during-render, and deferred mount loads — not blanket `eslint-disable`.
- Soft→hard only applies to **new** invariant scripts / typecheck / build / smoke — not a mass warning-to-error flip.

## Runnable smokes (local)

| Command | Needs server? | Purpose |
|---------|---------------|---------|
| `npm run smoke --prefix apps/web` | no | Core unit smokes (rate-limit/OTP/API-key/media + whatever else is in the script) |
| `npm run check:invariants --prefix apps/web` | no | Full `check-*` invariant set for CI |
| `npm run check:health-probes --prefix apps/web` | no | Discord/TG live probe cache/timeout/configured≠live (D13) |
| `npm run check:schema --prefix apps/web` | no | Required tables / clean SQLite init |
| `npm run test:e2e:ci --prefix apps/web` | build or `PLAYWRIGHT_BASE_URL` | Optional browser smoke; exit 2 if Chromium missing |
| `python scripts/smoke.py` | yes (`:3000` + bridge `:5055`) | Practical HTTP checks (home/catalog/search/…) |

One-time: `npx playwright install chromium` (from `apps/web`).

## Rate-limit backends (D12)

- Non-production default: in-memory (no Redis).
- Production (`NODE_ENV=production`): `REDIS_URL` **required**; missing/unreachable Redis → fail-closed (deny), no memory fallback. Health: `rateLimitBackend` / `rateLimitBackendOk` on admin health.
- Non-prod with `REDIS_URL`: async APIs use Redis; connect failure → memory.
- XFF / X-Real-IP trusted only when `RATE_LIMIT_TRUST_FORWARDED=1`; prefer `CF-Connecting-IP`.
- See TECHNICAL §22. Smoke: `scripts/smoke-rate-limit.ts`.

## Health probes (D13)

- Admin `/api/admin/health`: `discordConfigured` / `discordLive` (+ error code) and Telegram equivalents.
- Live checks: Discord REST `GET /users/@me`, Telegram `getMe`; 4s timeout; 60s in-process cache.
- Public `/status` / `?resource=status`: **no** Discord/TG tokens, configured flags, or live fields.

## Coverage blind spots (residual)

- No Jest/Vitest harness yet — prefer targeted `tsx` scripts over a heavy framework until needed.
- Playwright soft CI: home + public status + `/tv` + catalog/title + catalog→watch HLS (soft-skip without bridge/CDN) + passkey **options** API (no WebAuthn ceremony). `local-qa.spec.ts` is manual-only (`testIgnore`).
- Full Passkey register/login ceremony (virtual authenticator / resident key) still not automated.
- Live HTTP smoke (`scripts/smoke.py`) is **manual / post-deploy**, not CI (needs bridge + catalog + secrets).
- Auth / OAuth / upload / search deep paths — covered by code review + live QA checklist, not automated e2e.

## Suggested expansion order (when capacity)

1. More `tsx` unit smokes for pure helpers (validation bounds, sniff, hls-policy parse).
2. Virtual-authenticator Passkey ceremony e2e when CI Chromium CDP setup is stable.
3. ~~Clear React Compiler lint-debt warnings file-by-file (D15 residual).~~ **Done 2026-09-27** (`src/` = 0 compiler warnings).
