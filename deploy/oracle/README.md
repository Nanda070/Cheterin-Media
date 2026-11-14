# ChetMedia production deploy kit

> **Cloud (current):** production runs on **AWS** (`16.16.78.165`).  
> Path `deploy/oracle/` is **historical** (former Oracle/OCI playbook). Use these scripts for layout/systemd/nginx/build on the live VM — do **not** treat Oracle as the current cloud provider.  
> Authoritative product/architecture doc: [`docs/TECHNICAL.md`](../../docs/TECHNICAL.md).

Деплой Next.js + Python anicli bridge + SQLite + nginx на одну VM.  
Публично только **80/443 → Next (:3000)**. Bridge **:5055** только localhost.

## VM

| Вариант | Shape | Примечание |
|--------|--------|------------|
| Current prod | AWS VM (see `docs/TECHNICAL.md`) | Live: `16.16.78.165`, Ubuntu, nginx + systemd |
| Legacy OCI notes | E3.Flex / A1.Flex | Оставлены как ориентир по RAM/CPU для bootstrap; **не** текущий хостинг |

OS image: **Canonical Ubuntu 24.04**. Disk ≥ 50 GB. Assign public IP.

### Сеть (обязательно оба слоя)

1. Cloud security group / firewall: ingress **22, 80, 443** (TCP) from `0.0.0.0/0` (или свой IP для 22).
2. **ufw** на VM: `OpenSSH` + `Nginx Full` (скрипт делает это).

Не открывать **3000** и **5055** наружу.

Память 16 GB — нормально; swap опционален при thrashing на меньшей RAM.
Пересборка web — только это: `sudo bash $APP_ROOT/deploy/oracle/build-web.sh` (см. §8).

---

## 1) Создать instance

Console → Compute → Instances → Create:
- Ubuntu 24.04, E3.Flex (1 OCPU / 16 GB) или A1.Flex
- SSH key (сохрани `.pem` / pubkey)
- Public IPv4

DNS: A-запись `chetmedia.com` (+ `www`) → public IP.

```bash
ssh -i ~/.ssh/your-key ubuntu@YOUR_PUBLIC_IP
```

---

## 2) Код на сервер

`APP_ROOT` — реальный checkout на VM. Шаблон unit-файлов использует `/opt/chetmedia`;
`setup.sh` подставит твой путь. Если код лежит в `/home/ubuntu/Cheterin-Media`:

```bash
export APP_ROOT=/home/ubuntu/Cheterin-Media
export CHETMEDIA_USER=ubuntu   # или отдельный system user
sudo -E bash deploy/oracle/setup.sh
```

Стандартный вариант `/opt/chetmedia`:

```bash
sudo mkdir -p /opt/chetmedia
sudo chown ubuntu:ubuntu /opt/chetmedia
# вариант A: git
git clone <YOUR_REPO_URL> /opt/chetmedia
# вариант B: rsync/scp с машины разработки
```

Файлы этого кита: `deploy/oracle/`.

---

## 3) Быстрый путь — `setup.sh`

```bash
# If APP_ROOT is /home/ubuntu/Cheterin-Media:
cd /home/ubuntu/Cheterin-Media
sudo APP_ROOT=/home/ubuntu/Cheterin-Media CHETMEDIA_USER=ubuntu bash deploy/oracle/setup.sh

# Or default /opt/chetmedia:
cd /opt/chetmedia
sudo bash deploy/oracle/setup.sh
```

Ставит: apt deps, Node **22** (NodeSource), nginx, ufw, user `chetmedia`, venv bridge, `npm ci && build`, systemd, nginx site.

**nvm (альтернатива Node):**  
`curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash` → `nvm install 22` — тогда поправь `ExecStart` в unit на полный путь `$(which npm)`.

---

## 4) Env

```bash
sudo -u chetmedia cp /opt/chetmedia/deploy/oracle/.env.production.example \
  /opt/chetmedia/apps/web/.env.local
sudo -u chetmedia nano /opt/chetmedia/apps/web/.env.local
sudo chmod 600 /opt/chetmedia/apps/web/.env.local
```

Ключевые значения:

- `ANICLI_API_URL=http://127.0.0.1:5055`
  - **runtime** server env (не `NEXT_PUBLIC_*`). systemd `chetmedia-web.service` грузит
    `EnvironmentFile=-$APP_ROOT/apps/web/.env.local` (префикс `-` = missing file silently ignored)
  - путь должен совпадать с реальным checkout (`/opt/chetmedia` **или**
    `/home/ubuntu/Cheterin-Media`, …). Проверка: `systemctl show chetmedia-web -p EnvironmentFiles`
  - после правки: `sudo systemctl restart chetmedia-web`
