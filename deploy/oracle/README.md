# ChetMedia → Oracle Cloud (Ubuntu 24.04)

Деплой Next.js + Python anicli bridge + Node hanime bridge + SQLite + nginx на одну VM.  
Публично только **80/443 → Next (:3000)**. Bridge **:5055** и hanime **:5060** только localhost.

## VM

| Вариант | Shape | Примечание |
|--------|--------|------------|
| Рекомендуемо | **VM.Standard.E3.Flex** ~1 OCPU / **16 GB** RAM | AMD, комфортно для Next build + HLS proxy |
| Free tier | **VM.Standard.A1.Flex** (Ampere) | Бесплатный лимит OCI; Node/native (`better-sqlite3`) ок на arm64 |

OS image: **Canonical Ubuntu 24.04**. Disk ≥ 50 GB. Assign public IP.

### Сеть (обязательно оба слоя)

1. **OCI** VCN → Security List / NSG: ingress **22, 80, 443** (TCP) from `0.0.0.0/0` (или свой IP для 22).
2. **ufw** на VM: `OpenSSH` + `Nginx Full` (скрипт делает это).

Не открывать **3000**, **5055** и **5060** наружу.

Hanime bridge (`chetmedia-hanime`): optional extra for `/hentai`. Cloudflare may block handshake from the VM — then `/hentai` is AniLibria 18+ only (same HLS pipeline as anime, adult-gated). Metadata from the guest API can still load.

Память 16 GB — нормально; swap опционален (`fallocate`/`mkswap` 2–4G при thrashing на A1 с меньшей RAM).
Пересборка web — только это: `sudo bash ~/Cheterin-Media/deploy/oracle/build-web.sh` (см. §8).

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
- `HANIME_API_URL=http://127.0.0.1:5060` (18+ `/hentai`; отдельно от жанра AniLibria «Хентай»)
  - **runtime** server env (не `NEXT_PUBLIC_*`). systemd `chetmedia-web.service` грузит
    `EnvironmentFile=-$APP_ROOT/apps/web/.env.local` (префикс `-` = missing file silently ignored)
  - путь должен совпадать с реальным checkout (`/opt/chetmedia` **или**
    `/home/ubuntu/Cheterin-Media`, …). Проверка: `systemctl show chetmedia-web -p EnvironmentFiles`
  - после правки: `sudo systemctl restart chetmedia-web`
  - без кавычек вокруг URL (`HANIME_API_URL=http://…`, не `"http://…"`)
  - Next SSR ходит в bridge через `node:http` (не undici `fetch`) для loopback
- `SITE_URL=https://chetmedia.com`
- `DISCORD_REDIRECT_URI=https://chetmedia.com/api/auth/discord/callback`
- SMTP / Discord / Kodik (и пр.) — **только плейсхолдеры в репо**, реальные секреты только на VM

Bridge читает тот же `apps/web/.env.local` (`env_loader.py`).

SQLite: `DATABASE_URL=file:./data/chetmedia.db` → `/opt/chetmedia/apps/web/data/`. Бэкапь этот каталог.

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

# Hanime 18+ bridge (optional but needed for /hentai)
cd /opt/chetmedia/services/hanime
npm ci || npm install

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
sudo systemctl enable --now chetmedia-bridge chetmedia-hanime chetmedia-web
```

Проверка локально на VM:

```bash
curl -sS http://127.0.0.1:5055/health
curl -sS http://127.0.0.1:5060/health
curl -sS 'http://127.0.0.1:5060/trending/week/0' | head -c 200
curl -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3000/
```

### Hanime bridge debug (`/hentai` пустой / soft message)

**Root cause note:** undici/`fetch` forbids port **5060** (SIP) → opaque
`fetch failed` / `bad port` while `curl http://127.0.0.1:5060/health` still works.
The web app must talk to the bridge via `node:http` (`localhostRequest` in
`apps/web/src/lib/hanime/client.ts`), not global `fetch`.

