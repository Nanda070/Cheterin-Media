# ChetMedia audit reality-check + implementation plan

> ## Agent-doable work — FORMALLY COMPLETE (2026-09-27)
>
> **Status:** Phase A/B/C + Phase D **D1–D15 DONE**. Residuals wave **DONE in code** (local): CSP Report-Only, Zod rooms/imports + admin mega/mutating APIs, jobs DLQ, Playwright catalog/title/`/tv`/HLS soft + passkey options, D14 `--down` CLI, error/request IDs MVP, proxy quotas + restore-only body size, React Compiler `src/` warnings **0**.  
> Ops note landed: prod `CHETMEDIA_AUTO_MIGRATE=0`.  
> **User-only residuals (SKIP / not agent):** enforcing CSP (after report data); Passkey **ceremony** e2e (options API covered); full Sentry/alerts vendor (hook ready); Postgres until multi-node need.  
> **No push/deploy** from this close — ship only on explicit user ask.
>
> Devblog: massive user-facing waves in `entries.ts` + `whats-new.ts` (incl. `2026-09-27-residuals-polish`). Working draft deleted (lifecycle complete).

**Date:** 2026-09-22  
**Scope:** Security / infra holes still real on production shape (single-node SQLite on AWS Ubuntu), plus SEO / architecture / product backlog triage.  
**Constraints:** Redis **required in production** via `REDIS_URL` for rate limits (D12; memory only non-prod; site still boots but limits fail-closed without Redis); no Postgres until real multi-node need; no invented legal identity; Discord notify only via `apps/web/scripts/discord-dm.mjs` (UTF-8); maintenance around deploys per ops rules.  
**This document:** research + plan only. Shipping still requires user approval, then push → maintenance → deploy → live QA → notify.

## Прогресс

- **2026-09-27 — Formal close (agent-doable):** All agent backlog for this plan **DONE**. User-only leftovers marked **SKIP / user** in §B (enforcing CSP, Passkey ceremony e2e, Sentry vendor, Postgres). Devblog draft removed after massive `entries.ts` / `whats-new` sync. Local commits only; no push/deploy.
- **2026-09-27 — Proxy quotas + restore-only body size (local, not pushed):** `lib/proxy/quota.ts` — per-IP byte budget (256 MiB/min) + concurrent (8) + structured `[proxy]` logs; wired into `/api/proxy/hls`. nginx: server `client_max_body_size 10m`, `200m` only on `/api/admin/db/restore` (+ `build-web.sh` SSL patch). Check: `npm run check:proxy-quota` (in `check:invariants`). Reality matrix proxy quotas + body size → **Уже есть**.
- **2026-09-27 — Error tracking / request IDs MVP (local, not pushed):** `lib/observability/*` — `x-request-id` in `proxy.ts` (accept/mint + echo + forward); structured JSON `structuredLog` / `reportError`; `apiErrorResponse`; optional `SENTRY_DSN`/`ERROR_TRACKING_DSN` + `registerErrorReporter` (no vendor SDK). Check: `npm run check:observability` (in `check:invariants`). Reality matrix error tracking + architecture «Unified error handler + request ID» → MVP done.
- **2026-09-27 — Zod admin mega + admin APIs (local, not pushed):** `lib/validation/admin.ts` + `parseJsonBody`/`parseSearchParams` on admin mega, impersonate, users, flags, jobs, cache, disk, challenge, dmca, drops, matching, rooms, reports, tickets, ticket-templates. Check: `check:admin-zod` (in `check:invariants`). Reality matrix #10 → admin mutating closed in code (non-admin leftovers still optional).
- **2026-09-27 — Playwright HLS + passkey options (local, not pushed):** Soft e2e `catalog-watch-hls.spec.ts` (catalog→title→watch player/resolve; HLS proxy play when sources exist, soft-skip without bridge/CDN); `passkey-options.spec.ts` (login options API + optional UI, **no** WebAuthn ceremony); shared `e2e/helpers/*`; `local-qa.spec.ts` `testIgnore` so soft CI stays lean. Ceremony e2e still **SKIP / user**.
- **2026-09-27 — Residuals wave (local, not pushed):** CSP Report-Only in nginx; Zod on rooms + list imports; jobs DLQ (`listFailedJobs` / retry / prune); D14 `db:migrate --down` + check; Playwright `catalog-title` + `/tv` smoke; reality matrix #4–#7/#11/#13 synced. Checks: `check:rooms-imports-zod`, `check:job-dlq`, `check:watch-source-pick`.
- **2026-09-27 — Devblog massive sync:** user-facing волны → `entries.ts` + `whats-new.ts` (`2026-09-27-audit-tv-wave`, then `2026-09-27-residuals-polish`). Draft lifecycle complete → **deleted**.
- **2026-09-22 — A4 verify (local, not pushed):** Search normalize edge cases — soft RU declension rank, `clampSearchQuery` (120) + history reject over-length, extended `check-search-normalize.ts`. Code in `88c7097` (+ changelog); no push.
- **2026-09-22 — Phase B1–B4 (local, not pushed):** Discord OAuth CSRF `state`; Telegram webhook fail-closed in production; `destroyAllSessions` on password change/reset (+ admin password patch); OTP preview no longer calls `failAttempt`. Reality matrix #1/#5/#6/#7 → закрыты в коде (статус матрицы обновить после ship).
- **2026-09-22 — A5 (local, not pushed):** `lib/uploads/sniff.ts` magic bytes on avatar / banner / threads uploads; spoofed MIME rejected. Reality matrix #8 → закрыт в коде.
- **2026-09-22 — A5b (local, not pushed):** `lib/uploads/sanitize.ts` + `sharp` — re-encode / strip metadata / edge+pixel caps on avatar / banner / threads; fail-closed. Note: earlier commit `88c7097` had A5b message but only search files (staging race); real A5b code lands in this follow-up commit.
- **2026-09-22 — A2 (local, not pushed):** `lib/validation/*` Zod каркас + `parseJsonBody` / `parseSearchParams`; wired progress / comments / lists / ratings. Invalid body → 400 `{ error, issues? }`. Rooms / further routes — iterate. Reality matrix #10 → частично.
- **2026-09-22 — Episode notify detect (local, not pushed):** cron/jobs живы, но детект сравнивал `episodes_total` (план сезона) → курсоры навсегда на 12/13/24, **0** `new_episode` / delivery. Fix: listed ordinals + shiki match + heal (`lib/notifications/new-episodes.ts`).
- **2026-09-22 — B5 + B6 (local, not pushed):** `getActorUser` throttles `lastSeenAt` to ≤1/10 min; `writeAdminAudit` on ban/unban, role change, admin password reset, DB restore. Reality matrix #14 + admin audit gaps → закрыты в коде.
- **2026-09-22 — B8 + C2 (local, not pushed):** nginx security headers in `deploy/oracle/nginx/chetmedia.conf` (no strict CSP; HSTS via CF note); `robots.ts` + chunked `sitemap.ts` from catalog snapshot. Reality matrix SEO robots/sitemap + nginx headers → закрыты в коде (CSP/HSTS origin still deferred).
- **2026-09-22 — C3 (local, not pushed):** `metadataBase` + root OG/Twitter; anime/watch `alternates.canonical` + Twitter cards; JSON-LD `TVSeries` / `VideoObject`. Reality matrix OG/Twitter/JSON-LD + canonical → закрыты в коде.
- **2026-09-22 — B7 + C1 (local, not pushed):** Zod hard bounds `episode≥1` / `seconds≥0` (+ caps) for progress/comments; DB restore requires maintenance, `PRAGMA integrity_check`, schema probe, staging→rename with rollback. Reality matrix #16 + #12 → закрыты в коде.
- **2026-09-22 — B1 verify (local, not pushed):** Shared `lib/auth/oauth-state.ts` for Discord + Shikimori (mint on redirect response, timing-safe verify, clear cookie on callback). Telegram Login Widget routes retired (redirect only). Check: `npx tsx scripts/check-oauth-state.ts`. Reality matrix #1 → закрыт в коде.
- **2026-09-22 — Infra deferred gaps (local, not pushed):** Optional Redis rate-limit when `REDIS_URL` set (else memory; fail-open to memory); Playwright smoke scaffold (`e2e/smoke.spec.ts`) + optional CI step that skips if browsers missing. Residual: full Playwright suite / catalog title e2e; Redis not required in prod.
- **2026-09-22 — C4 + rate-limit polish (local, not pushed):** GitHub Action CI + unit smoke + rate-limit headers/keys; Redis deferred; Playwright deferred; no production push.
- **2026-09-22 — B9 (local, not pushed):** Health extensions — SQLite open + on-disk size; Discord/TG token-configured booleans (no Bot API spam, no secrets). Wired into `/api/admin/health`, `/status`, `?resource=status`. Reality matrix Health SQLite/Discord/TG → закрыт в коде (SMTP/AniCLI уже были).
- **2026-09-22 — C4–C7 (local, not pushed):** CI Ubuntu workflow; cleanup_expired job; because-shelf with genre reasons; list notify-bulk.
- **2026-09-22 — C8 (local, not pushed):** Mass list edit — `/api/lists/bulk-edit` (setStatus/delete by ids or tab) + list UI multi-select move/delete.
- **2026-09-22 — C9 quotes/mentions (local, not pushed):** `comments.quote_of_id` + @username mentions; in-app `comment_quote` / `comment_mention` notifications; UI on episode + anime comments. «Today» stays partial (home CW + «Сегодня выйдет»). Passkeys / side-by-side / trust — other agents.
- **2026-09-22 — C9 side-by-side + source trust (local, not pushed):** A|B compare under watch player (shared timecode, optional dual HLS panes); `GET /api/watch/source-trust` + resolve→`provider_sla_samples`; trust badges in player menu / «Ещё». Passkeys still other agent.
- **2026-09-22 — C9 Passkeys (local, not pushed):** Real WebAuthn via `@simplewebauthn/server` + `@simplewebauthn/browser` — register/link + delete in settings, passwordless login on `/login`; stub `register_passkey_stub` removed. Residual: no browser ceremony e2e in this slice; `SITE_URL` origin/rpID must match the browser host.
- **2026-09-23 — Phase D backlog (plan only):** Post-ship security/ops hardening — 8 high + 7 medium (OAuth impersonation link, server maintenance gate, restore streaming, job leases, cron dedupe, OTP IP limits, account-delete media, real CI gate; HLS DNS/TOCTOU + playlist rewriter, API key header-only, Redis-required rate limit, live health probes, versioned migrations, lint debt in watch-player). Раздел **H) Phase D**. Код не трогали.
- **2026-09-23 — Phase D tags (plan only):** Layer (`backend` / `frontend` / `infra/CI` / `mixed`) + impl priority P0/P1/P2 на каждом D1–D15; summary tables в начале раздела H. Честно: D1–D14 mostly backend; D8 = CI; D15 = frontend. Код не трогали.
- **2026-09-23 — D2 (local, not pushed):** Server-side maintenance gate — `lib/maintenance/gate.ts` (`requireMaintenanceAllowed` for POST/PUT/PATCH/DELETE; allowlist `/status` `/admin` `/api/admin` auth `/api/health`); enforced in Next 16 `src/proxy.ts` (deprecated `middleware.ts` removed). Client `MaintenanceGate` UI-only. Tests: `npx tsx scripts/check-maintenance-gate.ts`.
- **2026-09-23 — D3 (local, not pushed):** DB restore больше не читает весь upload в память — `lib/admin/db-restore.ts` (`getMaxRestoreBytes` через `DB_RESTORE_MAX_BYTES`, default 512 MiB; `streamFileToDisk` — chunked `pipeline`, hard cap re-enforced по мере чтения, cleanup partial-файла); route проверяет `file.size` **до** стриминга, temp cleanup в `finally` на любом выходе, ответ больше не отдаёт `backupPath`. Тесты: `npx tsx scripts/check-db-restore.ts` (21 инвариант, все green).
- **2026-09-23 — D1 (local, not pushed):** OAuth vs read-only impersonation — Discord/Shikimori link через `getActorUser()` + `resolveOAuthFlow`; callback blocked при `impersonating`; Discord login vs `/api/auth/discord/link` split; signed `state` binds actor+session (`lib/auth/oauth-state.ts`). Check: `npx tsx scripts/check-oauth-state.ts` (all green).
- **2026-09-23 — D6 (local, not pushed):** OTP send rate-limit by IP + /24|/64 subnet (`OTP_SEND_*` in `lib/http/rate-limit.ts`); route `/api/auth/otp/send` gates before body; global SMTP-queue guard; identical API response for existing vs missing email (already-registered notice mail, no usable code). Checks: `npx tsx scripts/check-otp-send.ts` + smoke subnet/IP constants.
- **2026-09-23 — D5 (local, not pushed):** Cron job dedupe — `background_jobs.dedupe_key` + partial unique index on active `(type, dedupe_key)`; `enqueueJob` options `dedupeKey`/`dedupeScope` (`active` for 10m ticks, `any` for day-scoped daily jobs); cron `enqueueCronJobs` skips pending/running duplicates. Check: `npm run check:cron-dedupe`.
- **2026-09-23 — D4 (local, not pushed):** Job leases / crash recovery — `background_jobs.lease_until` + `worker_id`; `claimPendingJob` takes a 10m lease; `reclaimExpiredJobs` before each `processJobQueue` tick (`running` expired → `pending`, exhausted attempts → `failed`); `completeJob`/`failJob` conditional on owning worker. Check: `npm run check:jobs` (33 invariants). Reality matrix jobs stuck / D4 → закрыт в коде.
- **2026-09-23 — Phase D Tests (plan only):** Подраздел **Tests** в H — что тестировать по D1–D14 (D15 = lint/frontend); цели покрытия + связка с D8 как реальным CI gate. Код/тесты не писали.
- **2026-09-23 — Phase D P0 DONE + PAUSED:** D1–D6 закрыты в коде + checks; docs/changelog/whats-new обновлены. **Пауза — ждать команды** перед D7–D15. Push to GitHub OK; production deploy / Discord — только по отдельной команде.
- **2026-09-24 — D11 (local, not pushed):** Fan API key header-only — `lib/api/fan-key.ts` (`fanApiKeyFromRequest` / `isFanApiKeyShape`); `GET /api/public?resource=fan` больше не читает `?key=`. Check: `npm run check:fan-api-key` (в `npm run smoke`). **Пауза остаётся** для D9–D10 / D12–D15.
- **2026-09-24 — D7 DONE:** удаление аккаунта теперь удаляет avatar/banner до удаления пользователя; thread uploads проходят безопасный orphan sweep по DB-ссылкам. Sweep также запускается в `cleanup_expired`. Check: `npm run check:account-delete-media` (в `npm run smoke`).
- **2026-09-27 — D7 verify (local, not pushed):** strengthened `check-account-delete-media` — referenced thread kept, orphan sweep idempotent, cascade-delete frees thread image; Devblog + what’s-new. Пауза остаётся для D9–D10 / D12–D14.
- **2026-09-27 — D14 (local, not pushed):** Versioned SQLite migrations — `schema_migrations` + `lib/db/migrations/001_baseline` + `npm run db:migrate` (up); `getDb()` still auto-applies pending by default; `CHETMEDIA_AUTO_MIGRATE=0` refuses surprise DDL; `build-web.sh` pre-migrate backup + migrate; CI `check:migrations` / `check:schema`. Residual: no down migrations (restore from `.bak.pre-migrate.*`); full Drizzle Kit rewrite deferred.
- **2026-09-27 — D14 ops (`CHETMEDIA_AUTO_MIGRATE=0`):** Prod `.env.local` set to `0`; `chetmedia-web` restarted; local + https://chetmedia.com healthy. Schema ships must run `db:migrate` before restart.
- **2026-09-24 — D8 + D15 DONE (commit `7bcdf1c`):** Blocking CI gate + 0 lint errors; e2e **6/6 green** (29.4s).
  - D8: `ci.yml` seed-шаг + обязательный Playwright; `playwright.config.ts` — `reuseExistingServer=false`, `SITE_URL`/`REDIS_URL` в env; `session.ts` — Secure cookie только при `SITE_URL` начинается с `https://`; `seed-local-qa.ts` — сброс 2FA-полей на upsert.
  - D15: `eslint.config.mjs` — React Compiler diagnostics → `warn`; 0 blocking errors в UI/API files (`comments`, `drops/lobby`, `rooms/social`, `settings/privacy`, `watch-player`, `room-player`, `drop-lobby-panel`, `anime-social`, `header-search`, `clubs/page`, `wrapped/[year]/page`).
  - e2e matrix: public routes ok; catalog ok (redirect→no_watch_episodes handled); search ok; login+export 14 PASS 2 SKIP; admin ok; mutable APIs 3/3 → 401.
