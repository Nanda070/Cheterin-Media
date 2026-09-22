# ChetMedia audit reality-check + implementation plan

**Date:** 2026-09-22  
**Scope:** Security / infra holes still real on production shape (single-node SQLite on AWS Ubuntu), plus SEO / architecture / product backlog triage.  
**Constraints:** No Redis/Postgres until real multi-node need; no invented legal identity; Discord notify only via `apps/web/scripts/discord-dm.mjs` (UTF-8); maintenance around deploys per ops rules.  
**This document:** research + plan only. Shipping still requires user approval, then push → maintenance → deploy → live QA → notify.

---

## A) Reality matrix

Status legend:

| Label | Meaning |
|--------|---------|
| **Верно / дыра** | Still a real hole |
| **Частично** | Mitigated or half-done |
| **Уже есть** | Shipped / good enough |
| **Ок / single-node** | Acceptable for current hosting |
| **Идея / бэклог** | Future, not a live hole |
| **SKIP / неактуально** | False, Windows-only, or premature |

### Bugs / problems 1–19 (+ search)

| # | Item | Status | Notes / files |
|---|------|--------|----------------|
| — | Search: е/ё + digits↔words | **Верно / дыра** | `normalizeTitleKey` in `apps/web/src/lib/search/rank.ts` does not fold `е↔ё`; no «десять↔10». Fuzzy aliases exist (`fuzzy.ts`) but are not the same. |
| 1 | Discord OAuth without CSRF `state` | **Верно / дыра** | `api/auth/discord/route.ts` — no `state`; callback does not check cookie. Shikimori already has state. |
| 2 | Impersonation can mutate as victim | **Частично** | `assertNotImpersonating` on settings/imports/admin; missing on progress, comments, lists, rooms, friends, ratings, etc. No shared `requireMutableUser()`. |
| 3 | HLS proxy weak allowlist / relay | **Верно / дыра** (softened) | `api/proxy/hls/route.ts`: `endsWith`/`includes`; no DNS-rebinding/private-IP; no quota/size/concurrency. Timeouts + ad-filter exist. |
| 4 | Login / TOTP brute-force | **Верно / дыра** | `loginAction` without IP/account rate limit; TOTP trusts client `pendingUserId`. Telegram 2FA challenge is stronger. |
| 5 | OTP preview burns attempts | **Верно / дыра** | `checkRegistrationOtp` → `failAttempt`; preview `/api/auth/otp/verify` increments attempts. |
| 6 | Telegram webhook fail-open | **Верно / дыра** | Empty `TELEGRAM_WEBHOOK_SECRET` accepts posts (`telegram/webhook/route.ts`). |
| 7 | Sessions survive password change/reset | **Верно / дыра** | `changePasswordAction` / `resetPasswordAction` do not call `destroyAllSessions` (helper exists for settings sessions UI). |
| 8 | Upload trusts MIME | **Верно / дыра** | Avatar/banner/etc. check `file.type` + size/quota; no magic bytes / re-encode. |
| 9 | Jobs claim race | **Верно / дыра** | `lib/jobs/queue.ts`: SELECT pending → UPDATE running without atomic `WHERE status='pending'`. |
| 10 | No Zod runtime validation | **Верно / дыра** | Zod unused; widespread `as {…}` casts; some manual checks. |
| 11 | Rate limiter in-memory | **Ок / single-node** | `rate-limit.ts` Map per process; Redis premature. CF-Connecting-IP already used. |
| 12 | DB restore over HTTP | **Частично** | Admin + confirm + bak + copy; no maintenance lock, integrity_check, schema version, atomic rename/auto-rollback. |
| 13 | Migrations without versions | **Верно / дыра** (tech debt) | `ensureSchema` / `addColumnIfMissing` in `db/index.ts` — not versioned Drizzle Kit. |
| 14 | `lastSeenAt` every request | **Верно / дыра** | `getActorUser` writes every time (`session.ts`). |
| 15 | Unbounded `.all()` | **Частично** | Many limits exist; admin/users/rooms/jobs still wide in places. Risk grows with DB size. |
| 16 | Progress/comments bounds | **Частично** | Basic checks; no hard bounds (`episode>=1`, `seconds>=0`, clamp). Comments POST lacks impersonation guard. |
| 17 | Production lint ~93 errors | **Идея / бэклог** | Tech debt, not a security hole. Fix in waves; do not block hotfixes. |
| 18 | Build fails on `/clubs` (Windows better-sqlite3) | **SKIP / неактуально** | Local Windows ABI/antivirus. Prod Ubuntu builds fine. |
| 19 | Deprecated middleware → proxy | **Идея / бэклог** | `middleware.ts` is sticky A/B cookie only. Not security-urgent. |

