# ChetMedia

Аниме-сайт и плеер. Локальная разработка на Windows.

Стек: Next.js · SQLite · **anicli-api → AniLibria HLS** (Kodik нет).

## Запуск (два процесса)

### 1) anicli bridge

```powershell
cd C:\Users\adnan\Documents\Coding\ChetMedia\services\anicli
pip install -r requirements.txt
python server.py
```

`http://127.0.0.1:5055`

### 2) сайт

```powershell
cd C:\Users\adnan\Documents\Coding\ChetMedia\apps\web
copy .env.example .env.local
npm install
npm run dev
```

`http://127.0.0.1:3000`

Проверка: `python scripts/smoke.py`

## Что работает

- Каталог / топ / поиск / расписание / главная — AniLibria
- Плеер hls.js: качество, Skip OP/ED, hotkeys, прогресс
- Аккаунт: email + username + password, forgot/reset password
- Списки, merge гостевого прогресса
- Комменты, оценки, друзья
- Watch Party (комнаты + чат)
- Discord OAuth (нужны `DISCORD_CLIENT_*` в `.env.local`)
- Legal pages

## Video fallback (when AniLibria has no episodes/HLS)

Primary stays AniLibria. On miss, the bridge tries direct file streams (ad-skip in our player):

1. **Alloha** — needs `ALLOHA_TOKEN` (+ optional `ALLOHA_SECRET_TOKEN` for direct HLS). Uses `api.apbugall.org` by default.
2. **Collaps** — needs `COLLAPS_TOKEN`
3. **Kodik** — reserve; needs `KODIK_TOKEN` (stream extract when possible; sandboxed iframe last)

Put tokens only in `apps/web/.env.local` (gitignored). The bridge loads that file on start — never commit real tokens.

Unified catalog browse merges AniLibria + Alloha (`list=anime` dump when token set) + Kodik. Without `ALLOHA_TOKEN`, Alloha browse is skipped and `/health` / catalog meta report `missing ALLOHA_TOKEN`.

```powershell
cd C:\Users\adnan\Documents\Coding\ChetMedia\services\anicli
python server.py
```

`/health` reports which fallbacks have tokens present (booleans only). Catalog stays AniLibria-first.

## Деплой

Позже на Oracle — сначала убедись, что локально всё ок.