- **2026-09-27 — D12 (local, not pushed):** Redis **required** in production for rate limits (`lib/http/rate-limit.ts`); memory fallback only non-prod; prod missing/down Redis → fail-closed deny; health `probeRateLimitBackend` → admin `rateLimitBackend` / `rateLimitBackendOk`; XFF/X-Real-IP only with `RATE_LIMIT_TRUST_FORWARDED=1` (CF-Connecting-IP always). Smoke: `scripts/smoke-rate-limit.ts`. Env: `.env.example` + TECHNICAL §22.
- **2026-09-27 — D10 (local, not pushed):** HLS full playlist URI rewriter — `lib/proxy/hls-playlist-rewrite.ts` rewrites all `URI=` tags (`EXT-X-KEY`/`MAP`/`MEDIA`/`I-FRAME-STREAM-INF`/`SESSION-KEY`/`PART`/`PRELOAD-HINT`/…) + media lines through proxy policy; disallowed/ad URIs dropped (no upstream leak). Route keeps D9 `fetchHlsUpstream` (DNS/fetch owned by D9). Check: `npm run check:hls-playlist` (в `npm run smoke`).
- **2026-09-27 — D9 (local, not pushed):** HLS DNS TOCTOU — `resolveHlsHost` once + undici `fetchPinnedOnce` (custom lookup → verified IP, `Host`/`SNI` = logical CDN host); `fetchHlsUpstream` manual one-hop redirect re-check (no auto-follow). Route uses `fetchHlsUpstream` (no bare `fetch`). Check: `npm run check:hls-dns` (в `npm run smoke`).
- **2026-09-27 — D8 residual + D13 (local `5639b87`, not pushed):** CI `npm run check:invariants` wires remaining `check-*` as hard-fail; Playwright optional (`continue-on-error`) but `e2e-smoke.mjs` exits **2** on missing browsers (no silent green); lint hard on errors, ~90 React Compiler warnings = documented debt. D13: Discord `GET /users/@me` + Telegram `getMe` (4s timeout, 60s cache) -> admin `discordLive`/`telegramLive` (configured != live); public `/status` unchanged. Check: `npm run check:health-probes`.

**Порядок работ (предпочтение):** сначала **каркас / leverage** — то, что разблокирует или упрощает серию фиксов по одному паттерну; затем **лёгкие точечные фиксы** без зависимости от каркаса; остальное — по волнам после фундаментов; **Phase D** — после ship A–C. **Сейчас: agent-doable audit work FORMALLY COMPLETE (local); user-only residuals in §B SKIP.**

### Progress (local commits; push OK; deploy only on explicit ask)

| Id | Item | Status |
| --- | --- | --- |
| B1 | Discord OAuth CSRF `state` | **DONE** + verified (2026-09-22, local; shared helper) |
| B2 | Telegram webhook fail-closed (prod) | **DONE** (2026-09-22, local) |
| B3 | `destroyAllSessions` on password change/reset | **DONE** (2026-09-22, local) |
| B4 | OTP preview no `failAttempt` | **DONE** (2026-09-22, local) |
| B5 | `lastSeenAt` throttle (10 min) | **DONE** (2026-09-22, local) |
| B6 | Audit gaps (ban/role/password/restore) | **DONE** (2026-09-22, local) |
| B7 | Progress/comments bounds | **DONE** (2026-09-22, local) |
| B8 | nginx security headers | **DONE** (2026-09-22, local) |
| B9 | Health extensions (SQLite + Discord/TG configured) | **DONE** (2026-09-22, local) |
| C1 | DB restore harden | **DONE** (2026-09-22, local) |
| C2 | SEO `robots.ts` + `sitemap.ts` | **DONE** (2026-09-22, local) |
| C3 | SEO `metadataBase` / canonical / Twitter / JSON-LD | **DONE** (2026-09-22, local) |
| A7 | Atomic job claim (`lib/jobs/queue.ts`) | **DONE** (2026-09-22) |
| A3 | Login/TOTP challenge + rate limits | **DONE** (2026-09-22, local) |
| A5 | Upload magic-bytes sniff (`lib/uploads/sniff.ts`) | **DONE** (2026-09-22, local) |
| A5b | Upload sanitize/re-encode (`sanitize.ts` + sharp) | **DONE** (2026-09-22, local) |
| A2 | Zod `lib/validation/*` (progress/comments/lists/ratings) | **DONE** (2026-09-22, local) |
| EP-NOTIFY | New-episode detect (listed eps, not season plan) | **DONE** (2026-09-22, local) |
| C4 | Minimal CI (lint / tsc / build / smoke) | **DONE** (2026-09-22, superseded by D8 blocking gate) |
| C5 | Cleanup cron (expired auth rows + cache docs) | **DONE** (2026-09-22, local) |
| C6 | Catalog / because shelf polish | **DONE** (2026-09-22, local; voice filter deferred) |
| C7 | Per-title notify bulk deepen | **DONE** (2026-09-22, local) |
| C8 | Mass list edit | **DONE** (2026-09-22, local) |
| C9 | Social / differentiators | **DONE** (2026-09-22, local: Passkeys + quotes + SxS/trust; today accepted partial) |
| RL | Rate-limit headers/keys + optional Redis (`REDIS_URL`) | **DONE** (2026-09-22, local; memory default) |
| E2E | Playwright smoke scaffold (home + public status) | **DONE** (2026-09-22; CI execution made blocking by D8) |
| D1–D6 | Phase D **P0** (`backend`/`mixed`) | **DONE** (2026-09-23) |
| D11 | Phase D medium (`backend` P1) — API key header-only | **DONE** (2026-09-24, local) |
| D12 | Phase D medium (`backend` P1) — Redis-required RL (prod) | **DONE** (2026-09-27, local) |
| D7 | Phase D high residual (`backend` P1) | **DONE** (2026-09-24; verified 2026-09-27) |
| D8 | Phase D high residual (`infra/CI` P2) | **DONE** (2026-09-24; residual 2026-09-27 — all check-* + optional e2e) |
| D10 | Phase D medium (`backend` P1) — HLS playlist URI rewriter | **DONE** (2026-09-27, local) |
| D9 | Phase D medium (`backend` P1) — HLS DNS TOCTOU | **DONE** (2026-09-27, local) |
| D14 | Phase D medium (`backend` P1) — versioned migrations | **DONE** (2026-09-27) — residual: no down SQL; **prod** `CHETMEDIA_AUTO_MIGRATE=0` set |
| D13 | Phase D medium (`backend` P2) — Discord/TG live probes | **DONE** (2026-09-27, local) |
| D15 | Phase D medium residual (`frontend`) | **DONE** (2026-09-24) — 0 blocking lint errors |
| D-Tests | Phase D test coverage goals (D1–D14 unit/API; D8 gate; D15 lint) | **DONE** + catalog/title + `/tv` + HLS play soft e2e + passkey options; ceremony still manual |

