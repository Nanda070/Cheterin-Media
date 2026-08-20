#!/usr/bin/env bash
# ChetMedia Oracle Ubuntu 24.04 — idempotent-ish bootstrap.
# Usage (as root or with sudo):
#   sudo bash deploy/oracle/setup.sh
# Optional:
#   APP_ROOT=/opt/chetmedia CHETMEDIA_USER=chetmedia bash deploy/oracle/setup.sh
set -euo pipefail

APP_ROOT="${APP_ROOT:-/opt/chetmedia}"
APP_USER="${CHETMEDIA_USER:-chetmedia}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_HINT="$(cd "$SCRIPT_DIR/../.." && pwd)"

echo "==> ChetMedia setup (APP_ROOT=$APP_ROOT user=$APP_USER)"

if [[ "$(id -u)" -ne 0 ]]; then
  echo "Run as root (sudo)." >&2
  exit 1
fi

export DEBIAN_FRONTEND=noninteractive

echo "==> apt packages"
apt-get update -y
apt-get install -y \
  ca-certificates curl gnupg git rsync build-essential python3 python3-venv python3-pip \
  nginx ufw

# Node 22 via NodeSource (nvm alternative: see README)
if ! command -v node >/dev/null 2>&1 || [[ "$(node -v 2>/dev/null | sed 's/^v//' | cut -d. -f1)" != "22" ]]; then
  echo "==> Node.js 22 (NodeSource)"
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
node -v
npm -v

# App user
if ! id -u "$APP_USER" >/dev/null 2>&1; then
  echo "==> create user $APP_USER"
  useradd --system --home-dir "$APP_ROOT" --create-home --shell /usr/sbin/nologin "$APP_USER"
fi

# Place code
if [[ ! -d "$APP_ROOT/apps/web" ]]; then
  if [[ -d "$REPO_HINT/apps/web" && "$REPO_HINT" != "$APP_ROOT" ]]; then
    echo "==> copy tree from $REPO_HINT → $APP_ROOT"
    mkdir -p "$APP_ROOT"
    rsync -a --exclude node_modules --exclude .git --exclude '**/.venv' \
      "$REPO_HINT"/ "$APP_ROOT"/
  else
    echo "No app at $APP_ROOT. Clone/copy ChetMedia there first, then re-run." >&2
    echo "  sudo mkdir -p $APP_ROOT && sudo chown \$USER: $APP_ROOT"
    echo "  git clone <YOUR_REPO_URL> $APP_ROOT"
    exit 1
  fi
fi

chown -R "$APP_USER:$APP_USER" "$APP_ROOT"

echo "==> Python venv (bridge)"
sudo -u "$APP_USER" bash -c "
  cd '$APP_ROOT/services/anicli'
  python3 -m venv .venv
  .venv/bin/pip install -U pip
  .venv/bin/pip install -r requirements.txt
"

echo "==> hanime bridge (npm)"
sudo -u "$APP_USER" bash -c "
  cd '$APP_ROOT/services/hanime'
  npm ci || npm install
"

echo "==> env file"
ENV_FILE="$APP_ROOT/apps/web/.env.local"
if [[ ! -f "$ENV_FILE" ]]; then
  cp "$SCRIPT_DIR/.env.production.example" "$ENV_FILE"
  chown "$APP_USER:$APP_USER" "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  echo "Created $ENV_FILE — fill secrets before start."
else
  echo "Keep existing $ENV_FILE"
fi

mkdir -p "$APP_ROOT/apps/web/data"
chown -R "$APP_USER:$APP_USER" "$APP_ROOT/apps/web/data"

echo "==> npm ci && build (needs build tools for better-sqlite3)"
sudo -u "$APP_USER" bash -c "
  cd '$APP_ROOT/apps/web'
  npm ci
  if [[ '${CHETMEDIA_LOW_RAM_BUILD:-0}' == '1' ]]; then
    export CHETMEDIA_LOW_RAM_BUILD=1
    export NODE_OPTIONS='${NODE_OPTIONS:---max-old-space-size=2048}'
    npm run build:low-ram
  else
    npm run build
  fi
"