### SEO & infrastructure

| Item | Status |
|------|--------|
| No `robots.ts` / `sitemap.ts` | **Верно / дыра** |
| OG / Twitter / JSON-LD | **Частично** — OG on anime/watch/threads; no `metadataBase`, Twitter cards, JSON-LD, explicit canonicals |
| Canonical / slug duplicates | **Частично** — alias/recover redirects; no `alternates.canonical` in metadata |
| nginx CSP / HSTS / XFO / … | **Верно / дыра** — `deploy/oracle/nginx/chetmedia.conf` lacking app security headers (HSTS often via Cloudflare) |
| Quotas / monitoring `/api/proxy/*` | **Частично** — nginx timeouts; no app quotas / traffic logs |
| `client_max_body_size 200m` | **Частично** — intentional for restore; tighter restore-only limit = backlog |
| Health SQLite / SMTP / AniCLI / Discord / TG | **Частично** — `/status`, admin health; not full Discord/TG/integrity |
| Error tracking / request IDs / alerts | **Верно / дыра** |
| Automated perf budget | **Идея / бэклог** |
| Regular backup restore drill | **Идея / бэклог** (UI exists) |
| Cleanup sessions / OTP / cache | **Частично** — OTP cleanup on read; no global policy |
| Tests SSE / HLS / PWA | **Верно / дыра** (almost no tests; no CI workflows) |
| Bridge `allow_origins=["*"]` | **Частично** — risky only if `:5055` exposed; nginx does not proxy bridge |
| Redis / Postgres for scale | **SKIP** until single-node is insufficient |

### Architecture