---



## Оглавление структуры


| Раздел                                 | Содержание                                                     |
| -------------------------------------- | -------------------------------------------------------------- |
| **A)** Reality matrix                  | Статус всех пунктов аудита (дыры / частично / уже есть / SKIP) |
| **B)** Explicit SKIP / defer           | Что сознательно не трогаем сейчас                              |
| **C)** Phase A — Каркас / leverage     | Фундаменты с явным «разблокирует: …» и зависимостями X → A/C   |
| **D)** Phase B — Лёгкие точечные фиксы | Быстрые независимые hotfix’ы (effort S после или без каркаса)  |
| **E)** Phase C — Остальные волны       | SEO, ops, product, social / differentiators                    |
| **F)** Граф зависимостей + календарь   | X → A/C, рекомендуемый порядок 2–4 недели                      |
| **G)** Summary verdict                 | Краткий итог                                                   |
| **H)** Phase D — Post-ship hardening   | Security/ops backlog после A–C; layer + P0/P1/P2; Tests (D1–D14); «Уже хорошо» |


---



## A) Reality matrix

Status legend:


| Label                  | Meaning                           |
| ---------------------- | --------------------------------- |
| **Верно / дыра**       | Still a real hole                 |
| **Частично**           | Mitigated or half-done            |
| **Уже есть**           | Shipped / good enough             |
| **Ок / single-node**   | Acceptable for current hosting    |
| **Идея / бэклог**      | Future, not a live hole           |
| **SKIP / неактуально** | False, Windows-only, or premature |




### Bugs / problems 1–19 (+ search)


| #   | Item                                             | Status                       | Notes / files                                                                                                                                             |
| --- | ------------------------------------------------ | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| —   | Search: е/ё + digits↔words                       | **Уже есть**                 | **A4 verified (local):** `normalizeTitleKey` ё→е + RU 0–99; soft declension rank; query clamp 120 + reject history over-length. Check: `apps/web/scripts/check-search-normalize.ts`. |
| 1   | Discord OAuth without CSRF `state`               | **Уже есть**                 | **B1 done + verify:** Discord + Shikimori mint/verify via `lib/auth/oauth-state.ts`; cookie on redirect; timing-safe compare. Check: `scripts/check-oauth-state.ts`. |
| 2   | Impersonation can mutate as victim               | **Уже есть** (local sweep)   | A1 + full user-mutate sweep: settings/profile/imports/reactions/bookmarks/categories/skip-marks/reports/mega/vibe/guest-merge/… → `requireMutableUser` / `getMutableUserOrGuest`. Exceptions: admin/mod actor paths, anon DMCA/drop-join, OTP/cron/webhook. |
| 3   | HLS proxy weak allowlist / relay                 | **Уже есть**                 | A6: exact suffixes in `lib/proxy/hls-policy.ts`; DNS private-IP reject; rate limit; max body; segment Content-Type; one-hop allowlisted redirect.         |
| 4   | Login / TOTP brute-force                         | **Уже есть**                 | **A3 done:** IP + account fail rate limits; server `login_totp_challenges` (no client `pendingUserId`). |
| 5   | OTP preview burns attempts                       | **Уже есть**                 | **B4 done:** `checkRegistrationOtp` does not call `failAttempt`; consume only on register. |
| 6   | Telegram webhook fail-open                       | **Уже есть**                 | **B2 done:** empty `TELEGRAM_WEBHOOK_SECRET` in prod → 503. |
| 7   | Sessions survive password change/reset           | **Уже есть**                 | **B3 done:** `destroyAllSessions` on password change/reset (+ admin patch). |
| 8   | Upload trusts MIME                               | **Уже есть**                 | A5 + **A5b**: magic bytes + `sanitize.ts` sharp re-encode (strip EXIF), edge resize, pixel-bomb reject; spoofed MIME → `type_mismatch`. |
| 9   | Jobs claim race                                  | **Уже есть**                 | A7: atomic `UPDATE … WHERE id=? AND status='pending'`; skip if `changes=0`.                                                                              |
| 10  | No Zod runtime validation                        | **Уже есть** (admin + high-traffic) | **A2 + residuals:** progress/comments/lists/ratings + rooms + imports + **admin mega** + admin mutating (impersonate/users/flags/jobs/cache/disk/challenge/dmca/drops/matching/rooms/reports/tickets/templates). Optional non-admin leftovers only. |
| 11  | Rate limiter in-memory                           | **Уже есть** (D12)           | Redis **required** in production; memory only non-prod; prod missing/down Redis → fail-closed. |
| 12  | DB restore over HTTP                             | **Уже есть**                 | **C1 done (local):** maintenance required; `PRAGMA integrity_check`; required-table schema probe; staging `.incoming` → rename + bak rollback; HTTP admin path kept; audit after swap. |
| 13  | Migrations without versions                      | **Уже есть** (D14)           | `schema_migrations` + `001_baseline`; `npm run db:migrate`; residual: optional down SQL / Drizzle Kit rewrite. |
| 14  | `lastSeenAt` every request                       | **Уже есть**                 | **B5 done (local):** `getActorUser` writes `lastSeenAt` at most every 10 min per session.                                                                  |
| 15  | Unbounded `.all()`                               | **Частично**                 | Many limits exist; admin/users/rooms/jobs still wide in places. Risk grows with DB size.                                                                  |
| 16  | Progress/comments bounds                         | **Уже есть**                 | **B7 done (local):** `lib/validation/bounds.ts` — trunc + `episode∈[1,10000]`, `seconds∈[0,12h]`; bad → 400. Comments GET episode query same.              |
| 17  | Production lint ~93 errors                       | **Уже есть**                 | D15: 0 blocking ESLint errors; React Compiler compatibility diagnostics remain warnings by policy.                                                          |
| 18  | Build fails on `/clubs` (Windows better-sqlite3) | **SKIP / неактуально**       | Local Windows ABI/antivirus. Prod Ubuntu builds fine.                                                                                                     |
| 19  | Deprecated middleware → proxy                    | **Идея / бэклог**            | `middleware.ts` is sticky A/B cookie only. Not security-urgent.                                                                                           |




### SEO & infrastructure


| Item                                         | Status                                                                                                           |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| No `robots.ts` / `sitemap.ts`                | **Уже есть** — C2: `app/robots.ts` + chunked `app/sitemap.ts` from catalog snapshot (disallow admin/api/settings) |
| OG / Twitter / JSON-LD                       | **Уже есть** — C3: root `metadataBase` + OG/Twitter; anime/watch canonical + Twitter; JSON-LD TVSeries / VideoObject |
| Canonical / slug duplicates                  | **Уже есть** — alias/recover redirects + `alternates.canonical` on anime/watch (C3)                                  |
| nginx CSP / HSTS / XFO / …                   | **Частично** — B8 headers + **CSP Report-Only** (players allowlist); HSTS via CF; enforcing CSP deferred         |
| Quotas / monitoring `/api/proxy/*`           | **Уже есть** — byte budget + concurrent + `[proxy]` traffic logs (`lib/proxy/quota.ts`); nginx timeouts remain |
| `client_max_body_size 200m`                  | **Уже есть** — server default **10m**; **200m** only on `/api/admin/db/restore` (template + build-web SSL patch) |
| Health SQLite / SMTP / AniCLI / Discord / TG | **Уже есть** — **B9:** SQLite open+size; Discord/TG `*Configured` booleans (no API spam); SMTP/AniCLI already in admin health + `/status` |
| Error tracking / request IDs / alerts        | **Уже есть (MVP local)** — `x-request-id` + structured logs + optional reporter hook; full Sentry/alerts later |
| Automated perf budget                        | **Идея / бэклог**                                                                                                |
| Regular backup restore drill                 | **Идея / бэклог** (UI exists)                                                                                    |
| Cleanup sessions / OTP / cache               | **Уже есть** — C5: daily `cleanup_expired` + on-read OTP; `.next/cache` in build-web.sh                     |
| Tests SSE / HLS / PWA                        | **Частично** — CI + unit smoke + Playwright catalog/title + `/tv` + HLS play soft path; passkey options API e2e; ceremony still manual |
| Bridge `allow_origins=["*"]`                 | **Частично** — risky only if `:5055` exposed; nginx does not proxy bridge                                        |
| Redis / Postgres for scale                   | **Уже есть** (D12 Redis required in prod) / Postgres still SKIP until needed                                      |




### Architecture


| Item                                 | Status                                                                                                   |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| Auth policy layer                    | **Done (local)** — A1 + impersonation mute sweep on user mutations; admin/mod still prefer `requireActorAdmin`/`requireActorModerator` where not yet migrated |
| Impersonation mute mutations         | **Done (local)** — see #2 / TECHNICAL §13 exceptions                                                                             |
| Zod in `lib/validation`              | **Done (local)** — A2 high-traffic + rooms/imports + admin mega / admin mutating APIs (`check:admin-zod`) |
| Unified error handler + request ID   | **Done (local MVP)** — `lib/observability` + `apiErrorResponse`; gradual route adoption |
| Jobs atomic claim / DLQ              | **Уже есть** — claim/leases + **DLQ** on `failed` (list/retry/prune + admin UI) |
| Admin audit log                      | **Уже есть** — **B6 done (local):** + ban/unban, role, admin password reset, DB restore; also impersonate/mega/tickets/… |
| Split user vs ops admin API          | **Идея / бэклог**                                                                                        |
| Restore → CLI / systemd              | **Идея / бэклог** (keep HTTP admin-only + harden first)                                                  |
| Unit / integration / Playwright + CI | **Частично** — C4 CI + rate-limit unit smoke + Playwright smoke scaffold (CI optional/skip if no browsers) |
| Media proxy → CDN / separate service | **Идея / бэклог** — after allowlist harden                                                               |
| Pagination / indexes                 | **Частично**                                                                                             |
| Debounce progress writes             | **Идея / бэклог**                                                                                        |




### Product (worth adding vs already there)