- `SITE_URL=https://chetmedia.com`
- `DISCORD_REDIRECT_URI=https://chetmedia.com/api/auth/discord/callback`
- `REDIS_URL=redis://127.0.0.1:6379` — **required in production** for shared auth/HLS/OTP rate limits (D12). Without it the site still boots, but limits **fail-closed** (deny). Prefer local `redis-server` on `127.0.0.1` (do not open 6379 publicly). See `docs/TECHNICAL.md` §22.
- SMTP / Discord / Kodik (и пр.) — **только плейсхолдеры в репо**, реальные секреты только на VM

Bridge читает тот же `apps/web/.env.local` (`env_loader.py`).

SQLite: `DATABASE_URL=file:./data/chetmedia.db` → `/opt/chetmedia/apps/web/data/`.

### Pre-deploy DB backup (D14)

`deploy/oracle/build-web.sh` copies `data/chetmedia.db` → `chetmedia.db.bak.pre-migrate.<timestamp>` (plus `-wal`/`-shm` if present) **while services are stopped**, then runs `npm run db:migrate` before restart. After a successful migrate it prunes older `.bak.pre-migrate.*` sets, keeping the newest 3 (override with `KEEP_PREMIGRATE_BACKUPS=N`); a failed migrate keeps them all.

Manual (if not using build-web.sh):

```bash
cd /opt/chetmedia/apps/web
# services stopped first
cp -a data/chetmedia.db "data/chetmedia.db.bak.pre-migrate.$(date +%Y%m%d%H%M%S)"
npm run db:migrate
npm run db:migrate:status   # optional
```

Rollback schema surprise: restore the `.bak.pre-migrate.*` file onto `chetmedia.db` (and companions), then restart. Prefer admin `/api/admin/db/backup` for routine downloads; pre-migrate copy is the deploy safety net.

Optional: after migrate is green in prod, set `CHETMEDIA_AUTO_MIGRATE=0` in `.env.local` so worker/app start refuses pending DDL (must run `db:migrate` on each schema ship). Default unset/`1` still auto-applies pending migrations on `getDb()` so existing deploys do not break.

### SQLite vacuum / restore (Phase F)

**Nightly vacuum** (job `db_vacuum`, 03–05 MSK): online `wal_checkpoint(TRUNCATE)` + `VACUUM` on the process DB singleton — **does not** `closeDb()`. See `docs/TECHNICAL.md` §24a.

**Admin restore** (`POST /api/admin/db/restore`):

1. Enable maintenance first (required by the API).
2. Upload with `x-restore-confirm: yes-restore-db`.
3. After `ok` / `restartRequired: true`: **`sudo systemctl restart chetmedia-web`** — do not leave the site on a bare in-process reopen.
4. QA, then disable maintenance.

**Offline vacuum** (optional, large DB): maintenance on → stop web → `sqlite3 … 'PRAGMA wal_checkpoint(TRUNCATE); VACUUM;'` → start web → QA → maintenance off.

---

## 5) Ручной запуск (если без setup.sh)

```bash
# Node 22
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs build-essential python3-venv nginx

# Bridge
cd /opt/chetmedia/services/anicli
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt

# Web
cd /opt/chetmedia/apps/web
npm ci && npm run build

sudo cp deploy/oracle/systemd/*.service /etc/systemd/system/
sudo cp deploy/oracle/nginx/websocket-map.conf /etc/nginx/conf.d/
sudo cp deploy/oracle/nginx/chetmedia.conf /etc/nginx/sites-available/
sudo ln -sfn /etc/nginx/sites-available/chetmedia.conf /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
sudo systemctl daemon-reload
sudo systemctl enable --now chetmedia-bridge chetmedia-web
```

Проверка локально на VM:

```bash
curl -sS http://127.0.0.1:5055/health
curl -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3000/
```

---

## 6) TLS (certbot)

После DNS:

```bash
sudo apt-get install -y certbot python3-certbot-nginx
sudo certbot --nginx -d chetmedia.com -d www.chetmedia.com
```

Автообновление: `certbot.timer` (обычно уже enabled).

### Cloudflare (когда NS на CF, Proxy orange)

Плеер тянет AniLibria/Kodik HLS через same-origin `/api/proxy/hls` (браузер → CF → origin → CDN). Alloha iframe проксировать нельзя — это запасной вариант.

App quotas (поверх nginx timeouts): per-IP byte budget + concurrent streams + structured `[proxy]` logs — см. `apps/web/src/lib/proxy/quota.ts`.

**nginx body size:** server default `client_max_body_size 10m` (avatars/threads). Large SQLite restore only under `location /api/admin/db/restore { client_max_body_size 200m; }`. `build-web.sh` patches SSL-managed site configs that still have a server-wide 200m.

