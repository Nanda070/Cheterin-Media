# План: Watch Party sync + найденные баги (2026-10)

Ветка: `fix/watch-party-sync` (worktree `../Cheterin-Media-wp`, от `main` @ a9e208c).
Правила: маленькие коммиты `fix(web): …` / `feat(web): …`, без push/merge/PR до подтверждения.
Ограничение: Pro-план — один этап на одно 5-часовое окно, перед этапом проверять лимит.

Статусы: ⬜ не начато · 🟨 в работе · ✅ готово

---

## Часть 1. Watch Party — этапы

### Этап 1 — сервер ✅
Файлы: `src/lib/db/migrations/005_room_sync.ts` (новый), `src/lib/db/schema.ts`,
`src/app/api/rooms/route.ts`, `src/app/api/rooms/stream/route.ts`, `src/app/api/rooms/mute/route.ts`,
`src/app/api/rooms/social/route.ts`, `src/lib/room/{membership,host-token,mute}.ts`,
`src/lib/room/bus.ts` (новый, in-process EventEmitter), `src/lib/validation/rooms.ts`.

- Миграция 005 (`down` обязателен):
  - `rooms`: `sync_at_ms INTEGER`, `provider TEXT`, `voice TEXT`, `rate REAL DEFAULT 1`,
    `chat_revision INTEGER DEFAULT 0`, `host_seen_at_ms INTEGER`.
  - `room_mutes`: `member_id TEXT`, `user_id TEXT` + индекс `(room_id, member_id)`.
- Состояние: `{slug, episode, provider, voice, playing, positionSec, rate, anchorMs, syncRevision, chatRevision, serverNow}`.
- PATCH: атомарно `UPDATE … SET sync_revision = sync_revision + 1 … RETURNING` (B6), ответ с новой ревизией и `serverNow`;
  `currentTime` ≥ 0 и ≤ 6 ч (B7); позиция ограничена длительностью, если клиент её прислал.
- `chatRevision` растёт на чат / очередь / мьют / реакцию (B1).
- SSE: общий опрос на комнату (`Map code → подписчики`) + рассылка через шину сразу после PATCH;
  опрос БД раз в ~2 с как запасной; `retry:`, `id:` = `syncRevision.chatRevision`, учёт `Last-Event-ID`;
  безопасный `ping`, очистка всего при ошибке `enqueue` / not_found (B2–B4).
- Сообщения: `ORDER BY created_at DESC LIMIT 80` (B2).
- Лимиты: SSE по `memberId` (fallback IP) с большим потолком; переподключение не выбивает (B9).
- `recordPartyHistory` — только при join или не чаще раза в 10 мин (B5).
- Предупреждение в лог, если секреты host/member случайные (B8).
- Права: отправитель чата/реакций = ник из roster по `memberId` (C1, также `social/timecode_chat`);
  мьют по `memberId`/`userId` (C2); `queue_remove` — хост или автор, `queue_add` — по флагу комнаты (C3);
  мьют и `set_roles`/`set_visibility` по host cookie для гостевого хоста (C4).
- Пульс хоста → `host_seen_at_ms` (база для C5).

### Этап 2а — чистая математика ✅
`src/lib/room/sync-math.ts` + `scripts/check-room-sync-math.ts` (подключить в `check:invariants`):
- `expectedPosition(state, serverNowEstimate, duration?)`
- `clockOffset(samples)` — медиана по `serverNow − (t0 + rtt/2)`
- `driftDecision(drift, {buffering})` → `none` (<0.3 с) / `rate` (0.3–3 с, ±5 %, пропорционально) / `seek` (>3 с, затем 3 с без перемоток)
- `acceptSnapshot(rev, lastConfirmedOwnRev)`

### Этап 2б — хук + обычный режим ✅
`src/lib/room/use-room-sync.ts`, `src/components/room-player.tsx`, `src/components/room-view.tsx`, `src/app/room/[code]/page.tsx`.
- Подписка: SSE + backoff, временный опрос, `visibilitychange` → немедленная проверка (A15).
- Гость: применять состояние после `loadedmetadata`/`canplay` и после смены источника (A1, A2);
  проверка раз в 1 с → скорость или перемотка (A6); общая скорость (A7); оверлей «Нажмите, чтобы присоединиться» (A14).
- Хост: события `<video>` play/pause/seeked/ratechange/ended + подавление программных изменений, пульс 5 с (A5);
  не применять remote к себе, кроме первой загрузки (A4); pause при ended (A13).
- UI: play/pause/полноэкранный режим у хоста (D1); у гостя без перемотки, «вернуться к хосту» (D2);
  индикатор синка, задержка, хост онлайн; `rev=` только под `?debug` (D3); `syncRevision` в initialRoom (D4).