| Item | Status |
|------|--------|
| Auth policy layer | **Частично** — `requireAdmin`, `getActorUser`, `assertNotImpersonating`; no unified `requireMutableUser` |
| Impersonation mute mutations | **Частично** (see #2) |
| Zod in `lib/validation` | **Верно / дыра** |
| Unified error handler + request ID | **Идея / бэклог** |
| Jobs atomic claim / DLQ | **Верно / дыра** (#9) |
| Admin audit log | **Частично** — `writeAdminAudit` on impersonate/mega/tickets/…; gaps on ban/role/restore |
| Split user vs ops admin API | **Идея / бэклог** |
| Restore → CLI / systemd | **Идея / бэклог** (keep HTTP admin-only + harden first) |
| Unit / integration / Playwright + CI | **Верно / дыра** |
| Media proxy → CDN / separate service | **Идея / бэклог** — after allowlist harden |
| Pagination / indexes | **Частично** |
| Debounce progress writes | **Идея / бэклог** |

### Product (worth adding vs already there)

| Item | Status |
|------|--------|
| Extended catalog filters (genre/year/studio/…) | **Уже есть** |
| Availability by provider/quality matrix | **Частично / идея** |
| Personal recommendations | **Частично** — genre/franchise similar, `/api/catalog/because` |
| Release calendar | **Уже есть** — `/schedule` (AniLibria); multi-source = idea |
| Watch history / resume position | **Уже есть** — progress + Continue Watching |
| Mass list edit | **Идея / бэклог** |
| Import/export AniList/MAL/Shiki/Anixart | **Частично / Уже есть** — XML Shiki/MAL, Anixart, CSV; full AniList OAuth sync — no |
| Per-title notifications | **Частично** — TG prefs/digest; finer per-title = deepen |
| Extended stats | **Частично** — monthly recap, streaks, season pass |
| Full-text search (characters/authors) | **Идея / бэклог** |
| Public collections | **Частично** — collections + clubs |
| Offline / PWA | **Частично** — manifest/SW best-effort |

### Social

| Item | Status |
|------|--------|
| Co-watch + sync | **Уже есть** — rooms + SSE |
| Episode discussions + timeline | **Частично** — comments per episode + timestamp |
| Friends feed | **Уже есть** |
| Follows | **Уже есть** |
| Spoiler zones | **Уже есть** |
| Reactions / quotes / mentions | **Частично** — reactions API; quotes/mentions = idea |
| Public profiles | **Уже есть** |
| Groups / clubs | **Частично** |
| Reputation / moderation reasons | **Частично** — reports, shadow ban, tickets |
| Challenges | **Уже есть** |

### Differentiators

Most items are **идеи / усиление уже существующего** (side-by-side voice/quality compare, source trust/uptime, full Passkeys/WebAuthn — currently stub `register_passkey_stub`, “what to watch today” dashboard — partially via CW/schedule).

---

## B) Explicit SKIP / defer

Do **not** prioritize these now:

| Item | Why |
|------|-----|
| #18 Windows `better-sqlite3` / `/clubs` build | Local Windows only; Linux prod OK |
| Redis-backed rate limiter | Premature on single VPS |
| Postgres migration | Premature; SQLite fits current scale |
| Full middleware → Next `proxy` migration | Not a security hole |
| Full media CDN / separate proxy service | After HLS allowlist harden |
| Automated perf budget | Nice-to-have |
| AniList OAuth sync | Product backlog, not a hole |
| Full WebAuthn (replace stub) | After auth policy layer (Wave 5) |
| Full Drizzle Kit rewrite of schema | Optional later `schema_migrations` table; not Wave 0–2 blocker |
| Full Playwright suite in v1 CI | Start with lint/tsc/build on Ubuntu only |
| Reputation gamification / aggressive challenges | Defer after stability |
| Invented legal entity / ИНН | Out of scope |

---

## C) Implementation plan — Wave 0–5

### Wave 0 — Hotfix security (1–3 days)

#### W0.1 Discord OAuth `state` (CSRF)

- **Goal:** One-time `state` in HttpOnly cookie; verify in callback.
- **Why:** Login/link hijack.
- **Current:** No state on Discord (Shikimori has it).
- **Files:** `api/auth/discord/route.ts`, `callback/route.ts`; cookie constant analogous to `shikimori/oauth-constants.ts`; privacy cookies copy if needed.
- **Steps:** generate → Set-Cookie → Discord `state` → callback match → delete cookie; mismatch → `/login?error=discord_state`.
- **Acceptance:** Missing/wrong state rejected; happy path login + link works.
- **Risk / rollback:** Low; revert routes.
- **Effort:** S  
- **Deps:** none

#### W0.2 Telegram webhook fail-closed in production

- **Goal:** Empty `TELEGRAM_WEBHOOK_SECRET` in prod → 503/401 on all POST.
- **Files:** `api/telegram/webhook/route.ts`; confirm secret in prod `.env.local` (never commit).
- **Acceptance:** Empty secret + `NODE_ENV=production` → reject; with secret → OK.
- **Effort:** S  
- **Ops:** Ensure secret already set on Telegram `setWebhook`.

#### W0.3 `destroyAllSessions` after password change/reset

- **Goal:** Password change/reset invalidates other sessions (keep current on change).
- **Files:** `settings-actions.ts` (`changePasswordAction`), `auth/actions.ts` (`resetPasswordAction`); admin password patch if applicable.
- **Acceptance:** Old session cookies → 401; current session remains after change.
- **Effort:** S

#### W0.4 OTP preview must not burn attempts

- **Goal:** `checkRegistrationOtp` does not call `failAttempt`; consume only on register.
- **Files:** `email-otp.ts`, `api/auth/otp/verify/route.ts`, register path.
- **Acceptance:** N wrong previews do not lock; consume path still rate-limits.
- **Effort:** S

---

### Wave 1 — Security core (~1 week)

#### W1.1 Auth policy: `requireMutableUser`

- **Goal:** Shared `requireUser` / `requireMutableUser` / actor-admin helpers.
- **Why:** Close impersonation gaps without copy-paste.
- **Current:** Spot `if (user.impersonating)` checks.
- **Files:** `lib/auth/session.ts`; then all mutating user-facing routes; admin via `getActorUser`.
- **Steps:** Add helpers → sweep POST/PATCH/PUT/DELETE → smoke progress/comments/lists/rooms.
- **Acceptance:** Impersonation: GET OK, mutate → 403 everywhere.
- **Effort:** M  
- **Deps:** Blocks full close of #2.

#### W1.2 Login/TOTP rate limit + server challenge

- **Goal:** IP + account limits; TOTP challenge id with TTL (SQLite/memory) instead of bare `pendingUserId`.
- **Files:** `auth/actions.ts`, `auth-form.tsx`, optional challenges table; `rate-limit.ts`.
- **Acceptance:** >N fails → 429; foreign `pendingUserId` without challenge cannot log in.
- **Effort:** M  
- **Deps:** Pair with W0.4.

#### W1.3 HLS proxy harden

- **Goal:** Exact hostname allowlist; block private IP after resolve; rate limit; max body; Content-Type allowlist for segments.
- **Files:** `api/proxy/hls/route.ts`; optional nginx rate for `/api/proxy/`.
- **Acceptance:** `http://127.0.0.1/...` and non-CDN hosts → 400; normal AniLibria/Kodik play works.
- **Risk:** Rare CDN breakage — keep allowlist in one place.
- **Effort:** M

#### W1.4 Upload magic bytes

- **Goal:** Sniff JPEG/PNG/WebP/GIF; reject mismatch; optional re-encode (sharp) if already in deps.
- **Files:** `avatar/upload`, `profile/banner`, `threads/upload`, new `lib/uploads/sniff.ts`.
- **Effort:** M

#### W1.5 Atomic job claim

- **Goal:** `UPDATE … WHERE id=? AND status='pending'` / transaction; skip if 0 rows.
- **Files:** `lib/jobs/queue.ts`.
- **Effort:** S–M

---

### Wave 2 — Hardening (~1 week after W1)

#### W2.1 Zod schemas for critical APIs

- **Goal:** `lib/validation/*` for progress, comments, lists, ratings, rooms PATCH.
- **Deps:** Easier after W1.1.
- **Effort:** M–L (iterate: high-traffic first).

#### W2.2 Progress/comments bounds (+ impersonation if not closed by W1.1)

- **Acceptance:** `episode>=1`, `seconds>=0`, clamp; bad → 400.
- **Effort:** S

#### W2.3 `lastSeenAt` throttle (5–15 min)

- **Files:** `session.ts`.
- **Effort:** S

#### W2.4 DB restore harden (HTTP admin remains)

- **Goal:** Require maintenance on; `PRAGMA integrity_check`; probe schema; copy → verify → swap; audit log.
- **Not** moving to CLI in this wave (optional parallel script OK).
- **Files:** `admin/db/restore`, maintenance toggle docs.
- **Effort:** M  
- **Constraint:** Follow `maintenance-deploy` ops.

#### W2.5 Audit coverage gaps

- **Goal:** Audit restore, ban/unban, role change, admin password reset.
- **Files:** `admin/users`, restore, `writeAdminAudit`.
- **Effort:** S

#### W2.6 nginx security headers (+ Cloudflare)

- **Goal:** `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`/`frame-ancestors`, `Permissions-Policy`; HSTS if not only CF. CSP carefully (players/embeds) — start report-only or without strict CSP.
- **Files:** `deploy/oracle/nginx/chetmedia.conf`.
- **Effort:** S–M  
- **Risk:** Strict CSP can break player.

**SKIP in Wave 2:** Redis rate limiter, Postgres, full versioned Drizzle rewrite (optional minimal `schema_migrations` later).

---

### Wave 3 — SEO + ops (~1 week)

#### W3.1 `robots.ts` + `sitemap.ts`

- **Goal:** Index anime/catalog/schedule; disallow admin/api/settings. Sitemap from catalog snapshot (chunk/limit).
- **Effort:** M

#### W3.2 `metadataBase`, canonical, Twitter, JSON-LD

- **Files:** `layout.tsx`, `anime/[slug]`, `watch/...`.
- **Effort:** M

#### W3.3 Health extensions

- **Goal:** SQLite open + size; optional Discord/TG “token configured” checks (no spam APIs).
- **Effort:** S

#### W3.4 Minimal CI (Linux)

- **Goal:** GitHub Action: soft lint, `tsc`, `next build` on Ubuntu — closes myth #18.
- **Effort:** M  
- **SKIP:** Full Playwright in v1 CI.

#### W3.5 Cleanup cron policy

- **Goal:** Expired sessions/OTP/reset-token job; document `.next/cache` cleanup.
- **Effort:** S–M

---

### Wave 4 — Product UX (search early)

#### W4.1 Search: е/ё + digits↔words *(early product)*

- **Goal:** In `normalizeTitleKey` (query + titles): `ё→е`; expand «10»↔«десять» (RU 0–99 or frequent dictionary).
- **Files:** `lib/search/rank.ts`, `fuzzy.ts`, search API/UI.
- **Acceptance:** «тетради смерти» / «Тетрадь смерти» / «10» vs «десять» find the same where relevant.
- **Effort:** M  
- **When:** Can run parallel to Wave 1 after Wave 0; does not block security.

#### W4.2 Catalog / recommendations polish (not greenfield)

- Improve “because” explanations; voice filter if data allows.
- **Effort:** M  
- **SKIP:** New filters page from scratch — already exists.

#### W4.3 Per-title notification prefs (if still thin)

- **Effort:** M

#### W4.4 Mass list edit — only if it really hurts

- **Effort:** L → else defer

---

### Wave 5 — Social / differentiators (after stability)

Prioritize only what is missing or stubbed:

1. Real Passkeys/WebAuthn (replace stub) — L, after W1 auth.
2. Side-by-side voice/quality on title page — M–L.
3. Source trust/uptime — L.
4. Quotes/mentions in comments — M.
5. Personal “today” dashboard — M (compose CW + schedule + notifs).

**Defer:** reputation gamification, aggressive challenges, Redis/horizontal scale.

---

## D) Dependency graph

```
W0.1–W0.4 (parallel)
    ↓
W1.1 requireMutableUser ──→ full impersonation mute
    ↓
W1.2 TOTP challenge, W1.3 HLS, W1.4 uploads, W1.5 jobs
    ↓
W2 Zod + restore + nginx headers + audit gaps
    ↓
W3 SEO / CI
W4.1 search (can // with W1 after W0)
W5 differentiators
```

---

## E) Recommended 2–4 week order

| Week | Focus |
|------|--------|
| **1** | Wave 0 complete + W1.1 + W1.2 + W1.5 + start W4.1 (search) |
| **2** | W1.3 HLS + W1.4 uploads + finish impersonation coverage + W2.3 lastSeenAt |
| **3** | W2.4 restore + W2.6 nginx headers + W2.1 Zod (progress/comments) + W2.5 audit |
| **4** | W3.1–W3.2 SEO + W3.4 CI Linux build + finish search; social/diff only if security is green |

**Priority for a single-node anime site:**

1. Security hotfix (OAuth / TG / sessions / OTP / impersonation / HLS)
2. UX search е/ё + digits
3. SEO robots / sitemap / OG
4. Social nice-to-haves

After each user-approved ship: push → maintenance → deploy → QA on https://chetmedia.com → maintenance off → Devblog / whats-new → Discord DM via UTF-8 script — per project ops rules.

---

## F) Summary verdict (2026-09-22)

Of the 19 listed “bugs,” the live hot set is mostly **auth / proxy / OTP / sessions**. Impersonation is **partially** closed. Windows-build and Redis/Postgres are **not** priorities. Many “feature” bullets from the original backlog are **already on the site**; treat them as polish, not greenfield.
