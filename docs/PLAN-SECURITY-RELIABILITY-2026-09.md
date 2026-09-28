# ChetMedia — план: security + reliability residuals (post-audit)

**Date:** 2026-09-28  
**Status:** **FORMALLY COMPLETE (agent-doable)** — local 2026-09-28. User-only residuals остаются в §0 / §7 (CSP enforcing, Sentry vendor, Postgres, origin CF-only firewall, Passkey ceremony e2e, on-device TV QA, desktop Discord RPC).  
**Scope:** Закрыть находки security/reliability review после formal close `docs/AUDIT-PLAN-2026-09.md` и `docs/PLAN-ANDROID-TV-APK-2026-09.md`. Фокус: authz дыры, комнаты, rate-limit согласованность, jobs/notify/SQLite ops, observability, TV shell trust.  
**Constraints:** без секретов в репо; без private-source wording; Discord notify / Devblog только при product-visible ship; **no push/deploy** реализации без явной команды.  
**Related:** `docs/AUDIT-PLAN-2026-09.md` (A–D DONE), `docs/TECHNICAL.md` §20/§22/§24a/§25, `docs/PLAN-ANDROID-TV-APK-2026-09.md`, `docs/PLAN-DESKTOP-DISCORD-RPC-DOWNLOADS-2026-09.md`.

---

## Прогресс

*(Готово для агентов. Отмечать фазы / коммиты по мере локальной работы.)*

| Phase | Item | Status |
| --- | --- | --- |
| A | Authz: mod password reset + guest-room host binding | ✅ DONE (local) |
| B | Rooms: strong codes + membership / host-only mutations | ✅ DONE (local) |
| C | Rate-limit parity: watch resolve + HLS quotas | ✅ DONE (local) |
| D | Jobs: lease heartbeat + nginx `/api/jobs` timeout | ✅ DONE (local) |
| E | Notify: cursor after delivery + external retry | ✅ DONE |
| F | SQLite ops: vacuum/restore без `closeDb` под трафиком | ✅ DONE (local) |
| G | Bridge / HLS / API: fail visibility + Cache-Control | ✅ DONE (local) |
| H | Observability: wire `apiErrorResponse` / `reportError` | ✅ DONE (local) |
| I | Hardening leftovers (TG timing, parental PIN, maintenance) | ✅ DONE (local) |
| J | Android/TV shell trust residuals | ✅ DONE (local, agent-doable) |
| K | Docs / checks / Devblog polish | ✅ DONE (local) |

---

## Оглавление

| Раздел | Содержание |
| --- | --- |
| **0)** Accepted by design | Что **не** чиним (явное решение 2026-09-28) |
| **1)** Цель и non-goals | Что делаем / что сознательно не делаем |
| **2)** Reality matrix | Находка → фаза → приоритет |
| **3)** Фазы A–K | Чекбоксы, effort, зависимости, DoD, тесты |
| **4)** Порядок работ | Leverage first |
| **5)** Тесты (обязательные) | `check-*` / smoke / e2e |
| **6)** Ops / deploy notes | nginx, vacuum, migrate |
| **7)** Риски и residuals | После close |
| **8)** Критерии готовности | Formal close |
| **9)** Progress | Трекинг |

---

## 0) Accepted by design (НЕ в scope)

Пользователь (2026-09-28): следующие пункты review **так и должно быть**. Агенты **не** «фиксят» их и не заводят follow-up без новой явной команды.

| Тема | Поведение | Почему оставляем |
| --- | --- | --- |
| Discord OAuth login | `createSession` без TOTP/Telegram challenge | Discord = достаточный фактор входа |
| `CF-Connecting-IP` | Всегда доверяется для rate-limit IP | Ожидаемый edge; origin trust — ops вне этого плана (см. residual) |
| Moderator email roster | Staff `GET /api/admin/users` видит email | Нужно модам для поддержки |
| Passkey | `requireUserVerification: false`; без TOTP на mint | UX / device trust accepted |
| Password reset по почте | Успех → сессия без 2FA | Стандартный recovery tradeoff |