| Item                                           | Status                                                                              |
| ---------------------------------------------- | ----------------------------------------------------------------------------------- |
| Extended catalog filters (genre/year/studio/…) | **Уже есть**                                                                        |
| Availability by provider/quality matrix        | **Частично / идея**                                                                 |
| Personal recommendations                       | **Уже есть** — C6: home «Потому что…» + shared-genre reasons; voice filter deferred |
| Release calendar                               | **Уже есть** — `/schedule` (AniLibria); multi-source = idea                         |
| Watch history / resume position                | **Уже есть** — progress + Continue Watching                                         |
| Mass list edit                                 | **Уже есть** — C8: `/api/lists/bulk-edit` + multi-select move/delete on `/list` |
| Import/export AniList/MAL/Shiki/Anixart        | **Частично / Уже есть** — XML Shiki/MAL, Anixart, CSV; full AniList OAuth sync — no |
| Per-title notifications                        | **Уже есть** — C7: per-title + bulk notify per list tab                            |
| Extended stats                                 | **Частично** — monthly recap, streaks, season pass                                  |
| Full-text search (characters/authors)          | **Идея / бэклог**                                                                   |
| Public collections                             | **Частично** — collections + clubs                                                  |
| Offline / PWA                                  | **Частично** — manifest/SW best-effort                                              |




### Social


| Item                            | Status                                               |
| ------------------------------- | ---------------------------------------------------- |
| Co-watch + sync                 | **Уже есть** — rooms + SSE                           |
| Episode discussions + timeline  | **Частично** — comments per episode + timestamp      |
| Friends feed                    | **Уже есть**                                         |
| Follows                         | **Уже есть**                                         |
| Spoiler zones                   | **Уже есть**                                         |
| Reactions / quotes / mentions   | **Есть** — reactions API; quotes (`quote_of_id`) + @mentions + in-app notify |
| Public profiles                 | **Уже есть**                                         |
| Groups / clubs                  | **Частично**                                         |
| Reputation / moderation reasons | **Частично** — reports, shadow ban, tickets          |
| Challenges                      | **Уже есть**                                         |




### Differentiators

Most items are **идеи / усиление уже существующего** (side-by-side voice/quality compare, source trust/uptime, full Passkeys/WebAuthn — now real `@simplewebauthn/*` paths, “what to watch today” dashboard — partially via CW/schedule).

---



## B) Explicit SKIP / defer

Do **not** prioritize these now (agent-doable plan closed; leftovers are **user / later**):


| Item                                            | Why                                                             |
| ----------------------------------------------- | --------------------------------------------------------------- |
| #18 Windows `better-sqlite3` / `/clubs` build   | Local Windows only; Linux prod OK                               |
| Redis-backed rate limiter                       | **DONE** — Redis **required** in prod (D12); memory only non-prod |
| Postgres migration                              | **SKIP / user** — premature; SQLite fits current scale          |
| Enforcing CSP (after Report-Only reports)       | **SKIP / user** — need report data; Report-Only already live in code |
| Passkey WebAuthn **ceremony** e2e               | **SKIP / user** — options API covered; full ceremony needs browser/device |
| Full Sentry / vendor alerts                     | **SKIP / user** — MVP hook via `ERROR_TRACKING_DSN` ready; vendor SDK optional later |
| Full middleware → Next `proxy` migration        | Not a security hole (proxy.ts already in use)                   |
| Full media CDN / separate proxy service         | After HLS allowlist harden                                      |
| Automated perf budget                           | Nice-to-have                                                    |
| AniList OAuth sync                              | Product backlog, not a hole                                     |
| Full Drizzle Kit rewrite of schema              | Optional later; `schema_migrations` + migrate CLI already exist |
| Full Playwright suite in v1 CI                  | Soft catalog/HLS/passkey options landed; full suite optional    |
| Reputation gamification / aggressive challenges | Defer after stability                                           |
| Invented legal entity / ИНН                     | Out of scope                                                    |


---



## C) Phase A — Каркас / leverage (сначала)

Работа «сделай X один раз → потом A/B/C по одному паттерну дёшево». У каждой задачи явно: **разблокирует**, **зависимости**, старый id волны для трассировки.

### A1. Auth policy: `requireMutableUser` *(бывш. W1.1)* — **DONE 2026-09-22**

