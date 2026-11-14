#!/usr/bin/env bash
# Maintenance-wrapped deploy.
#   deploy       maintenance ON → git pull --ff-only → build-web → wait :3000 → maintenance OFF
#   deploy-hold  same, but leaves maintenance ON for manual QA (then run `disable`)
#   enable | disable | status
# On server:   APP_ROOT=/home/ubuntu/Cheterin-Media bash remote-maint-deploy.sh deploy
# From laptop: ssh ubuntu@<host> 'bash -s deploy' < deploy/oracle/remote-maint-deploy.sh
set -euo pipefail
APP_ROOT="${APP_ROOT:-/home/ubuntu/Cheterin-Media}"
WEB="$APP_ROOT/apps/web"
DB="$WEB/data/chetmedia.db"
export MAINT_MSG="${MAINT_MSG:-Сайт обновляется. Зайдите чуть позже.}"

maint_node() {
  local enabled="$1"
  (
    cd "$WEB"
    export EN="$enabled"
    export DB_PATH="$DB"
    node <<'NODE'
const Database = require("better-sqlite3");
const db = new Database(process.env.DB_PATH);
const now = Date.now();
const msg = process.env.MAINT_MSG || "Site updating";
const en = Number(process.env.EN);
db.prepare(
  "INSERT INTO site_maintenance (id, enabled, message, updated_at, updated_by) VALUES ('default', ?, ?, ?, 'deploy') ON CONFLICT(id) DO UPDATE SET enabled=excluded.enabled, message=excluded.message, updated_at=excluded.updated_at, updated_by='deploy'"
).run(en, msg, now);
console.log(db.prepare("SELECT enabled, message FROM site_maintenance WHERE id='default'").get());
NODE
  )
}

maint_status() {
  (
    cd "$WEB"
    DB_PATH="$DB" node -e 'const D=require("better-sqlite3");console.log(new D(process.env.DB_PATH).prepare("SELECT enabled, message, updated_by FROM site_maintenance WHERE id=?").get("default"))'
  )
}

pull_and_build() {
  cd "$APP_ROOT"
  git fetch origin main
  git pull --ff-only origin main
  echo "HEAD=$(git rev-parse --short HEAD)"
  sudo bash "$APP_ROOT/deploy/oracle/build-web.sh"
  for i in $(seq 1 30); do
    if curl -fsS -o /dev/null -w "%{http_code}" http://127.0.0.1:3000/status 2>/dev/null | grep -qE '200|503'; then
      echo "port 3000 up (attempt $i)"
      break
    fi
    sleep 2
  done
  systemctl is-active chetmedia-web || true
}

case "${1:-deploy}" in
  enable) maint_node 1 ;;
  disable) maint_node 0 ;;
  status) maint_status ;;
  deploy)
    maint_node 1
    pull_and_build
    maint_node 0
    ;;
  deploy-hold)
    maint_node 1
    pull_and_build
    echo "maintenance still ON — QA, then: $0 disable"
    ;;
  *) echo "usage: $0 enable|disable|status|deploy|deploy-hold" >&2; exit 1 ;;
esac