**Не путать с Phase A:** сброс пароля **модератором через админку** (любой userId, включая админов) — **не** accepted; это authz баг и входит в план.

---

## 1) Цель и non-goals

### Цель

- Убрать оставшиеся **реальные** authz/abuse и prod failure modes, которые переживают audit D1–D15.
- Согласовать rate-limit / quota поведение с D12 (Redis в prod).
- Сделать jobs/notify/SQLite предсказуемыми под нагрузкой и при сбоях bridge/Discord/TG.
- Подключить уже написанный observability MVP к живым Route Handlers.
- Подтянуть TV/shell trust там, где agent-doable (без store listings / on-device QA — user SKIP).

### Non-goals

- Не трогать accepted-by-design из §0.
- Не enforcing CSP / полный Sentry vendor / Postgres (остаются user SKIP из audit, если не сказано иначе).
- Не desktop Discord RPC (отдельный план).
- Не менять публичный origin firewall / CF IP allowlist в коде как обязательный DoD — только документ residual + опциональная nginx note (Phase G ops).

---

## 2) Reality matrix

| Id | Finding | Sev | Phase | P |
| --- | --- | --- | --- | --- |
| S1 | Mod `PATCH` password любому (вкл. admin); ban-admin закрыт, password — нет | High | A | P0 |
| S2 | Guest room: host = публичный `hostName`; GET комнаты без auth | High | A | P0 |
| S3 | Room codes `Math.random` 6 chars; chat/queue/react без membership | Med | B | P0 |
| S4 | `/api/watch/resolve` RL: XFF always + in-memory (не D12) | Med | C | P1 |
| S5 | HLS: CORS `*`, in-memory byte/concurrent quota, empty Content-Type allow | Med | C | P1 |
| R1 | Job lease 10m без heartbeat → reclaim → DLQ на длинных jobs | High | D | P0 |
| R2 | Cron HTTP под nginx `proxy_read_timeout 60s` | High | D | P0 |
| R3 | Episode cursor upsert **до** Discord/TG fanout → missed external forever | High | E | P0 |
| R4 | `db_vacuum` / restore `closeDb()` под live traffic | High | F | P0 |
| R5 | Bridge/anicli catch → `[]` / empty sources без structured error | High | G | P1 |
| R6 | API routes без `Cache-Control: no-store` (CF Cache Everything risk) | Med | G | P1 |
| R7 | Observability MVP не wired в App Router routes | Med | H | P1 |
| S6 | Telegram webhook `!==` secret; parental PIN unsalted SHA-256; maintenance fail-open | Low | I | P2 |
| T1 | TV/shell: 3p cookies / APK hash / Discord на TV login (частично) | Med | J | P2 |
| D1 | Docs TECHNICAL + checks + Devblog user-facing | — | K | P2 |

---

## 3) Фазы A–K

### Phase A — Authz P0 (admin password + guest host)

**Effort:** S–M · **Depends:** — · **Layer:** backend

- [x] **A1** Admin users password reset: только `isAdmin`; модеру — 403. Policy: админ **не** может сбросить пароль другому админу (self + recovery).
- [x] **A2** Guest host claim: не доверять клиентскому `hostName` из GET/PATCH.
  - **A2a** ✅ HttpOnly cookie / signed token (`host-token.ts`), выданный при `POST` create guest room; PATCH/invite требуют token.
  - **A2b** (не выбран).
- [x] **A3** GET `/api/rooms?code=` отдаёт `publicRoom` (без секретов); `hostName` display-only.
- [x] Check: `npx tsx scripts/check-admin-password-authz.ts` + `check-room-host-claim.ts`.
- [x] Wire в `npm run check:invariants`.

**DoD:** модер не может сбросить пароль админу/юзеру; гость-хост без cookie/secret не управляет playback.

---

### Phase B — Rooms hardening

**Effort:** M · **Depends:** A2 · **Layer:** backend (+ лёгкий UI) · **Status:** ✅ DONE (local)