- **Goal:** Shared `requireUser` / `requireMutableUser` / actor-admin helpers.
- **Why:** Close impersonation gaps without copy-paste.
- **Current:** Helpers in `lib/auth/session.ts`; high-traffic + residual user-mutate sweep (settings, profile/avatar/banner, imports, reactions, bookmarks, categories, skip-marks, notifications, search history, reports, account delete, guest merge, support tickets, mega, vibe, challenge, drop lobby).
- **Files:** `lib/auth/session.ts`; mutating user-facing routes above; admin via `getActorUser` / `requireActorAdmin`.
- **Steps:** ~~Add helpers → sweep POST/PATCH/PUT/DELETE → smoke progress/comments/lists/rooms/friends/ratings.~~ ~~Residual user-mutate mute sweep.~~
- **Acceptance:** Impersonation: GET OK, mutate → 403 on guarded routes. Intentional exceptions documented in TECHNICAL §13 (admin/mod, anon public forms, system webhooks).
- **Effort:** M  
- **Deps:** none (фундамент).  
- **Разблокирует:** полный mute impersonation (#2) на progress / comments / lists / rooms / friends / ratings; единообразный guard для всех новых mutating routes; безопасный sweep вместе с Zod (A2) и bounds (B7); Passkeys/WebAuthn в Phase C (после auth policy).  
- **X →:** A1 → #2 full close; A1 → sweep + Zod на тех же routes; A1 → C5 WebAuthn.



### A2. Zod layer: `lib/validation/*` *(бывш. W2.1)* — **DONE (local, high-traffic first)**

- **Goal:** Runtime schemas for progress, comments, lists, ratings, rooms PATCH (и дальше по трафику).
- **Why:** Один слой вместо `as {…}` и разрозненных manual checks (#10).
- **Files:** новый `lib/validation/`*; критические API routes.
- **Acceptance:** Invalid body → 400 с предсказуемой формой; happy path без регрессий.
- **Shipped:** `parseJsonBody` / `parseSearchParams` → `{ error: "bad_request", issues? }`; schemas for progress / comments / lists / ratings. Rooms PATCH and remaining routes = iterate. Soft bounds in schemas (positive episode, nonnegative seconds); hard B7 clamps still separate.
- **Effort:** M–L (iterate: high-traffic first).  
- **Deps:** Легче и безопаснее **после A1** (один sweep: auth + schema). Можно начать schemas параллельно, подключать к routes после A1.  
- **Разблокирует:** валидацию многих routes одним паттерном; жёсткие bounds progress/comments (B7) как часть schema; меньше lint/`as` шума на этих путях.  
- **X →:** A2 → validate progress/comments/lists/ratings/rooms; A2 → B7 bounds.



### A3. Auth challenge pattern (login / TOTP) *(бывш. W1.2)*

- **Goal:** IP + account rate limits; TOTP challenge id с TTL (SQLite/memory) вместо голого `pendingUserId`.
- **Why:** Telegram 2FA challenge уже сильнее; вынести общий паттерн challenge + rate-limit.
- **Files:** `auth/actions.ts`, `auth-form.tsx`, optional challenges table; `rate-limit.ts`.
- **Acceptance:** >N fails → 429; foreign `pendingUserId` without challenge cannot log in.
- **Effort:** M  
- **Deps:** Пара с B4 (OTP preview) — challenge/rate-limit не должен ломать preview-path; логично после или рядом с B4.  
- **Разблокирует:** закрытие #4; переиспользование challenge+TTL для будущих 2FA/step-up; согласованность с Telegram challenge.  
- **X →:** A3 → #4 closed; A3 → future step-up auth.



### A4. Shared search normalize (`normalizeTitleKey`) *(бывш. W4.1 — каркас поиска)* — **DONE (local, verified 2026-09-22)**

- **Goal:** В `normalizeTitleKey` (query + titles): `ё→е`; expand «10»↔«десять» (RU 0–99 или частый словарь).
- **Why:** Один нормализатор → все search surfaces (API/UI/rank/fuzzy) выигрывают сразу.
- **Files:** `lib/search/rank.ts`, `fuzzy.ts`, search API/UI, `scripts/check-search-normalize.ts`.
- **Acceptance:** «тетради смерти» / «Тетрадь смерти» / «10» vs «десять» находят одно и то же где релевантно.
- **Shipped:** `normalizeTitleKey` folds `ё→е` and canonicalizes RU cardinals 0–99 to digits (compounds like «двадцать пять»→`25`). Soft word match (rank 50) for light declensions (тетрадь/тетради) without full stemming. `clampSearchQuery` / `MAX_SEARCH_QUERY_LENGTH=120` on API/catalog/history; pathological normalize input capped at 512. Invariants: `npx tsx scripts/check-search-normalize.ts`.
- **Effort:** M  
- **Deps:** none (не блокирует security; можно // с A1–A3 после Phase B hotfix’ов или параллельно).  
- **Разблокирует:** е/ё и digits↔words на всём поиске; дальнейшие alias/FTS без дублирования нормализации.  
- **X →:** A4 → search UX hole closed; A4 → future FTS/aliases cheaper.



### A5. Upload sniff helper *(бывш. W1.4 — каркас uploads)* — **DONE (local, 2026-09-22)**

- **Goal:** `lib/uploads/sniff.ts` — magic bytes JPEG/PNG/WebP/GIF; reject mismatch; optional re-encode (sharp) if already in deps.
- **Why:** Один helper → avatar / banner / threads upload без копипаста MIME-trust.
- **Files:** `avatar/upload`, `profile/banner`, `threads/upload`, new `lib/uploads/sniff.ts`.
- **Acceptance:** Spoofed `file.type` + wrong bytes → reject; real images OK.
- **Done:** `validateImageUpload` / `sniffImageMime` wired on all three routes; extension from sniffed type; **A5b** added sharp re-encode.
- **Effort:** M
- **Deps:** none.
- **Разблокирует:** закрытие #8 на всех upload endpoints одним вызовом; будущие media uploads.
- **X →:** A5 → avatar/banner/threads; A5 → любой новый upload.

### A5b. Upload sanitize / re-encode — **DONE (local, 2026-09-22)**

- **Goal:** Beyond magic bytes: decode + re-encode with `sharp`, strip metadata, enforce edge/pixel limits; fail-closed.
- **Why:** Polyglots / embedded payloads / EXIF leaks / decompression bombs survive sniff-only.
- **Files:** `lib/uploads/sanitize.ts`; wire avatar / banner / threads; `sharp` direct dep; `serverExternalPackages`.
- **Acceptance:** Bad bytes / spoof MIME / pixel bomb → 400; normal JPEG/PNG/WebP/GIF OK (oversized edges resized).
- **Done:** `sanitizeImageUpload` + presets (`avatar` 1024 / `banner` 2560 / `thread` 4096 edge; pixel ceilings); GIF keeps animation via `animated: true`.
- **Effort:** M
- **Deps:** A5 sniff.
- **Residual:** SVG not allowed (good); animated GIF re-encode is best-effort (libvips); no AVIF yet; serving path still trusts stored files.



### A6. HLS allowlist / proxy policy *(бывш. W1.3)* — **DONE (local, 2026-09-22)**

- **Goal:** Exact hostname allowlist; block private IP after resolve; rate limit; max body; Content-Type allowlist for segments.
- **Why:** Одна точка политики для `/api/proxy/hls` (и позже других proxy).
- **Files:** `lib/proxy/hls-policy.ts`, `api/proxy/hls/route.ts`; **quotas/logs:** `lib/proxy/quota.ts` (byte + concurrent + `[proxy]` logs) — DONE 2026-09-27.
- **Acceptance:** `http://127.0.0.1/...` and non-CDN hosts → 400; normal AniLibria/Kodik play works.
- **Risk:** Rare CDN breakage — keep allowlist in one place.
- **Effort:** M  
- **Deps:** none.  
- **Shipped:** exact suffix match (`host === base || endsWith('.'+base)`); DNS lookup rejects private/loopback/link-local/CGNAT; 240 req/min/IP; playlist ≤2MiB / segment ≤48MiB; segment Content-Type allowlist; manual one-hop redirect re-checked.
- **Разблокирует:** закрытие #3; квоты/мониторинг proxy (**DONE**); позже CDN/separate service (SKIP сейчас) строится на жёстком allowlist.
- **X →:** A6 → #3; A6 → proxy quotas (**closed**); A6 → future CDN (после harden).



### A7. Atomic job claim pattern *(бывш. W1.5)* — **DONE**

- **Goal:** `UPDATE … WHERE id=? AND status='pending'` / transaction; skip if 0 rows.
- **Why:** Один атомарный claim → нет гонки на любом job type.
- **Files:** `lib/jobs/queue.ts`.
- **Acceptance:** Concurrent workers не берут один job дважды.
- **Effort:** S–M  
- **Deps:** none.  
- **Разблокирует:** #9; безопасный фон для будущих job types / DLQ.  
- **X →:** A7 → #9; A7 → future DLQ/job types.
- **Done:** `claimPendingJob` — atomic UPDATE + skip on `changes=0`; attempts via `sql` increment.

---

**Итог Phase A:** после A1–A7 дешёвеет весь sweep impersonation, Zod на routes, auth challenges, search, uploads, HLS, jobs. Точечные фиксы ниже либо независимы, либо становятся S после каркаса.

---



## D) Phase B — Лёгкие точечные фиксы

Быстрые независимые hotfix’ы: **не зависят** от каркаса (или effort S после него). Можно делать сразу / параллельно с началом Phase A, особенно B1–B4 (бывш. Wave 0).

### B1. Discord OAuth `state` (CSRF) *(бывш. W0.1)* — #1 — **DONE** (verify 2026-09-22)

- **Goal:** One-time `state` in HttpOnly cookie; verify in callback.
- **Why:** Login/link hijack.
- **Done:** Shared `lib/auth/oauth-state.ts` used by Discord + Shikimori start/callback; state cookie set on authorize redirect; timing-safe verify; cookie cleared on every callback exit. Telegram `/api/auth/telegram*` retired (no OAuth).
- **Coverage checklist:**
  - [x] Discord start mints `state` + HttpOnly cookie
  - [x] Discord callback rejects missing/mismatch (`/login?error=discord_state`)
  - [x] Shikimori start mints `state` + HttpOnly cookie
  - [x] Shikimori callback rejects missing/mismatch (`/settings?error=shiki_state`)
  - [x] No other live browser OAuth providers
- **Check:** `cd apps/web && npx tsx scripts/check-oauth-state.ts`
- **Risk / rollback:** Low; revert oauth-state + auth routes.
- **Effort:** S  
- **Deps:** none



### B2. Telegram webhook fail-closed in production *(бывш. W0.2)* — #6

- **Goal:** Empty `TELEGRAM_WEBHOOK_SECRET` in prod → 503/401 on all POST.
- **Files:** `api/telegram/webhook/route.ts`; confirm secret in prod `.env.local` (never commit).
- **Acceptance:** Empty secret + `NODE_ENV=production` → reject; with secret → OK.
- **Effort:** S  
- **Deps:** none  
- **Ops:** Ensure secret already set on Telegram `setWebhook`.



### B3. `destroyAllSessions` after password change/reset *(бывш. W0.3)* — #7

- **Goal:** Password change/reset invalidates other sessions (keep current on change).
- **Files:** `settings-actions.ts` (`changePasswordAction`), `auth/actions.ts` (`resetPasswordAction`); admin password patch if applicable.
- **Acceptance:** Old session cookies → 401; current session remains after change.
- **Effort:** S  
- **Deps:** none (helper `destroyAllSessions` already exists).



### B4. OTP preview must not burn attempts *(бывш. W0.4)* — #5

- **Goal:** `checkRegistrationOtp` does not call `failAttempt`; consume only on register.
- **Files:** `email-otp.ts`, `api/auth/otp/verify/route.ts`, register path.
- **Acceptance:** N wrong previews do not lock; consume path still rate-limits.
- **Effort:** S  
- **Deps:** none; **парить с A3** (login/TOTP) чтобы preview и challenge не конфликтовали.



### B5. `lastSeenAt` throttle (5–15 min) *(бывш. W2.3)* — #14

- **Files:** `session.ts` (`getActorUser`).
- **Acceptance:** Write at most every N minutes per session/user.
- **Effort:** S  
- **Deps:** none (можно сразу; рядом с A1 в том же файле — удобно, но не обязательно).



### B6. Audit coverage gaps *(бывш. W2.5)*

- **Goal:** Audit restore, ban/unban, role change, admin password reset.
- **Files:** `admin/users`, restore, `writeAdminAudit`.
- **Effort:** S  
- **Deps:** none (`writeAdminAudit` уже есть — точечные вызовы).



### B7. Progress/comments bounds *(бывш. W2.2)* — #16 — **DONE (local)**

- **Acceptance:** `episode>=1`, `seconds>=0`, clamp; bad → 400. Impersonation на comments — через A1 если ещё не закрыто.
- **Shipped:** `lib/validation/bounds.ts` — trunc + hard caps (`episode≤10000`, `seconds≤12h`); wired in progress/comments Zod schemas + comments GET query.
- **Effort:** S  
- **Deps:** **После A1** для impersonation; **после/внутри A2** если bounds живут в Zod schema. Без каркаса — только manual clamps (хуже).  
- **X →:** A1 + A2 → B7 дешёвый.



### B8. nginx security headers (+ Cloudflare) *(бывш. W2.6)* — **DONE (local)**

- **Goal:** `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`/`frame-ancestors`, `Permissions-Policy`; HSTS if not only CF. CSP carefully (players/embeds) — start report-only or without strict CSP.
- **Files:** `deploy/oracle/nginx/chetmedia.conf`.
- **Shipped:** XCTO / Referrer-Policy / XFO SAMEORIGIN / Permissions-Policy; HSTS noted as CF edge; no strict CSP. Repeat headers on `/_next/static/` (nginx `add_header` inheritance). Live SSL site still needs header merge (build-web skips overwrite of certbot config).
- **Effort:** S–M  
- **Deps:** none (ops/config).  
- **Risk:** Strict CSP can break player.



### B9. Health extensions *(бывш. W3.3)* — **DONE (local)**

- **Goal:** SQLite open + size; optional Discord/TG “token configured” checks (no spam APIs).
- **Shipped:** `lib/health/probes.ts` — `probeSqlite` (`SELECT 1` + `.db`/`-wal`/`-shm` size), `discordBotConfigured` / `telegramBotConfigured` (env presence only). Wired into `getAdminHealth` → `/api/admin/health` + admin Health panel; `getPublicStatus` → `/status` + `?resource=status` (sqlite ok/size; Discord/TG stay admin-only).
- **Effort:** S  
- **Deps:** none.

---

**SKIP в Phase B:** Postgres, full versioned Drizzle rewrite (optional minimal `schema_migrations` later). Redis rate-limit is optional via `REDIS_URL` (see TECHNICAL §22).

---



## E) Phase C — Остальные волны (после каркаса и лёгких фиксов)

Крупнее / не leverage-first / product-SEO-ops. Делать когда A+B security-зелёные или параллельно только если не мешают.

### C1. DB restore harden (HTTP admin remains) *(бывш. W2.4)* — #12 — **DONE (local)**

- **Goal:** Require maintenance on; `PRAGMA integrity_check`; probe schema; copy → verify → swap; audit log.
- **Shipped:** `admin/db/restore` — `maintenance_required`; integrity + required-table probe; `.incoming` staging → rename; bak rollback; HTTP path kept; audit after swap.
- **Not** moving to CLI in this wave (optional parallel script OK).
- **Files:** `admin/db/restore`, maintenance toggle docs.
- **Effort:** M  
- **Deps:** B6 (audit) желателен рядом; ops `maintenance-deploy`.  
- **Constraint:** Follow `maintenance-deploy` ops.



### C2. SEO: `robots.ts` + `sitemap.ts` *(бывш. W3.1)* — **DONE (local)**

- **Goal:** Index anime/catalog/schedule; disallow admin/api/settings. Sitemap from catalog snapshot (chunk/limit).
- **Shipped:** `apps/web/src/app/robots.ts`, `sitemap.ts` with `generateSitemaps` (10k/chunk) from `catalog_snapshot.json` + static home/catalog/schedule/….
- **Effort:** M  
- **Deps:** none.



### C3. SEO: `metadataBase`, canonical, Twitter, JSON-LD *(бывш. W3.2)* — **DONE (local)**

- **Goal:** Absolute OG URLs via `metadataBase`; `alternates.canonical` on anime/watch; Twitter cards; JSON-LD TVSeries (title) + VideoObject (episode).
- **Shipped:** `layout.tsx` `metadataBase` + default OG/Twitter; `lib/seo/page-metadata.ts` + `lib/seo/json-ld.tsx`; wired in `anime/[slug]` and `watch/...`.
- **Effort:** M  
- **Deps:** none (логично сразу после/с C2).



### C4. Minimal CI (Linux) *(бывш. W3.4)* — **DONE (local)**

- **Goal:** GitHub Action: soft lint, `tsc`, `next build` on Ubuntu — closes myth #18.
- **Shipped:** `.github/workflows/ci.yml` — Ubuntu blocking ESLint + tsc + unit/schema smoke + next build + installed Chromium Playwright smoke (D8).
- **Effort:** M  
- **Deps:** none.  
- **Residual:** broader catalog/title/auth/HLS Playwright coverage remains outside the minimal blocking smoke (`docs/TEST-PLAN.md`).



### C5. Cleanup cron policy *(бывш. W3.5)* — **DONE (local)**

- **Goal:** Expired sessions/OTP/reset-token job; document `.next/cache` cleanup.
- **Shipped:** `lib/jobs/cleanup-expired.ts` + job `cleanup_expired` at 04:00 MSK; TECHNICAL policy table.
- **Effort:** S–M  
- **Deps:** none.



### C6. Catalog / recommendations polish *(бывш. W4.2)* — **DONE (local)**

- **Shipped:** `lib/catalog/because.ts`; home «Потому что…» shelf; API sharedGenres/reason.
- **Deferred:** voice filter — catalog cards have no voice field.
- **Effort:** M  
- **SKIP:** New filters page from scratch — already exists.



### C7. Per-title notification prefs *(бывш. W4.3)* — **DONE (local)**

- **Shipped:** `/api/lists/notify-bulk` + list UI bulk on/off for current status tab.
- **Effort:** M  
- **Deps:** none.



### C8. Mass list edit *(бывш. W4.4)* — **DONE (local)**

- **Goal:** Multi-select titles on `/list` and bulk move status or delete (beyond C7 notify-bulk).
- **Shipped:** `POST /api/lists/bulk-edit` (`setStatus` | `delete`, by `shikimoriIds` or `fromStatus`); Zod `listBulkEditBodySchema`; list manage mode with checkboxes, move selected/tab, delete selected; Shikimori sync + list activity best-effort.
- **Effort:** L
- **Deps:** A1 + A2 (used).



### C9. Social / differentiators *(бывш. Wave 5)* — **DONE** (today accepted partial)

1. Real Passkeys/WebAuthn — **DONE** (2026-09-22, local): `@simplewebauthn/*`; `POST /api/auth/passkey/register/{options,verify}`, `login/{options,verify}`, `GET|DELETE /api/auth/passkey`; settings link/list/delete; login button; `webauthn_challenges` + credential transports/backed_up. **Residual:** no automated browser ceremony e2e in this slice; discoverable login needs platform resident key; `SITE_URL` origin/rpID must match the browser host.
2. Side-by-side voice/quality — **DONE** (2026-09-22, local): `SourceCompareBar` + dual HLS panes when both non-iframe; A↔B flip keeps timecode via existing seek-resume.
3. Source trust/uptime — **DONE** (2026-09-22, local): resolve metrics feed `provider_sla_samples`; `GET /api/watch/source-trust`; badges in player provider menu + mega-extras «Доверие источников».
4. Quotes/mentions — **DONE** (2026-09-22, local): `comments.quote_of_id`, @username parse/link, notify `comment_quote` / `comment_mention`; UI on `/watch` episode comments + anime page social.
5. Personal “today” dashboard — **accepted partial**: home already has CW + «Сегодня выйдет» (no dedicated dashboard).

**Residual (Passkeys):** no CI browser ceremony; RP must match `SITE_URL`.

**Residual (SxS/trust):** iframe sources skip dual-pane (A|B flip + cards only); «Авто» pick-by-trust not wired into default source selection; trust needs enough SLA samples (≥5) for non-unknown levels.

**Defer:** reputation gamification, aggressive challenges, Redis/horizontal scale.

---



### Справочник: старые Wave 0–5 → новые фазы


| Было                          | Стало           |
| ----------------------------- | --------------- |
| W0.1 Discord state            | **B1**          |
| W0.2 TG webhook               | **B2**          |
| W0.3 destroyAllSessions       | **B3**          |
| W0.4 OTP preview              | **B4**          |
| W1.1 requireMutableUser       | **A1** (каркас) |
| W1.2 Login/TOTP challenge     | **A3** (каркас) |
| W1.3 HLS harden               | **A6** (каркас) |
| W1.4 Upload magic bytes       | **A5** (каркас) |
| W1.5 Atomic job claim         | **A7** (каркас) |
| W2.1 Zod                      | **A2** (каркас) |
| W2.2 Progress/comments bounds | **B7**          |
| W2.3 lastSeenAt throttle      | **B5**          |
| W2.4 DB restore               | **C1**          |
| W2.5 Audit gaps               | **B6**          |
| W2.6 nginx headers            | **B8**          |
| W3.1–W3.2 SEO                 | **C2–C3**       |
| W3.3 Health                   | **B9**          |
| W3.4 CI                       | **C4**          |
| W3.5 Cleanup cron             | **C5**          |
| W4.1 Search normalize         | **A4** (каркас) |
| W4.2–W4.4 Product             | **C6–C8**       |
| W5 Differentiators            | **C9**          |


---



## H) Phase D — Post-ship hardening (после ship A–C)

> **⏸ Пауза — ждать команды.** P0 (D1–D6) + **D7** + **D8** + **D10** + **D11** + **D12** + **D14** + **D15** закрыты. Не начинать D9 / D13 / Android TV без явного go-ahead.

**Дата добавления:** 2026-09-23  
**Статус:** P0 + D11 + D12 в коде; остальной backlog на паузе.  
**Зачем:** после закрытия A–C остались security/ops дыры и техдолг, которые не блокировали первый ship, но должны идти отдельной волной hardening.

**Слой (layer):** `backend` = сервер/API/jobs/DB; `frontend` = UI/React tech debt; `infra/CI` = GitHub Actions / pipeline; `mixed` = и сервер, и клиент (критичное — обычно сервер).  
**Важность для реализации (не путать с High/Medium severity аудита):** `P0 критично` → `P1 важно` → `P2 можно позже`.

### Summary — слой и приоритет реализации

Честно: **D1–D7, D9–D14 — backend/server**; **D8 — infra/CI**; **D15 — frontend + tech debt**. D2 затрагивает client gate, но **must-fix — server-side**.

| Слой | Items |
| --- | --- |
| **Backend-only** | D1, D3, D4, D5, D6, D7, D9, D10, D11, D12, D13, D14 |
| **Mixed** (критичное = backend) | D2 (maintenance: API/middleware must; client UI secondary) |
| **Infra / CI** | D8 |
| **Frontend** | D15 |

| Важность | Items | Зачем сейчас |
| --- | --- | --- |
| **P0 критично** | D1, D2, D3, D4, D5, D6 | Auth/impersonation, maintenance bypass, restore DoS, job stuck/dupe, OTP SMTP burn |
| **P1 важно** | D7, D9, D10, D11, D12, D14 | GDPR media, HLS deepen, API key logs, Redis RL prod, versioned migrations |
| **P2 можно позже** | D8, D13, D15 | CI gate, health probes, lint debt |

**Порядок реализации (подсказка):** P0 backend → P1 backend → P2 infra/frontend.

### Progress (Phase D)

| Id | Audit | Layer | Impl | Item | Status |
| --- | --- | --- | --- | --- | --- |
| D1 | **High** | `backend` | **P0 критично** | OAuth vs read-only impersonation | **DONE** (2026-09-23) |
| D2 | **High** | `mixed` | **P0 критично** | Maintenance server-side gate | **DONE** (2026-09-23) |
| D3 | **High** | `backend` | **P0 критично** | DB restore stream + size limit | **DONE** (2026-09-23) |
| D4 | **High** | `backend` | **P0 критично** | Job lease / crash recovery | **DONE** (2026-09-23) |
| D5 | **High** | `backend` | **P0 критично** | Cron job dedupe | **DONE** (2026-09-23) |
| D6 | **High** | `backend` | **P0 критично** | OTP send IP / subnet limits | **DONE** (2026-09-23) |
| D7 | **High** | `backend` | **P1 важно** | Account delete media cleanup | **DONE** (2026-09-24) |
| D8 | **High** | `infra/CI` | **P2 можно позже** | CI real quality gate | **DONE** — gate + check:invariants (2026-09-27) |
| D9 | Medium | `backend` | **P1 важно** | HLS DNS TOCTOU | **DONE** (2026-09-27, local) |
| D10 | Medium | `backend` | **P1 важно** | HLS full playlist URI rewriter | **DONE** (2026-09-27, local) |
| D11 | Medium | `backend` | **P1 важно** | API key header-only (`X-Api-Key`) | **DONE** (2026-09-24) |
| D12 | Medium | `backend` | **P1 важно** | Redis-required rate limit (prod) | **DONE** (2026-09-27, local) |
| D13 | Medium | `backend` | **P2 можно позже** | Health liveness probes (TG/Discord) | **DONE** (2026-09-27, local) |
| D14 | Medium | `backend` | **P1 важно** | Versioned migrations | **DONE** (2026-09-27, local) |
| D15 | Medium | `frontend` | **P2 можно позже** | Lint debt watch-player / stamp / banner | **DONE** — 0 blocking errors (2026-09-24) |

**Tests plan:** см. **Tests (Phase D)** — покрытие D1–D14 + D8 gate; D15 = lint. Status: ☐ backlog (plan only, 2026-09-23).

**Effort hint:** P0 ≈ 1–2 недели точечно; P1 ≈ ещё 1–2 недели (D10/D14 — L); P2 — параллельно / после.

**Tests:** план покрытия — подраздел **Tests (Phase D)** ниже (после D15). Правило агента: `.cursor/rules/backend-tests-required.mdc`.

---

### High priority (audit severity)

#### D1. OAuth нарушает read-only impersonation — **High** — `backend` — **P0 критично** — **DONE**

- **Слой / важность:** backend · P0 must (impersonation → чужой OAuth link)
- **Проблема:** Discord/Shikimori callbacks берут `getCurrentUser()` и могут привязать OAuth к impersonated target.
- **Файлы:** `apps/web/src/app/api/auth/discord/callback/route.ts` (~68–77); `apps/web/src/app/api/auth/shikimori/callback/route.ts` (~17–42); `lib/auth/oauth-state.ts` (расширить).
- **Fix:**
  - для account-link использовать реального **actor**, не target;
  - **блокировать** callback при `user.impersonating`;
  - разделить **login OAuth** и **account-link OAuth**;
  - `state` связывать с cookie **и** actor/session ID.
- **Effort:** M
- **Shipped (2026-09-23, local):** `resolveOAuthFlow` + signed `mintOAuthState`/`checkOAuthState` (mode `login`|`link`, HMAC over actorId+sessionId). Discord: `/api/auth/discord` = login only; `/api/auth/discord/link` = account-link; callback links via `flow.binding.actorId` from `getActorUser()`, refuses `impersonating`. Shikimori remains link-only with the same gates. Tests: `scripts/check-oauth-state.ts`.

#### D2. Maintenance только на клиенте — **High** — `mixed` — **P0 критично** — **DONE**

- **Слой / важность:** mixed (must = backend API/`proxy.ts`; client gate остаётся UI) · P0 must
- **Проблема:** gate в React; middleware/API не режут mutating вызовы во время техработ.
- **Файлы:** `apps/web/src/lib/maintenance/gate.ts`; `apps/web/src/proxy.ts` (Next 16; replaces `middleware.ts`); `apps/web/src/components/maintenance-gate.tsx` (UI-only).
- **Fix (landed 2026-09-23, local):**
  - `requireMaintenanceAllowed()` для mutating API (POST/PUT/PATCH/DELETE → 503);
  - allowlist: `/status`, `/admin`, `/api/admin`, auth pages + `/api/auth`, `/api/health`;
  - enforced in `proxy.ts` (Node runtime; SQLite-safe); `middleware.ts` deleted (cannot coexist);
  - client gate остаётся только как UI.
- **Tests:** `npx tsx scripts/check-maintenance-gate.ts`
- **Effort:** M

#### D3. DB restore читает весь upload в память — **High** — `backend` — **P0 критично** — **DONE**

- **Слой / важность:** backend · P0 must (admin DoS / OOM)
- **Проблема:** `file.arrayBuffer()` без app-level лимита → memory/disk DoS при direct access / другом proxy.
- **Файлы:** `apps/web/src/app/api/admin/db/restore/route.ts` (~123–126); см. также C1 (часть harden уже есть).
- **Fix:**
  - лимит `file.size` **до** чтения;
  - читать stream чанками;
  - app-level max size;
  - cleanup temps на любом выходе;
  - **не** отдавать наружу `backupPath`.
- **Effort:** M
- **Shipped (2026-09-23, local):** новый `lib/admin/db-restore.ts` — `getMaxRestoreBytes()` (`DB_RESTORE_MAX_BYTES` env, default 512 MiB), `streamFileToDisk()` (chunked `pipeline`, никакого `arrayBuffer()`, hard cap re-enforced по мере прихода байт → `RestoreFileTooLargeError` + удаление partial-файла), тот же `probeSqliteFile`/`copySidecars`/`removeSidecars`/`restoreFromBackup`. Route: `file.size > maxBytes` проверяется **до** `streamFileToDisk`; temp-cleanup в `finally` на любом выходе; ответ больше не содержит `backupPath`. Тесты: `scripts/check-db-restore.ts` (юнит + статические инварианты на route/lib source).

#### D4. Jobs зависают после crash процесса — **High** — `backend` — **P0 критично** — **DONE** (2026-09-23, local)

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
- **Effort:** M (поверх A7 atomic claim)

#### D5. Cron дублирует jobs каждые 10 минут — **High** — `backend` — **P0 критично** — ✅ DONE (2026-09-23, local)

- **Слой / важность:** backend · P0 must (дубли notify / load)
- **Проблема:** каждый tick enqueues `notify_new_episodes` / `sample_room_online` даже если предыдущая ещё pending/running.
- **Файлы:** `apps/web/src/app/api/jobs/cron/route.ts` (~17–33); `lib/jobs/queue.ts`.
- **Fix:**
  - `dedupeKey`;
  - unique index для активных jobs;
  - enqueue только если нет pending/running того же типа;
  - отдельно лимит daily jobs.
- **Effort:** S–M

#### D6. OTP send не ограничен по IP — **High** — `backend` — **P0 критично** — **DONE** (2026-09-23, local)

- **Слой / важность:** backend · P0 must (SMTP burn / abuse)
- **Проблема:** лимит в основном по email → можно размазать по адресам и жечь SMTP.
- **Файлы:** `apps/web/src/app/api/auth/otp/send/route.ts`; `lib/http/rate-limit.ts`; `lib/auth/email-otp.ts`.
- **Fix (landed):**
  - IP (`OTP_SEND_IP_RATE`) + subnet /24|/64 (`OTP_SEND_SUBNET_RATE`, `subnetForIp`) on send route before body;
  - global SMTP-queue guard (`OTP_SEND_SMTP_QUEUE_RATE`);
  - identical JSON for existing vs missing email; existing gets notice mail (no usable OTP code).
- **Tests:** `scripts/check-otp-send.ts` + smoke `subnetForIp` / OTP constants; wired into `npm run smoke`.
- **Effort:** S–M

#### D7. Удаление аккаунта оставляет изображения — **High** — `backend` — **P1 важно** — ✅

- **Слой / важность:** backend · P1 soon (GDPR / персональные данные на диске)
- **Проблема:** удаляются users/sessions, но не avatar/banner/thread files (GDPR/персональные данные).
- **Файлы:** `apps/web/src/app/api/account/delete/route.ts` (~27–35); `data/uploads/avatars|banners|threads`.
- **Fix:**
  - удалять `data/uploads/avatars/{userId}.*`;
  - удалять `data/uploads/banners/{userId}.*`;
  - после удаления пользователя чистить thread files, потерявшие DB-ссылку (включая каскадно удалённые thread records);
  - cleanup profile media **до** delete user; orphan sweep — через `cleanup_expired`;
  - не удалять referenced thread files: текущий thread upload — модераторский и не имеет прямого owner id.
- **Effort:** M
- **DONE (2026-09-24):** `lib/uploads/cleanup.ts` удаляет avatar/banner по `userId` и удаляет только неиспользуемые thread images; account delete использует транзакцию для `sessions`/`users`, а nightly `cleanup_expired` повторяет orphan sweep. Check: `scripts/check-account-delete-media.ts`.
- **Verified (2026-09-27):** check covers referenced-keep + idempotent sweep + cascade-free after user delete.

#### D8. CI не настоящий quality gate — **High** — `infra/CI` — **P2 можно позже** — **DONE**

- **Слой / важность:** infra/CI · P2 later (качество процесса, не live hole на сервисе)
- **Проблема:** lint/playwright `continue-on-error`; e2e skippable; нет audit/migration check.
- **Файлы:** `.github/workflows/ci.yml` (~32–70); Playwright setup.
- **Fix:**
  - lint **blocking**;
  - отдельный job `npx playwright install --with-deps chromium`;
  - fast PR CI vs nightly full;
  - no merge on fail lint/tsc/build/smoke;
  - `npm audit` или Dependabot/Snyk;
  - schema/startup на чистой БД (migration check).
- **Effort:** M (дополняет C4)

---

### Medium priority (audit severity)

#### D9. HLS DNS TOCTOU — **Medium** — `backend` — **P1 важно** — ✅

- **Слой / важность:** backend · P1 soon (proxy SSRF / rebinding)
- **Проблема:** DNS проверяется отдельно, затем `fetch()` может резолвить hostname заново → DNS rebinding.
- **Файлы:** `apps/web/src/lib/proxy/hls-policy.ts`; `apps/web/src/app/api/proxy/hls/route.ts`.
- **Fix:** resolve once; connect к verified IP с корректным `Host`; validate redirects; manual redirects (off auto).
- **Effort:** M
- **DONE (2026-09-27, local):** `resolveHlsHost` + `fetchPinnedOnce` (undici Agent custom lookup → pinned IP; `Host` = `url.host`) + `fetchHlsUpstream` (one allowlisted redirect hop, re-resolve/re-pin; second hop → `upstream_redirect`). Route no longer bare-`fetch`es. Check: `scripts/check-hls-dns-toctou.ts` / `npm run check:hls-dns`.

#### D10. HLS playlist не переписывает URI в тегах — **Medium** — `backend` — **P1 важно** — ✅

- **Слой / важность:** backend · P1 soon (обход proxy / битые ключи)
- **Проблема:** `EXT-X-KEY` / `MAP` / `MEDIA` / `I-FRAME-STREAM-INF` могут остаться upstream → обход proxy / битые ключи.
- **Файлы:** `apps/web/src/lib/proxy/hls-playlist-rewrite.ts`; wired from `apps/web/src/app/api/proxy/hls/route.ts`.
- **Fix:** полноценный HLS rewriter для всех `URI=` attributes + media URI lines; policy via `parseAllowedHlsUrl` (D9 owns DNS/fetch).
- **Effort:** L
- **DONE (2026-09-27):** `rewriteHlsPlaylist` / `rewriteTagUriAttributes`; disallowed/ad tags dropped (no upstream leak); Check: `scripts/check-hls-playlist-rewrite.ts` (в `npm run smoke`). Residual: exotic proprietary attrs beyond `URI=`.

#### D11. API key в URL (`?key=`) — **Medium** — `backend` — **P1 важно** — ✅

- **Слой / важность:** backend · P1 soon (keys в logs / Referer)
- **Проблема:** query key попадает в history / access logs / Referer.
- **Файлы:** `apps/web/src/app/api/public/route.ts` + `lib/api/fan-key.ts`.
- **Fix:** только `X-Api-Key`; убрать query fallback; revoke/rotate при миграции.
- **Effort:** S
- **DONE (2026-09-24):** `fanApiKeyFromRequest` / `isFanApiKeyShape`; `?key=` игнорируется. Check: `scripts/check-fan-api-key.ts` (в `npm run smoke`). Rotate существующих ключей — ops при ship, если кто-то ещё шлёт query.

#### D12. Rate limiter не fully distributed — **Medium** — `backend` — **P1 важно** — **DONE**

- **Слой / важность:** backend · P1 soon (prod multi-process / auth+HLS+OTP)
- **Проблема:** без Redis — process-local fallback → обход лимитов при нескольких процессах.
- **Файлы:** `apps/web/src/lib/http/rate-limit.ts`; health probe; `.env.example` / TECHNICAL §22.
- **Fix:** Redis **required** в prod для auth/HLS/OTP; memory только в development; health `rateLimitBackend`; осторожный XFF.
- **Effort:** M (поверх RL)
- **DONE (2026-09-27):** `isRateLimitRedisRequired` (`NODE_ENV=production`); async APIs fail-closed без Redis в prod; `probeRateLimitBackend` → admin health; XFF/X-Real-IP только при `RATE_LIMIT_TRUST_FORWARDED=1`. Smoke: `scripts/smoke-rate-limit.ts`. Ops: set `REDIS_URL` on prod before ship.

#### D13. Health: token presence ≠ liveness — **Medium** — `backend` — **P2 можно позже** — **DONE**

- **Слой / важность:** backend · P2 later (наблюдаемость; не дыра auth)
- **Проблема:** Discord/TG показывают «configured», но не валидность токена / API / webhook.
- **Файлы:** health extensions (B9) — admin health / status.
- **Fix:** Telegram `getMe` + Discord REST probes; timeout + cache; без секретов на public.
- **Effort:** S–M
- **DONE (2026-09-27):** `probeDiscordBotLive` / `probeTelegramBotLive` (4s timeout, 60s cache) in `lib/health/probes.ts`; admin health + panel show configured != live; public status unchanged. Check: `scripts/check-health-probes.ts`.

#### D14. Auto-migrations — operational risk — **Medium** — `backend` — **P1 важно** — ✅ DONE (2026-09-27)

- **Слой / важность:** backend · P1 soon (ops safety / rollback)
- **Проблема:** схема auto-create/extend при старте без versioned plan / rollback.
- **Файлы:** `lib/db/migrate.ts`, `lib/db/migrations/001_baseline.ts`, `scripts/db-migrate.ts`, `deploy/oracle/build-web.sh`, `scripts/check-migrations.ts`.
- **Done:**
  - `schema_migrations` table + ordered migrations; baseline = current idempotent schema;
  - `npm run db:migrate` (up) + `--status`;
  - `getDb()` → `prepareSchemaOnOpen` (default auto-apply pending); `CHETMEDIA_AUTO_MIGRATE=0` refuses pending DDL;
  - pre-deploy backup in `build-web.sh` (`*.bak.pre-migrate.*`) then migrate before restart;
  - CI: `check:migrations` + `check:schema` records `001_baseline`.
- **Residual:** no down/rollback SQL (restore backup); full Drizzle Kit rewrite deferred. **Ops:** prod `CHETMEDIA_AUTO_MIGRATE=0` (2026-09-27).
- **Effort:** L (каркас landed; future schema = `002_*`)

#### D15. Lint — реальный техдолг (не soft) — **Medium** — `frontend` — **P2 можно позже** — ☐

- **Слой / важность:** frontend · P2 later (React tech debt; связка с D8 CI gate)
- **Проблема:** refs во время render, sync setState в effects, stale closures — особенно `watch-player`.
- **Файлы:** `watch-player.tsx` (~1636–1639); `watch-stamp.tsx` (~188–190); `whats-new-banner.tsx` (~40–43).
- **Fix:** закрыть как обычный tech debt (не `continue-on-error`); приоритет player (pause / fullscreen / sources / progress / controls).
- **Effort:** M (связка с D8)

---

### Tests (Phase D) — план покрытия

**Статус:** план only — **не писать** тесты в этом коммите. При реализации D1–D14 тесты идут **вместе** с фиксом (см. `.cursor/rules/backend-tests-required.mdc`).

**Инструменты уже в репо (не изобретать тяжёлый framework):**

| Что есть | Команда / путь | Когда |
| --- | --- | --- |
| Unit smoke (`tsx`) | `npm run smoke` → `scripts/smoke-rate-limit.ts` | чистые helpers / rate-limit |
| Check-скрипты (`tsx`) | `scripts/check-*.ts` (oauth-state, search-normalize, …) | инварианты auth/search/jobs |
| Playwright smoke | `npm run test:e2e` / `test:e2e:ci` → `e2e/smoke.spec.ts` | home + public status |
| CI | `.github/workflows/ci.yml` | blocking lint/tsc/smoke/schema/build/e2e; compiler compatibility diagnostics are warnings |
| HTTP smoke (ручной) | `python scripts/smoke.py` | post-deploy; не CI |

**Предпочтение для backend P0/P1:** unit / integration / API через `tsx` scripts (как `check-oauth-state.ts`, `smoke-rate-limit.ts`). Playwright — только где нужен browser (D15 UI / редкие auth ceremony). Jest/Vitest **не** обязательны, пока хватает `tsx`.

#### Что тестировать по пунктам

| Id | Слой | Тип теста | Что проверить (acceptance smoke) |
| --- | --- | --- | --- |
| **D1** | backend P0 | unit / API | link OAuth при `impersonating` → reject; actor ≠ target; login OAuth vs account-link разделены; `state` + session |
| **D2** | mixed→backend P0 | API / middleware | mutating API при maintenance → 503/403; allowlist `/status` `/admin` auth health проходит |
| **D3** | backend P0 | API / integration | oversized upload → reject **до** полного read; stream path; temp cleanup; `backupPath` не в ответе |
| **D4** | backend P0 | unit (queue) | expired lease → reclaim `running`→`pending`; dual worker не double-complete |
| **D5** | backend P0 | unit / API | повторный cron tick не дублирует pending/running того же `dedupeKey` |
| **D6** | backend P0 | unit / API | N OTP send с одного IP/subnet → 429; ответ одинаков для existing/missing email |
| **D7** | backend P1 | integration | после delete нет файлов avatar/banner; referenced thread files сохраняются, orphan sweep idempotent |
| **D8** | infra/CI P2 | CI workflow | lint/tsc/build/smoke **blocking**; e2e job с chromium; fail = no merge (см. цели ниже) |
| **D9** | backend P1 | unit (hls-policy) | resolve once; connect к verified IP; redirect re-check; rebinding case |
| **D10** | backend P1 | unit | rewriter трогает `EXT-X-KEY` / `MAP` / `MEDIA` / `I-FRAME-STREAM-INF` URI |
| **D11** | backend P1 | API | `X-Api-Key` OK; `?key=` → reject / ignore после cutover |
| **D12** | backend P1 | unit + CI env | **DONE** — prod без Redis → fail-closed + unhealthy probe; memory только non-prod; headers стабильны (`smoke-rate-limit.ts`) |
| **D13** | backend P2 | unit / admin API | probe timeout+cache; public status **без** секретов; configured ≠ live разведены |
| **D14** | backend P1 | CI / script | **DONE** — чистая БД + `db:migrate` / `schema_migrations` (`check-migrations.ts`, 2026-09-27) |
| **D15** | frontend P2 | lint (не API) | ESLint clean на watch-player / stamp / banner; связка с D8 blocking lint — **не** unit backend |

#### Цели покрытия (checkboxes)

**P0 backend (must вместе с фиксом):**

- [x] D1 — OAuth impersonation / actor-link: `scripts/check-oauth-state.ts` (2026-09-23, local)
- [x] D2 — maintenance mutating gate: API cases (on/off + allowlist) (`scripts/check-maintenance-gate.ts`, 2026-09-23, local)
- [x] D3 — restore size/stream: reject oversized + cleanup path (`scripts/check-db-restore.ts`, 2026-09-23, local)
- [x] D4 — job lease reclaim: unit на `queue.ts` (`scripts/check-job-lease.ts`, 33 invariants, 2026-09-23, local)
- [x] D5 — cron dedupe: unit enqueue idempotency (`scripts/check-cron-dedupe.ts`, 2026-09-23, local)
- [x] D6 — OTP IP/subnet limit: `scripts/check-otp-send.ts` + smoke `subnetForIp` / `OTP_SEND_*` (2026-09-23, local)

**P1 backend (must вместе с фиксом):**

- [x] D7 — account delete media: integration (temp upload dir), `scripts/check-account-delete-media.ts` (2026-09-24)
- [x] D9 — HLS DNS TOCTOU: unit `hls-policy` (`scripts/check-hls-dns-toctou.ts`, 2026-09-27, local)
- [x] D10 — playlist URI rewriter: unit fixtures `.m3u8` (`scripts/check-hls-playlist-rewrite.ts`, 2026-09-27, local)
- [x] D11 — API key header-only: `scripts/check-fan-api-key.ts` + smoke (2026-09-24, local)
- [x] D12 — Redis-required prod RL: unit + documented CI/prod env
- [x] D14 — versioned migrations: CI/schema check на чистой БД (`check-migrations.ts` + `check-schema.ts`, 2026-09-27)

**P2 / process:**

- [x] D8 — CI = реальный gate: lint errors hard; tsc/build/smoke/`check:invariants` hard; Playwright optional but skip!=exit 0; compiler warnings cleared in `src/` (2026-09-27). (2026-09-27 residual)
- [x] D13 — health live probes: admin discordLive/telegramLive; public без секретов; `check-health-probes` (2026-09-27)
- [x] D15 — lint debt player/UI/API: 0 blocking errors; React Compiler `src/` warnings cleared (useSyncExternalStore / derive / deferred mount loads, 2026-09-27)

**Связка с D8:** каждый новый `scripts/check-*.ts` / расширение `npm run smoke` для D1–D7/D9–D12/D14 должен попасть в CI **как hard step** к моменту закрытия D8 (или раньше — добавить в `ci.yml` сразу при появлении скрипта). Пока D8 backlog — локально гонять те же команды до «done» по chunk.

**Не делать в Phase D Tests:** полный Playwright auth ceremony, live prod HTTP в CI, новый Jest/Vitest monorepo — см. `docs/TEST-PLAN.md` residual.

---

### Уже хорошо (подтверждено в коде)

Не требуют Phase D — уже закрыты / подтверждены аудитом 2026-09-23:

- Discord OAuth `state` (CSRF)
- server-side TOTP challenge
- login rate limits
- session invalidation (`destroyAllSessions`)
- magic-byte upload validation
- Sharp re-encode + pixel limits
- HLS allowlist
- private IP checks
- Zod validation (high-traffic routes)
- atomic job claim
- expired auth cleanup cron
- SEO metadata / sitemap / robots
- nginx security headers
- throttled `lastSeenAt`
- admin audit coverage
- maintenance-protected restore (+ D3: stream/size limit, no `backupPath` leak — DONE 2026-09-23)
- search normalization ё/е и числа↔слова

---


## F) Граф зависимостей + календарь



### Зависимости (X → A/C)

```
Phase A — каркас (параллельно где нет стрелок):
  A1 requireMutableUser ──→ #2 full mute; sweep routes; C9 WebAuthn; дешёвый B7
  A2 Zod (лучше после A1) ──→ validate many routes; B7 bounds-in-schema
  A3 challenge pattern ──→ #4; future step-up  (пара с B4)
  A4 normalizeTitleKey ──→ весь search е/ё + digits
  A5 sniff.ts ──→ все uploads (#8)
  A6 HLS allowlist ──→ #3; proxy quotas; future CDN
  A7 atomic claim ──→ #9; future jobs/DLQ

Phase B — лёгкие (часто без deps):
  B1–B4 hotfix auth (// сразу)
  B5 lastSeenAt, B6 audit, B8 nginx, B9 health (//)
  B7 bounds ← A1 (+ A2)

Phase C — остальное:
  C1 restore (рядом B6)
  C2–C5 SEO / CI / cleanup
  C6–C8 product
  C9 differentiators ← A1 для Passkeys

Phase D — post-ship hardening (после ship A–C):
  D1 OAuth actor/link ──→ impersonation mute полнота
  D2 maintenance API gate (//)
  D3 restore stream (поверх C1)
  D4 job leases (поверх A7) + D5 cron dedupe
  D6 OTP IP + D7 account media delete + D8 CI gate
  D9–D10 HLS deepen (поверх A6)
  D11 API key header; D12 Redis-required RL; D13 health probes (поверх B9)
  D14 versioned migrations; D15 lint debt (+ D8)
```

Краткий поток:

```
B1–B4 (parallel hotfixes)
    +
A1 + A3 + A5 + A6 + A7 (каркас //)
    ↓
A2 Zod на routes (после A1)
A4 search (// с security после B1–B4)
    ↓
B5–B9 точечные (B7 после A1/A2)
    ↓
C1–C5 SEO/ops, C6–C8 product, C9 diff
    ↓
Phase D — post-ship hardening (D1–D8 high, затем D9–D15)
```



### Рекомендуемый порядок 2–4 недели


| Week  | Focus                                                                                         |
| ----- | --------------------------------------------------------------------------------------------- |
| **1** | Phase B hotfixes B1–B4 + каркас **A1** + **A3** + **A7** + старт **A4** (search)              |
| **2** | **A6** HLS + **A5** uploads + добить impersonation coverage (A1 sweep) + **B5** lastSeenAt    |
| **3** | **C1** restore + **B8** nginx + **A2** Zod (progress/comments) + **B6** audit + **B7** bounds |
| **4** | **C2–C3** SEO + **C4** CI Linux + добить search (A4); social/diff (C9) only if security green |


**Приоритет для single-node anime site (leverage-first):**

1. **Каркас:** A1 auth policy → A3 challenge → A5/A6/A7 uploads/HLS/jobs → A2 Zod → A4 search normalize
2. **Лёгкие:** B1–B4 OAuth/TG/sessions/OTP (+ B5–B9 по пути)
3. **SEO / ops:** C2–C5
4. **Product / social:** C6–C9
5. **Post-ship hardening (Phase D):** D1–D8 high → D9–D15 medium

After each user-approved ship: push → maintenance → deploy → QA on [https://chetmedia.com](https://chetmedia.com) → maintenance off → Devblog / whats-new → Discord DM via UTF-8 script — per project ops rules.

---



## G) Summary verdict (2026-09-22; Phase D added 2026-09-23)

Of the 19 listed “bugs,” the live hot set is mostly **auth / proxy / OTP / sessions**. Impersonation is **partially** closed — полный mute дешевле через **A1**, не через точечные `if` везде. Windows-build and Redis/Postgres are **not** priorities for Phase A–C; Redis становится обязательным в **D12** для prod auth/HLS/OTP. Many “feature” bullets from the original backlog are **already on the site**; treat them as polish, not greenfield.

**Как читать план:** сначала Phase A (разблокирует серии фиксов), затем Phase B (быстрые дыры), затем Phase C; после ship — **Phase D (раздел H)** post-ship hardening. Reality matrix (раздел A) — источник правды по статусам; SKIP — раздел B; подтверждённое «уже хорошо» — в конце раздела H.