### Этап 3 — полноэкранный режим ✅ (A12: без BroadcastChannel — «На всю страницу» открывается в той же вкладке, /room размонтируется)
`src/components/watch-player.tsx`, `src/app/watch/[slug]/[episode]/page.tsx`, эндпоинт источников.
- Тот же хук, удалить старый опрос / `ROOM_DRIFT_SEC` / `lastRoomReportAt` (A2, A4, A5, A7).
- Гостям отключить автопропуски, auto-next, ended-карточку (A10); стартовые перемотки `?t=`, resume, onVisibility (A11).
- iframe-источник → явное предупреждение (A16); cinemaMode гостя локальный (A18).
- Источник закреплён хостом (provider + озвучка), качество локально, fallback с предупреждением (A8).
- Смена серии: хост → PATCH `{episode, currentTime:0}`; гости переходят по URL / получают новые источники (A9).
- Редиректы переносят `room` и `t` (A17); «На всю страницу» в той же вкладке + BroadcastChannel (A12).
- Проверить `/tv` (использует `watch-player` с `pathPrefix`).

### Этап 4 — хост офлайн и передача прав 🟨 (C5: «хост офлайн» по `host_seen_at_ms` + права ко-хоста на сервере через `rolesJson`; UI назначения ко-хоста не сделан)
C5: «хост офлайн» по `host_seen_at_ms`; передача прав / ко-хост через `rolesJson`.

### Этап 5 — проверки и публикация 🟨 (typecheck/lint/invariants/migrations/smoke зелёные; API-e2e `e2e/watch-party-sync.spec.ts` прогнан; двухвкладочный <video> e2e и ручной браузерный проход не выполнены — нет потока; devblog/whats-new не тронуты по правилам сессии)
- `npm run typecheck`, `lint`, `check:invariants`, `check:migrations`, `smoke`.
- e2e `e2e/watch-party-sync.spec.ts`: два контекста (play/pause/seek, поздний вход ±1 с, смена качества, смена серии, чат без play).
- Ручная проверка на `npm run dev`: /room ↔ /watch в смешанных комбинациях, троттлинг, фоновая вкладка, перезагрузка хоста, автоплей.
- Обновить devblog (`src/lib/changelog/entries.ts`) и «Что нового» (`src/lib/whats-new.ts`).
- Итоговый отчёт по A1–A18, B1–B9, C1–C5, D1–D4.

---

## Часть 2. Другие найденные баги (вне Watch Party)

Найдены быстрым сканом кода (grep по шаблонам), не воспроизведены руками. Приоритет: 🔴 высокий · 🟠 средний · 🟡 низкий.

| # | Где | Проблема | Приоритет |
|---|-----|----------|-----------|
| X1 | `src/app/api/drops/[publicId]/lobby/route.ts` POST | Ник отправителя берётся из `body.sender` — гость может писать от имени любого (как C1). | 🔴 |
| X2 | там же, `vote` | Ключ голоса гостя = `guest:<ник>` → меняя `sender`, гость голосует сколько угодно. Нужен подписанный guest id / cookie. | 🔴 |
| X3 | там же | Нет rate limit на чат/голоса лобби и нет Zod (`req.json()` вручную). | 🟠 |
| X4 | там же, GET | Сообщения читаются целиком и режутся `.slice(-60)` в JS — нужен `ORDER BY DESC LIMIT 60`. | 🟡 |
| X5 ✅ | `rooms.visibility` (`friends` / `followers`) | Значение сохраняется (`social/set_visibility`), но нигде не проверяется: комната «для друзей» открыта всем по коду. | 🟠 |
| X6 ✅ | `src/app/api/rooms/social/route.ts` `timecode_chat` | `body.sender` приоритетнее ника из токена — подмена ника (войдёт в C1). | 🔴 |
| X7 ✅ | `social` `set_roles` / `set_visibility` | Только для залогиненного хоста; гостевой хост не может (войдёт в C4). | 🟡 |
| X8 | POST без rate limit: `comments`, `threads` (+`bulk`, `upload`, `[publicId]`), `reactions`, `support/tickets`, `ratings` (+`import-csv`), `collections`, `follows`, `friends`, `drops`, `vibe/create`, `vibe/[code]` | Залогиненный (или гость, где разрешено) может заспамить. Нужен общий helper лимита на запись. | 🟠 |
| X9 | `req.json()` без Zod: `account/delete`, `categories`, `collections`, `comments/report`, `drops`, `follows`, `friends`, `guest/merge`, `list-preferences`, `mega`, `notifications`, `player/bookmarks`, `auth/*` | Нет единой валидации — риск 500 на кривом теле и неограниченных строк. Расширить `check-rooms-imports-zod` до общего чек-скрипта. | 🟡 |
| X10 | `.all()` + сортировка в JS: `categories`, `lists`, `progress`, `u/[username]` (страница), `personal-recommendations` | Полное чтение таблиц пользователя на каждый запрос; при росте данных медленно. Перенести `ORDER BY`/`LIMIT` в SQL. | 🟡 |
| X11 ✅ | `/tv/[slug]` и `/tv/[slug]/[episode]` | `permanentRedirect` теряет query (как A17) — проверить, передаётся ли `room` в TV. | 🟡 |

Предлагаемый порядок: X1, X2, X6 — сразу после этапа 1 (тот же паттерн, что C1); X3–X5, X8 — отдельной веткой
`fix/write-rate-limits`; X9–X11 — по остаточному принципу.