- [x] **B1** `makeCode()` → `crypto.getRandomValues` (энтропия ≥ invite tokens).
- [x] **B2** Membership / capability: chat, queue_add/remove, react — signed guest nick token + `room_members` roster; host-only cinema/silent/playback via A2 host cookie.
- [x] **B3** Rate-limit chat/SSE join per IP (D12 Redis path via `allowRateLimit`).
- [x] Check: `npm run check:room-membership` (+ schema `002_room_members`).

**DoD:** знание только 6-char code не даёт host (A2); spam chat ограничен (B3 + membership).

**Landed:** `lib/room/codes.ts` (`getRandomValues`); `lib/room/membership.ts` + `POST /api/rooms/join`; PATCH chat/queue/react + social vote/highlight/timecode require member token; create/invite redeem mint membership cookie; SSE/chat/join rate limits.

---

### Phase C — Rate-limit / proxy parity

**Effort:** M · **Depends:** — · **Layer:** backend · **Status:** ✅ DONE (local)

- [x] **C1** `resolve-guard`: тот же client-IP helper, что D12 (`CF-Connecting-IP`; XFF только при `RATE_LIMIT_TRUST_FORWARDED=1`); Redis store в prod (fail-closed).
- [x] **C2** HLS `quota.ts`: Redis (или shared) counters в prod; документировать multi-worker bypass пока memory.
- [x] **C3** Решить CORS: либо убрать `*`, либо оставить + document (same-origin site не нуждается в `*` для своего UI). Предпочтение: **не** `*` на сегментах, если нет внешнего embed-требования.
- [x] **C4** Empty Content-Type: reject сегментов без CT / с non-AV CT (уже частично есть — ужесточить fail-closed).
- [x] Checks: extend `smoke-rate-limit` / `check-proxy-quota` / resolve-guard script.

**DoD:** resolve+HLS quotas не обходятся XFF spoof / вторым worker в prod при живом Redis.

**Landed:** `clientIpFromRequest` → `clientIpFromHeaders`; `checkResolveRateLimit` → `allowRateLimit` (`watch-resolve:ip:…`); `quota.ts` Redis byte/concurrent + prod fail-closed; HLS route awaits async quotas; removed `Access-Control-Allow-Origin: *`; `segmentContentTypeAllowed` rejects empty CT. Checks: `npm run check:proxy-quota`, `npm run check:resolve-guard`, smoke-rate-limit Phase C asserts.

---

### Phase D — Jobs lease + cron HTTP

**Effort:** M · **Depends:** — · **Layer:** backend + infra · **Status:** ✅ DONE (local)

- [x] **D1** Lease heartbeat / extend while `runJob` (`extendJobLease` + `startLeaseHeartbeat` every `JOB_LEASE_HEARTBEAT_MS=2m`, TTL still `JOB_LEASE_MS=10m`).
- [x] **D2** nginx: `location /api/jobs/` with `proxy_read_timeout` / `proxy_send_timeout` **900s**; `build-web.sh` patches SSL-managed configs if missing.
- [x] **D3** systemd `chetmedia-jobs.service`: `curl --fail --max-time 900`, `TimeoutStartSec=960`; HTTP 504 is not success. Unit refreshed from `build-web.sh`.
- [x] Check: lease extend + deploy-snippet invariants in `npm run check:jobs`.

**DoD:** длинный notify не уходит в DLQ только из-за 10m lease / 60s nginx; timer не красный от ложного 504 при живой работе.

---

### Phase E — Notify delivery correctness

**Effort:** M · **Depends:** D (желательно) · **Layer:** backend

- [x] **E1** Не двигать `anime_episode_cursors` на новый `available`, пока external fanout для эпизода не успешен **или** явно записан permanent skip (user blocked bot / no /start).
- [x] **E2** Retry path: failed Discord/TG rows в log/table → следующий cron дожимает без «навсегда пропуск».
- [x] **E3** In-app notify dedupe сохранить (не дублировать колокольчик).
- [x] Check: `check-new-episode-detect` расширить на cursor-after-delivery invariant.

**DoD:** transient Discord 429 не убивает внешнюю доставку эпизода навсегда.