```bash
# Bridge up?
curl -sS http://127.0.0.1:5060/health
curl -sS 'http://127.0.0.1:5060/trending/week/0' | head -c 400
curl -sS http://127.0.0.1:5060/tags | head -c 200

sudo systemctl status chetmedia-hanime chetmedia-web --no-pager
# EnvironmentFile must match real APP_ROOT (not stale /opt/chetmedia if code is elsewhere):
sudo systemctl show chetmedia-web -p EnvironmentFiles
# Confirm HANIME_API_URL reached the Node process (no quotes around URL):
sudo systemctl show chetmedia-web -p Environment | tr ' ' '\n' | grep HANIME

# After code/.env.local change:
sudo systemctl restart chetmedia-hanime chetmedia-web
sudo journalctl -u chetmedia-web -u chetmedia-hanime -n 80 --no-pager
```

If units still point at `/opt/chetmedia` but the app lives under
`/home/ubuntu/Cheterin-Media`:

```bash
sudo sed -i 's|/opt/chetmedia|/home/ubuntu/Cheterin-Media|g' \
  /etc/systemd/system/chetmedia-web.service \
  /etc/systemd/system/chetmedia-hanime.service \
  /etc/systemd/system/chetmedia-bridge.service
sudo systemctl daemon-reload
sudo systemctl restart chetmedia-hanime chetmedia-web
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
sudo systemctl status chetmedia-web chetmedia-bridge chetmedia-hanime nginx
sudo journalctl -u chetmedia-web -u chetmedia-bridge -u chetmedia-hanime -f
```

### Rebuild web (`build-web.sh`)

**Только это** (из любой директории, без `cd` / `APP_ROOT=` / флагов):

```bash
sudo bash ~/Cheterin-Media/deploy/oracle/build-web.sh
```

(или `~/Cheterin-Media/deploy/oracle/build-web.sh` — скрипт сам сделает `sudo`.)

Pipeline внутри: `git pull` (как deploy user) → stop web/bridge/hanime → `rm -rf apps/web/.next/cache` → `npm run build` → verify `.next/BUILD_ID` → restart all three → `systemctl status … --no-pager` → copy nginx conf → `nginx -t` + reload.

`APP_ROOT` = git root of this script (no env vars). On build failure: services stay stopped, prints `journalctl -u chetmedia-web -n 30 --no-pager`, exit 1.

Nginx copy can wipe certbot SSL — script warns; re-run `certbot --nginx` if HTTPS breaks.

On ~1GB RAM, add swap and/or `NODE_OPTIONS=--max-old-space-size=2048` / `npm run build:low-ram` if plain build OOMs. Fonts are self-hosted (`src/fonts`) so build does not hit Google Fonts.

Админ локально: `npm run create-admin` из `apps/web` (под user `chetmedia`, с тем же env).

### Shorts auto-crawl (МСК)

Расписание (час/минута МСК) задаётся в **/admin/shorts**. На VM нужен тик cron:

1. В `.env.local` задай `YOUTUBE_API_KEY` и `CRON_SECRET`.
2. Включи timer:

```bash
sudo cp /opt/chetmedia/deploy/oracle/systemd/chetmedia-shorts-cron.* /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now chetmedia-shorts-cron.timer
```

Или crontab (каждую минуту / каждые 15 мин):

```bash
curl -fsS -H "Authorization: Bearer $CRON_SECRET" http://127.0.0.1:3000/api/shorts/cron
```

Тик чистит ролики старше 24 часов и, если по расписанию МСК пора и сегодня ещё не собирали — запускает crawl.

---

## Архитектура

```
Internet → OCI SL/NSG → ufw → nginx :80/:443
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
| `deploy/oracle/systemd/chetmedia-shorts-cron.service` | curl tick → `/api/shorts/cron` |
| `deploy/oracle/systemd/chetmedia-shorts-cron.timer` | каждые 5 мин |
| `deploy/oracle/nginx/chetmedia.conf` | reverse proxy + HLS timeouts |
| `deploy/oracle/nginx/websocket-map.conf` | `$connection_upgrade` map |
