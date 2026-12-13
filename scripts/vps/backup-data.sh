#!/usr/bin/env bash
# Sao lưu PostgreSQL + uploads của pgsms-prod trên VPS, mã hóa bằng khóa công khai GPG.
# Dữ liệu chứa PII Cấp 4 và hash mật khẩu Cấp 5: không lưu bản rõ, khóa bí mật GPG
# chỉ giữ ngoài VPS (VPS chỉ có khóa công khai nên không tự giải mã được bản sao lưu).
#
#   bash backup-data.sh
#
# Biến (đặt trong ~/pgsms/backup.conf hoặc môi trường):
#   BACKUP_GPG_RECIPIENT    Email/fingerprint khóa công khai đã import (bắt buộc)
#   BACKUP_DIR=~/pgsms-backups
#   BACKUP_KEEP_DAYS=7      Số ngày giữ bản sao lưu cục bộ
set -euo pipefail

APP_DIR="${APP_DIR:-$HOME/pgsms}"
[ -f "$APP_DIR/backup.conf" ] && . "$APP_DIR/backup.conf"
ENV_FILE="$APP_DIR/.env.production"
BACKUP_DIR="${BACKUP_DIR:-$HOME/pgsms-backups}"
BACKUP_KEEP_DAYS="${BACKUP_KEEP_DAYS:-7}"
RECIPIENT="${BACKUP_GPG_RECIPIENT:?Đặt BACKUP_GPG_RECIPIENT trong $APP_DIR/backup.conf}"
STAMP="$(date +%Y%m%d-%H%M%S)"
umask 077

# Cron chạy không có biến môi trường của phiên đăng nhập.
if [ -z "${DOCKER_HOST:-}" ]; then
  for sock in "${XDG_RUNTIME_DIR:-/run/user/$(id -u)}/docker.sock" "$HOME/.docker/run/docker.sock"; do
    [ -S "$sock" ] && export DOCKER_HOST="unix://$sock" && break
  done
fi

compose() { docker compose --env-file "$ENV_FILE" -f "$APP_DIR/compose.prod.yaml" "$@"; }
gpg --batch --list-keys "$RECIPIENT" >/dev/null 2>&1 || { echo "Chưa import khóa công khai $RECIPIENT" >&2; exit 1; }
mkdir -p "$BACKUP_DIR"

DB_OUT="$BACKUP_DIR/db-$STAMP.dump.gpg"
FILES_OUT="$BACKUP_DIR/uploads-$STAMP.tar.gz.gpg"
encrypt() { gpg --batch --yes --trust-model always --encrypt --recipient "$RECIPIENT" --output "$1"; }

compose exec -T db sh -c 'pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB"' | encrypt "$DB_OUT.part"
mv "$DB_OUT.part" "$DB_OUT"

# Volume uploads gắn vào /app/public của API; dùng container tạm nếu API đang dừng.
if [ -n "$(compose ps -q --status running api 2>/dev/null)" ]; then
  compose exec -T api tar -czf - -C /app public
else
  compose run --rm --no-deps -T --pull never --entrypoint tar api -czf - -C /app public
fi | encrypt "$FILES_OUT.part"
mv "$FILES_OUT.part" "$FILES_OUT"

(cd "$BACKUP_DIR" && sha256sum "$(basename "$DB_OUT")" "$(basename "$FILES_OUT")" > "SHA256SUMS-$STAMP")
find "$BACKUP_DIR" -maxdepth 1 -type f \( -name 'db-*.gpg' -o -name 'uploads-*.gpg' -o -name 'SHA256SUMS-*' \) \
  -mtime +"$BACKUP_KEEP_DAYS" -delete

USED=$(df --output=pcent "$HOME" | tail -n1 | tr -dc '0-9')
echo "$(date -Is) backup OK: $(du -h "$DB_OUT" | cut -f1) DB, $(du -h "$FILES_OUT" | cut -f1) uploads; disk ${USED}%"
[ "$USED" -lt 80 ] || echo "CẢNH BÁO: ổ đĩa đã dùng ${USED}% (ngưỡng 80%)" >&2