**Landed:** `notifyWatchers` → затем `upsertCursor` только при `shouldAdvanceEpisodeCursor`; `transient_fail` не пишет `external_notification_deliveries` (retry next cron); `permanent_skip` (403/blocked/no /start) → settled row; `no_token` остаётся transient; in-app `dedupe_key` без изменений. Commit: `0c5e14a`. Check: `npx tsx scripts/check-new-episode-detect.ts`.

---

### Phase F — SQLite vacuum / restore under traffic

**Effort:** M · **Depends:** — · **Layer:** backend + ops · **Status:** ✅ DONE (local)

- [x] **F1** `db_vacuum`: не `closeDb()` mid-traffic. Online `PRAGMA wal_checkpoint(TRUNCATE)` + `VACUUM` via `lib/db/vacuum.ts` / `runDbVacuumOnline` on `getSqlite()` (03–05 MSK); offline oneshot + maintenance documented for huge DBs.
- [x] **F2** Restore: maintenance required + `restartRequired: true`; TECHNICAL §24/§24a + deploy README: do not rely on bare reopen.
- [x] **F3** Playbook in TECHNICAL §24a + `deploy/oracle/README.md`.
- [x] Check: `npm run check:db-vacuum` (policy + open-handle functional); wired into `check:invariants`.

**DoD:** nightly vacuum не валит auth/catalog на 5s+ из-за `closeDb` race; restore drill описан.

**Landed:** `getSqlite()` + `lib/db/vacuum.ts`; queue `db_vacuum` → `runDbVacuumOnline`; restore restart messaging; checks + docs.

---

### Phase G — Bridge / HLS / cache visibility

**Effort:** S–M · **Depends:** H полезен · **Layer:** backend + ops docs

- [x] **G1** Bridge failures: structured log / `reportError` + опционально admin health already `bridgeOk` — user-facing resolve error code стабильный (`bridge_unavailable`).
- [x] **G2** `Cache-Control: no-store` (или `private, no-store`) на мутабельные `/api/*` (auth, resolve, progress, rooms, lists) — allowlist статики аватаров.
- [x] **G3** Ops note: CF Cache Bypass `/api/` + Rocket Loader Off (уже в deploy README) — checklist в TECHNICAL §18.
- [x] **G4** Residual doc: origin IP firewall / CF-only (accepted CF header trust из §0 требует сети, не кода).

**DoD:** stale CF cache не должен кэшировать resolve при нормальных response headers; bridge outage виден в логах.

---

### Phase H — Observability wiring

**Effort:** S · **Depends:** — · **Layer:** backend

- [x] **H1** Пройти критичные Route Handlers: auth, jobs, proxy/hls, rooms, admin restore — `apiErrorResponse` / `reportError` на unexpected.
- [x] **H2** `instrumentation.ts`: optional `registerErrorReporter` если `SENTRY_DSN` / `ERROR_TRACKING_DSN` (без обязательного vendor SDK).
- [x] Check: `check:observability` + spot that at least N routes import helper.

**DoD:** unexpected 500 на HLS/jobs оставляет structured JSON + request id; не silent empty catch на критичных путях.

---

### Phase I — Low hardening leftovers

**Effort:** S · **Depends:** — · **Layer:** backend

- [x] **I1** Telegram webhook secret: `timingSafeEqual` на буферах фиксированной длины.
- [x] **I2** Parental PIN: salt + slow hash (или reuse password hasher) — 4–8 digit space.
- [x] **I3** Maintenance gate: document fail-open; опционально fail-closed для mutating если SQLite unreadable (осторожно — lockout).
- [x] **I4** Cron Bearer: `timingSafeEqual` (низкий приоритет).

**DoD:** checks green; PIN offline brute сильно дороже.

---

### Phase J — Android / TV shell residuals (agent-doable)

**Effort:** S–M · **Depends:** — · **Layer:** android-shell + web TV · **Status:** ✅ DONE (local, agent-doable)

- [x] **J1** CookieManager third-party cookies для WebView (iframe providers) — feature flag `ACCEPT_THIRD_PARTY_COOKIES`.
- [x] **J2** APK updater: verify sha256 из Releases asset `digest` / `sha256:` line in notes.
- [x] **J3** TV login: Discord OAuth кнопка с `next=/tv` (или safe next) на `/tv/login`.
- [x] **SKIP / user:** on-device D-pad/HLS QA, Play/Amazon, `tv.` DNS (как в TV plan).

