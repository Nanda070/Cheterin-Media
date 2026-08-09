#!/usr/bin/env bash
# Low-RAM production rebuild for Oracle / small VMs (~1GB + swap).
# Usage (from repo root, as root or with sudo):
#   sudo bash deploy/oracle/build-web.sh
# Optional:
#   APP_ROOT=/home/ubuntu/Cheterin-Media CLEAN_FETCH_CACHE=1 STOP_BRIDGES=1 \
#     bash deploy/oracle/build-web.sh
#
# Prefer: NODE_OPTIONS=--max-old-space-size=2048 (needs swap if RAM < ~2.5GB).
set -euo pipefail

APP_ROOT="${APP_ROOT:-/opt/chetmedia}"
APP_USER="${CHETMEDIA_USER:-chetmedia}"
WEB_DIR="$APP_ROOT/apps/web"
# Cap V8 old-space; pair with 2–4G swap on free-tier shapes.
NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=2048}"
CLEAN_FETCH_CACHE="${CLEAN_FETCH_CACHE:-0}"
STOP_BRIDGES="${STOP_BRIDGES:-0}"

if [[ "$(id -u)" -ne 0 ]]; then
  echo "Run as root (sudo)." >&2
  exit 1
fi

if [[ ! -d "$WEB_DIR" ]]; then
  echo "Missing $WEB_DIR — set APP_ROOT to your checkout." >&2
  exit 1
fi

echo "==> stop chetmedia-web"
systemctl stop chetmedia-web || true

if [[ "$STOP_BRIDGES" == "1" ]]; then
  echo "==> stop bridges (STOP_BRIDGES=1)"
  systemctl stop chetmedia-bridge chetmedia-hanime || true
fi

if [[ "$CLEAN_FETCH_CACHE" == "1" ]]; then
  echo "==> clean .next/cache/fetch-cache"
  rm -rf "$WEB_DIR/.next/cache/fetch-cache"
fi

echo "==> low-RAM build (CHETMEDIA_LOW_RAM_BUILD=1 NODE_OPTIONS=$NODE_OPTIONS)"
sudo -u "$APP_USER" bash -c "
  set -euo pipefail
  cd '$WEB_DIR'
  export CHETMEDIA_LOW_RAM_BUILD=1
  export NODE_OPTIONS='$NODE_OPTIONS'
  npm run build:low-ram
"

BUILD_ID="$WEB_DIR/.next/BUILD_ID"
if [[ ! -f "$BUILD_ID" ]]; then
  echo "Build failed: missing $BUILD_ID" >&2
  exit 1
fi
echo "==> ok BUILD_ID=$(cat "$BUILD_ID")"

echo "==> start services"
if [[ "$STOP_BRIDGES" == "1" ]]; then
  systemctl start chetmedia-bridge chetmedia-hanime
fi
systemctl start chetmedia-web
systemctl --no-pager --full status chetmedia-web || true

echo "==> done"
