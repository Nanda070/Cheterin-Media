#!/usr/bin/env bash
# One-shot: maintenance ON → git pull → build-web → maintenance OFF
# Usage on server: APP_ROOT=/home/ubuntu/Cheterin-Media bash remote-maint-deploy.sh deploy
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

case "${1:-deploy}" in
  enable) maint_node 1 ;;
  disable) maint_node 0 ;;
  deploy)
    maint_node 1
    cd "$APP_ROOT" && git pull
    sudo bash "$APP_ROOT/deploy/oracle/build-web.sh"
    maint_node 0
    ;;
  *) echo "usage: $0 enable|disable|deploy" >&2; exit 1 ;;
esac
