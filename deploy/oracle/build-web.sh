#!/usr/bin/env bash
# Production rebuild (self-contained — no env vars needed):
#   git pull → stop → clear Next cache → npm run build → restart → nginx
#
# Only command you need (from anywhere):
#   sudo bash ~/Cheterin-Media/deploy/oracle/build-web.sh
# Or (chmod +x once): ~/Cheterin-Media/deploy/oracle/build-web.sh
set -euo pipefail

# Absolute path to this script (works when invoked via bash / path / symlink).
SOURCE="${BASH_SOURCE[0]}"
while [[ -L "$SOURCE" ]]; do
  DIR="$(cd "$(dirname "$SOURCE")" && pwd)"
  SOURCE="$(readlink "$SOURCE")"
  [[ "$SOURCE" != /* ]] && SOURCE="$DIR/$SOURCE"
done
SCRIPT_PATH="$(cd "$(dirname "$SOURCE")" && pwd)/$(basename "$SOURCE")"

# Re-exec as root so the user can type the script alone (no sudo prefix required).
if [[ "$(id -u)" -ne 0 ]]; then
  exec sudo bash "$SCRIPT_PATH" "$@"
fi

# Repo root = two levels up from deploy/oracle/build-web.sh
APP_ROOT="$(cd "$(dirname "$SCRIPT_PATH")/../.." && pwd)"

# Deploy/build user: SUDO_USER when invoked via sudo, else owner of APP_ROOT, else ubuntu/chetmedia.
APP_USER="${CHETMEDIA_USER:-}"
if [[ -z "$APP_USER" ]]; then
  if [[ -n "${SUDO_USER:-}" && "${SUDO_USER}" != "root" ]] && id "$SUDO_USER" &>/dev/null; then
    APP_USER="$SUDO_USER"
  elif [[ -d "$APP_ROOT" ]]; then
    APP_USER="$(stat -c '%U' "$APP_ROOT" 2>/dev/null || true)"
  fi
fi
if [[ -z "${APP_USER:-}" || "$APP_USER" == "root" ]]; then
  if id ubuntu &>/dev/null; then
    APP_USER="ubuntu"
  elif id chetmedia &>/dev/null; then
    APP_USER="chetmedia"
  else
    echo "No deploy user found (expected ubuntu/chetmedia or SUDO_USER)." >&2
    exit 1
  fi
fi

WEB_DIR="$APP_ROOT/apps/web"
NGINX_SRC="$APP_ROOT/deploy/oracle/nginx/chetmedia.conf"
NGINX_DST="/etc/nginx/sites-available/chetmedia.conf"
SERVICES=(chetmedia-web chetmedia-bridge chetmedia-discord-presence)

run_as_app() {
  sudo -u "$APP_USER" bash -c "$1"
}

if [[ ! -d "$APP_ROOT/.git" ]]; then
  echo "Missing git repo at $APP_ROOT (derived from script path)." >&2
  exit 1
fi
if [[ ! -d "$WEB_DIR" ]]; then
  echo "Missing $WEB_DIR (derived from script path)." >&2
  exit 1
fi

echo "==> APP_ROOT=$APP_ROOT APP_USER=$APP_USER"

echo "==> git pull"
run_as_app "set -euo pipefail; cd '$APP_ROOT' && git pull"

echo "==> stop leftover hanime unit if present"
systemctl disable --now chetmedia-hanime 2>/dev/null || true
rm -f /etc/systemd/system/chetmedia-hanime.service
systemctl daemon-reload || true

echo "==> stop ${SERVICES[*]}"
systemctl stop "${SERVICES[@]}" || true

echo "==> clean Next cache ($WEB_DIR/.next/cache)"
rm -rf "$WEB_DIR/.next/cache"

echo "==> npm ci (lockfile deps)"
set +e
run_as_app "set -euo pipefail; cd '$WEB_DIR' && npm ci"
NPM_RC=$?
set -e
if [[ $NPM_RC -ne 0 ]]; then
  echo "npm ci failed (exit=$NPM_RC) — services left stopped." >&2
  exit 1
fi

# D14: pre-migrate SQLite backup + migrate BEFORE build.
# Next prerender opens getDb(); pending migrations fail the build when AUTO_MIGRATE is off.
DB_FILE="$WEB_DIR/data/chetmedia.db"
if [[ -f "$DB_FILE" ]]; then
  ts="$(date +%Y%m%d%H%M%S)"
  BAK="$DB_FILE.bak.pre-migrate.$ts"
  echo "==> pre-migrate SQLite backup → $BAK"
  cp -a "$DB_FILE" "$BAK"
  # Companion WAL/SHM if present (safe when web is stopped).
  [[ -f "${DB_FILE}-wal" ]] && cp -a "${DB_FILE}-wal" "${BAK}-wal" || true
  [[ -f "${DB_FILE}-shm" ]] && cp -a "${DB_FILE}-shm" "${BAK}-shm" || true
else
  echo "==> pre-migrate SQLite backup — skip (no $DB_FILE yet)"
fi

echo "==> db:migrate (versioned schema)"
set +e
run_as_app "set -euo pipefail; cd '$WEB_DIR' && npm run db:migrate"
MIG_RC=$?
set -e
if [[ $MIG_RC -ne 0 ]]; then
  echo "db:migrate failed (exit=$MIG_RC) — services left stopped. Restore from *.bak.pre-migrate.* if needed." >&2
  exit 1
fi

# Prune old pre-migrate backups only after a successful migrate (a failed one
# keeps every snapshot for rollback). Keeps the newest N sets (+ -wal/-shm).
KEEP_PREMIGRATE_BACKUPS="${KEEP_PREMIGRATE_BACKUPS:-3}"
prune_premigrate_backups() {
  local keep="$1" dir base f name sets=()
  if ! [[ "$keep" =~ ^[0-9]+$ ]] || (( keep < 1 )); then
    echo "==> prune backups — skip (bad KEEP_PREMIGRATE_BACKUPS=$keep)"
    return 0
  fi
  dir="$(dirname "$DB_FILE")"
  base="$(basename "$DB_FILE").bak.pre-migrate."
  # Glob expands in lexical order = chronological for YYYYMMDDHHMMSS stamps.
  for f in "$dir/$base"*; do
    name="${f##*/}"
    [[ -f "$f" && "${name#"$base"}" =~ ^[0-9]{14}$ ]] && sets+=("$name")
  done
  local n=${#sets[@]}
  if (( n <= keep )); then
    echo "==> prune backups — $n set(s), keep $keep, nothing to delete"
    return 0
  fi
  echo "==> prune backups — $n set(s), keeping newest $keep"
  for name in "${sets[@]:0:n-keep}"; do
    rm -f -- "$dir/$name" "$dir/$name-wal" "$dir/$name-shm"
    echo "    removed $name"
  done
}
prune_premigrate_backups "$KEEP_PREMIGRATE_BACKUPS"

echo "==> build (npm run build)"
set +e
run_as_app "set -euo pipefail; cd '$WEB_DIR' && npm run build"
BUILD_RC=$?
set -e

BUILD_ID="$WEB_DIR/.next/BUILD_ID"
if [[ $BUILD_RC -ne 0 || ! -f "$BUILD_ID" ]]; then
  echo "Build failed (exit=$BUILD_RC) or missing $BUILD_ID — services left stopped." >&2
  echo "==> journalctl -u chetmedia-web -n 30 --no-pager"
  journalctl -u chetmedia-web -n 30 --no-pager || true
  exit 1
fi
echo "==> ok BUILD_ID=$(cat "$BUILD_ID")"

echo "==> restart ${SERVICES[*]}"
systemctl restart "${SERVICES[@]}"

echo "==> status"
systemctl status chetmedia-web chetmedia-bridge chetmedia-discord-presence --no-pager || true

echo "==> nginx site"
if [[ ! -f "$NGINX_SRC" ]]; then
  echo "Missing $NGINX_SRC — skip nginx update." >&2
elif [[ -f "$NGINX_DST" ]] && grep -q "ssl_certificate" "$NGINX_DST"; then
  # Never overwrite certbot-managed SSL blocks with the HTTP-only repo template.
  ts="$(date +%Y%m%d%H%M%S)"
  cp "$NGINX_DST" "${NGINX_DST}.bak.${ts}"
  if grep -q "location /api/proxy/hls" "$NGINX_DST"; then
    echo "Patching HLS location → /api/proxy/ (SSL config preserved)"
    sed -i 's|location /api/proxy/hls {|location /api/proxy/ {|' "$NGINX_DST"
  fi
  # Jobs cron: long proxy_read_timeout (default / is 60s). Insert if missing (SSL preserved).
  if ! grep -qE 'location[[:space:]]+/api/jobs/' "$NGINX_DST"; then
    echo "Patching /api/jobs/ location (900s timeout; SSL preserved)"
    awk '
      /location \/api\/rooms\/stream/ && !ins {
        # defer insert until after the rooms/stream block closes — fall through
      }
      { print }
      /location \/api\/rooms\/stream/ { in_rooms=1 }
      in_rooms && /^[[:space:]]*}/ {
        print ""
        print "    # Jobs cron tick — long notify/catalog (patched by build-web.sh)"
        print "    location /api/jobs/ {"
        print "        proxy_pass http://chetmedia_next;"
        print "        proxy_http_version 1.1;"
        print "        proxy_set_header Host $host;"
        print "        proxy_set_header X-Real-IP $remote_addr;"
        print "        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;"
        print "        proxy_set_header X-Forwarded-Proto $scheme;"
        print "        proxy_buffering off;"
        print "        proxy_read_timeout 900s;"
        print "        proxy_send_timeout 900s;"
        print "        proxy_connect_timeout 30s;"
        print "    }"
        in_rooms=0
        ins=1
      }
    ' "$NGINX_DST" > "${NGINX_DST}.tmp.jobs" && mv "${NGINX_DST}.tmp.jobs" "$NGINX_DST"
    # Fallback: insert before location / if rooms/stream was absent.
    if ! grep -qE 'location[[:space:]]+/api/jobs/' "$NGINX_DST"; then
      awk '
        /^[[:space:]]*location[[:space:]]+\/[[:space:]]*\{/ && !ins {
          print "    # Jobs cron tick — long notify/catalog (patched by build-web.sh)"
          print "    location /api/jobs/ {"
          print "        proxy_pass http://chetmedia_next;"
          print "        proxy_http_version 1.1;"
          print "        proxy_set_header Host $host;"
          print "        proxy_set_header X-Real-IP $remote_addr;"
          print "        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;"
          print "        proxy_set_header X-Forwarded-Proto $scheme;"
          print "        proxy_buffering off;"
          print "        proxy_read_timeout 900s;"
          print "        proxy_send_timeout 900s;"
          print "        proxy_connect_timeout 30s;"
          print "    }"
          print ""
          ins=1
        }
        { print }
      ' "$NGINX_DST" > "${NGINX_DST}.tmp.jobs2" && mv "${NGINX_DST}.tmp.jobs2" "$NGINX_DST"
    fi
  fi
  # Restore-only large body: server-wide 200m → 10m; ensure /api/admin/db/restore has 200m.
  if grep -qE 'client_max_body_size[[:space:]]+200m' "$NGINX_DST" \
    && ! grep -q 'location /api/admin/db/restore' "$NGINX_DST"; then
    echo "Patching client_max_body_size: server 10m; restore location 200m (SSL preserved)"
    # Only rewrite the first (server-level) 200m occurrence to 10m.
    awk '
      /client_max_body_size[[:space:]]+200m/ && !done {
        sub(/client_max_body_size[[:space:]]+200m/, "client_max_body_size 10m")
        done=1
      }
      { print }
    ' "$NGINX_DST" > "${NGINX_DST}.tmp.body" && mv "${NGINX_DST}.tmp.body" "$NGINX_DST"
    # Insert restore location before the existing /api/admin/db/ block if present.
    if grep -q 'location /api/admin/db/' "$NGINX_DST"; then
      awk '
        /location \/api\/admin\/db\// && !ins {
          print "    # Admin SQLite restore only — large body (patched by build-web.sh)"
          print "    location /api/admin/db/restore {"
          print "        proxy_pass http://chetmedia_next;"
          print "        proxy_http_version 1.1;"
          print "        proxy_set_header Host $host;"
          print "        proxy_set_header X-Real-IP $remote_addr;"
          print "        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;"
          print "        proxy_set_header X-Forwarded-Proto $scheme;"
          print "        proxy_buffering off;"
          print "        proxy_request_buffering off;"
          print "        proxy_read_timeout 300s;"
          print "        proxy_send_timeout 300s;"
          print "        client_max_body_size 200m;"
          print "    }"
          print ""
          ins=1
        }
        { print }
      ' "$NGINX_DST" > "${NGINX_DST}.tmp.restore" && mv "${NGINX_DST}.tmp.restore" "$NGINX_DST"
    fi
  else
    echo "SSL nginx config present — skip full template copy (HTTP-only); body-size already patched or custom."
  fi
  nginx -t && systemctl reload nginx
else
  echo "Installing nginx site from template (no SSL yet — run certbot after DNS)."
  cp "$NGINX_SRC" "$NGINX_DST"
  nginx -t && systemctl reload nginx
fi

# Refresh jobs oneshot unit (curl --max-time 900 + TimeoutStartSec) when present in repo.
JOBS_UNIT_SRC="$APP_ROOT/deploy/oracle/systemd/chetmedia-jobs.service"
if [[ -f "$JOBS_UNIT_SRC" ]]; then
  echo "==> systemd chetmedia-jobs.service"
  cp "$JOBS_UNIT_SRC" /etc/systemd/system/chetmedia-jobs.service
  sed -i "s|/opt/chetmedia|$APP_ROOT|g" /etc/systemd/system/chetmedia-jobs.service
  sed -i "s|User=chetmedia|User=$APP_USER|g" /etc/systemd/system/chetmedia-jobs.service
  sed -i "s|Group=chetmedia|Group=$APP_USER|g" /etc/systemd/system/chetmedia-jobs.service
  systemctl daemon-reload
fi

echo "==> done"