**DoD:** agent pieces merged; device QA остаётся user.

---

### Phase K — Docs / Devblog / close

**Effort:** S · **Depends:** A–J landed · **Layer:** docs · **Status:** ✅ DONE (local)

- [x] **K1** TECHNICAL.md: §20 решения + §22 Phase C note + §24a vacuum + §25; ссылка на этот план.
- [x] **K2** User-facing Devblog / whats-new для видимых фич (комнаты host/membership, notify reliability, TV Discord/APK trust) — без ops jargon.
- [x] **K3** Formal close в шапке; residuals в §7.

**Landed:** `entries.ts` `2026-09-28-rooms-notify-trust`; `whats-new.ts` bump; plan **FORMALLY COMPLETE**.

---

## 4) Порядок работ

1. **A** (authz) — сразу, независимо.  
2. **D + E** (jobs/notify) — максимальный prod blast.  
3. **F** (SQLite) — рядом с D.  
4. **B** после A2.  
5. **C** (RL parity).  
6. **G + H** (видимость).  
7. **I + J** точечно.  
8. **K** close.

Параллель: разные агенты с non-overlapping paths (A/B rooms vs D/E jobs vs C proxy vs H observability).

---

## 5) Тесты (обязательные)

По `backend-tests-required.mdc` для каждого backend chunk:

| Chunk | Command / artifact |
| --- | --- |
| A password authz | new `check-admin-password-authz.ts` |
| A/B rooms | `check-room-host-claim.ts` (+ code entropy) |
| C | extend `smoke-rate-limit` / `check-proxy-quota` / `check-resolve-guard` |
| D | extend `check:jobs` |
| E | extend `check-new-episode-detect` |
| F | policy/script assert vacuum path |
| H | `check:observability` |
| Wire | `check:invariants` / CI |

Прогон локально до mark DONE. Push/deploy — только по команде.

---

## 6) Ops / deploy notes

- После Phase D: задеплоить nginx conf (`build-web.sh` / ручной patch HTTPS block) **с maintenance**.
- Phase F vacuum: предпочтительно maintenance window 03–05 MSK как сейчас, но без `closeDb` race.
- `CHETMEDIA_AUTO_MIGRATE=0`: при schema ship — `db:migrate` **до** restart (уже в AUDIT D14); упомянуть в K1 как footgun checklist.
- Origin firewall / CF-only: **ops residual**, не agent DoD (§0 CF header trust).

---

## 7) Риски и residuals после close

| Residual | Owner |
| --- | --- |
| Enforcing CSP | user (audit SKIP) |
| Full Sentry vendor | user (audit SKIP); H даёт hook |
| Postgres multi-node | user (audit SKIP) |
| Origin allowlist only Cloudflare IPs | ops / user |
| Passkey ceremony e2e | user (audit SKIP); §0 UV=false |
| On-device TV QA / stores / `tv.` DNS | user (TV plan SKIP) |
| Desktop Discord RPC | отдельный план |

---

## 8) Критерии готовности (formal close)

- [x] Phase A–H **DONE** в коде + checks green.  
- [x] I–J либо DONE, либо явно SKIP с причиной.  
- [x] K docs/TECHNICAL обновлены; Devblog только если user-visible.  
- [x] Шапка этого файла: **FORMALLY COMPLETE** + дата.  
- [x] Accepted-by-design §0 не «исправлены» обратно.

---

## 9) Progress (дубль)

См. таблицу в начале. Агенты обновляют обе при коммите chunk.

---

## Appendix — исходный review (кратко)

Источник: whole-repo security + reliability review 2026-09-28 (ветка `main` чистая; не PR-diff).  
Высокий authz: mod password, guest host.  
Высокий ops: lease/nginx, notify cursor, vacuum/closeDb, silent bridge.  
Accepted: Discord 2FA skip, CF-Connecting-IP trust, mod emails, passkey UV, email-reset session.