echo "==> systemd units"
cp "$SCRIPT_DIR/systemd/chetmedia-bridge.service" /etc/systemd/system/
cp "$SCRIPT_DIR/systemd/chetmedia-hanime.service" /etc/systemd/system/
cp "$SCRIPT_DIR/systemd/chetmedia-web.service" /etc/systemd/system/
cp "$SCRIPT_DIR/systemd/chetmedia-discord-presence.service" /etc/systemd/system/
cp "$SCRIPT_DIR/systemd/chetmedia-jobs.service" /etc/systemd/system/
cp "$SCRIPT_DIR/systemd/chetmedia-jobs.timer" /etc/systemd/system/
# Patch paths if APP_ROOT differs from /opt/chetmedia
if [[ "$APP_ROOT" != "/opt/chetmedia" ]]; then
  sed -i "s|/opt/chetmedia|$APP_ROOT|g" /etc/systemd/system/chetmedia-bridge.service
  sed -i "s|/opt/chetmedia|$APP_ROOT|g" /etc/systemd/system/chetmedia-hanime.service
  sed -i "s|/opt/chetmedia|$APP_ROOT|g" /etc/systemd/system/chetmedia-web.service
  sed -i "s|/opt/chetmedia|$APP_ROOT|g" /etc/systemd/system/chetmedia-discord-presence.service
  sed -i "s|/opt/chetmedia|$APP_ROOT|g" /etc/systemd/system/chetmedia-jobs.service
fi
if [[ "$APP_USER" != "chetmedia" ]]; then
  sed -i "s|User=chetmedia|User=$APP_USER|g" /etc/systemd/system/chetmedia-bridge.service
  sed -i "s|Group=chetmedia|Group=$APP_USER|g" /etc/systemd/system/chetmedia-bridge.service
  sed -i "s|User=chetmedia|User=$APP_USER|g" /etc/systemd/system/chetmedia-hanime.service
  sed -i "s|Group=chetmedia|Group=$APP_USER|g" /etc/systemd/system/chetmedia-hanime.service
  sed -i "s|User=chetmedia|User=$APP_USER|g" /etc/systemd/system/chetmedia-web.service
  sed -i "s|Group=chetmedia|Group=$APP_USER|g" /etc/systemd/system/chetmedia-web.service
  sed -i "s|User=chetmedia|User=$APP_USER|g" /etc/systemd/system/chetmedia-discord-presence.service
  sed -i "s|Group=chetmedia|Group=$APP_USER|g" /etc/systemd/system/chetmedia-discord-presence.service
  sed -i "s|User=chetmedia|User=$APP_USER|g" /etc/systemd/system/chetmedia-jobs.service
  sed -i "s|Group=chetmedia|Group=$APP_USER|g" /etc/systemd/system/chetmedia-jobs.service
fi
systemctl daemon-reload
systemctl enable chetmedia-bridge chetmedia-hanime chetmedia-web chetmedia-discord-presence
systemctl enable --now chetmedia-jobs.timer

echo "==> nginx"
cp "$SCRIPT_DIR/nginx/websocket-map.conf" /etc/nginx/conf.d/websocket-map.conf
cp "$SCRIPT_DIR/nginx/chetmedia.conf" /etc/nginx/sites-available/chetmedia.conf
ln -sfn /etc/nginx/sites-available/chetmedia.conf /etc/nginx/sites-enabled/chetmedia.conf
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl enable --now nginx
systemctl reload nginx

echo "==> ufw (OCI Security List must also allow 22/80/443)"
ufw allow OpenSSH
ufw allow 'Nginx Full'
ufw --force enable || true

echo ""
echo "Done. Next:"
echo "  1) Edit secrets: $ENV_FILE"
echo "  2) sudo systemctl restart chetmedia-bridge chetmedia-hanime chetmedia-web"
echo "  3) DNS A/AAAA → this VM, then: sudo apt install -y certbot python3-certbot-nginx"
echo "     sudo certbot --nginx -d chetmedia.com -d www.chetmedia.com"
echo "  4) Discord portal Redirect URI: https://chetmedia.com/api/auth/discord/callback"
echo "  5) journalctl -u chetmedia-web -u chetmedia-bridge -u chetmedia-hanime -f"