**SQLite vacuum / restore (Phase F):** nightly `db_vacuum` runs online on the web/jobs process singleton (`wal_checkpoint(TRUNCATE)` + `VACUUM`) — it must **not** `closeDb()` under traffic. After admin DB restore: keep maintenance on → restart `chetmedia-web` (`restartRequired`) → QA → disable maintenance. Huge-DB offline vacuum: maintenance on → stop web → `sqlite3 "$DB" 'VACUUM;'` → start → maintenance off.

В дашборде CF обязательно:

| Раздел | Настройка |
|--------|-----------|
| **DNS** | `@` и `www` — **Proxied** (оранжевое облако) → origin `16.16.78.165` |
| **SSL/TLS** | **Full** или **Full (strict)** (на origin уже Let's Encrypt). Не Flexible. |
| **Speed → Optimization** | **Rocket Loader = Off** (ломает hls.js) |
| **Caching → Cache Rules** | Bypass cache for URI Path starts with `/api/` (или хотя бы `/api/proxy/`) |
| **Network** | WebSockets **On** (комнаты / live) |

Проверка с origin:

```bash
# playlist + rewritten segments
curl -sS -D- -o /tmp/p.m3u8 \
  "https://chetmedia.com/api/proxy/hls?url=$(python3 -c 'import urllib.parse;print(urllib.parse.quote("https://cache.libria.fun/videos/media/ts/9500/1/720/x.m3u8",safe=""))')" \
  | head
# ожидаем: HTTP/2 200, cf-cache-status: DYNAMIC|BYPASS, Cache-Control: no-store
```

---

## 7) Discord (prod)

[Discord Developer Portal](https://discord.com/developers/applications) → OAuth2 → Redirects:

```
https://chetmedia.com/api/auth/discord/callback
```

Совпадает с `DISCORD_REDIRECT_URI` в `.env.local`. Убери/не используй localhost redirect в проде.

Также обязательно:

```
SITE_URL=https://chetmedia.com
```

Post-login redirects (`/settings`, `/`) строятся из `SITE_URL`, не из `req.url` (иначе за nginx → `127.0.0.1:3000` уезжает на localhost).

---

## 8) Ops

```bash
sudo systemctl status chetmedia-web chetmedia-bridge nginx
sudo journalctl -u chetmedia-web -u chetmedia-bridge -f
```

### Rebuild web (`build-web.sh`)

**Только это** (из любой директории, без `cd` / `APP_ROOT=` / флагов):

```bash
sudo bash ~/Cheterin-Media/deploy/oracle/build-web.sh
```

(или `~/Cheterin-Media/deploy/oracle/build-web.sh` — скрипт сам сделает `sudo`.)

Pipeline внутри: `git pull` (как deploy user) → stop web/bridge → `rm -rf apps/web/.next/cache` → `npm run build` → verify `.next/BUILD_ID` → restart → `systemctl status … --no-pager` → copy nginx conf → `nginx -t` + reload.

`APP_ROOT` = git root of this script (no env vars). On build failure: services stay stopped, prints `journalctl -u chetmedia-web -n 30 --no-pager`, exit 1.

Nginx copy can wipe certbot SSL — script warns; re-run `certbot --nginx` if HTTPS breaks.

On ~1GB RAM, add swap and/or `NODE_OPTIONS=--max-old-space-size=2048` / `npm run build:low-ram` if plain build OOMs. Fonts are self-hosted (`src/fonts`) so build does not hit Google Fonts.

Админ локально: `npm run create-admin` из `apps/web` (под user `chetmedia`, с тем же env).

---

## Архитектура

```
Internet → Cloudflare (orange) → AWS VM ufw → nginx :80/:443
                                            └─→ 127.0.0.1:3000  Next (SQLite)
                                                      └─→ 127.0.0.1:5055  anicli bridge
```

Файлы кита:

| Path | Role |
|------|------|
| `deploy/oracle/README.md` | этот гайд |
| `deploy/oracle/setup.sh` | bootstrap |
| `deploy/oracle/build-web.sh` | git pull → stop → clear Next cache → build → restart → nginx reload |
| `deploy/oracle/.env.production.example` | шаблон секретов |
| `deploy/oracle/systemd/chetmedia-web.service` | `next start` :3000 |
| `deploy/oracle/systemd/chetmedia-bridge.service` | `server.py` :5055 |
| `deploy/oracle/nginx/chetmedia.conf` | reverse proxy + HLS timeouts |
| `deploy/oracle/nginx/websocket-map.conf` | `$connection_upgrade` map |
