#!/usr/bin/env sh
# Dumps the app database (trips + your synced checklists, notes and expenses) to a dated,
# gzipped archive in ./backups and keeps the newest 30.
#
# Run from the repo root on the VM:   ./deploy/backup-mongo.sh
# Cron (daily 03:15):
#   15 3 * * * cd /opt/the-good-trip && ./deploy/backup-mongo.sh >> backups/backup.log 2>&1
# Restore:
#   docker compose exec -T mongo mongorestore --archive --gzip --drop \
#     -u "$MONGO_APP_USER" -p "$MONGO_APP_PASSWORD" --authenticationDatabase "$MONGO_DB" < backups/<file>.archive.gz
set -eu

cd "$(dirname "$0")/.."

# Read single values from backend/.env without sourcing it.
env_value() {
  grep -E "^$1=" backend/.env | tail -n 1 | cut -d= -f2- | sed -e "s/^['\"]//" -e "s/['\"]\$//"
}

DB="$(env_value MONGO_DB)"
USER_NAME="$(env_value MONGO_APP_USER)"
PASSWORD="$(env_value MONGO_APP_PASSWORD)"
mkdir -p backups
FILE="backups/tgt-$(date +%Y-%m-%d-%H%M).archive.gz"

docker compose exec -T mongo mongodump --quiet --archive --gzip \
  --db "$DB" -u "$USER_NAME" -p "$PASSWORD" --authenticationDatabase "$DB" > "$FILE"

echo "$(date -Iseconds) wrote $FILE ($(du -h "$FILE" | cut -f1))"
ls -1t backups/tgt-*.archive.gz | tail -n +31 | xargs -r rm --
