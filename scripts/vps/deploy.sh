#!/usr/bin/env bash
# Chạy trên VPS dưới tài khoản triển khai (Docker rootless, không sudo).
# Nạp image từ bundle do build-bundle.sh tạo, sao lưu, migrate rồi khởi động lại.
#
#   bash deploy.sh ~/releases/pgsms-<tag>
# Thư mục release do build-bundle.sh (có images.tar.gz) hoặc build-on-vps.sh tạo.
#
# Biến tùy chọn:
#   APP_DIR=~/pgsms          Thư mục chứa compose.prod.yaml và .env.production
#   SKIP_BACKUP=1            Bỏ qua sao lưu trước migrate (chỉ khi đã có backup kiểm chứng)
set -euo pipefail

RELEASE_DIR="$(cd "${1:?Cách dùng: deploy.sh <thư mục release đã giải nén>}" && pwd)"
APP_DIR="${APP_DIR:-$HOME/pgsms}"
ENV_FILE="$APP_DIR/.env.production"
TAG="$(head -n1 "$RELEASE_DIR/RELEASE")"

log() { printf '\n==> %s\n' "$*"; }
die() { printf 'LỖI: %s\n' "$*" >&2; exit 1; }
env_get() { grep -E "^$1=" "$ENV_FILE" | tail -n1 | cut -d= -f2- || true; }
env_set() {
  if grep -qE "^$1=" "$ENV_FILE"; then sed -i "s|^$1=.*|$1=$2|" "$ENV_FILE"; else printf '%s=%s\n' "$1" "$2" >> "$ENV_FILE"; fi
}
compose() { docker compose --env-file "$ENV_FILE" -f "$APP_DIR/compose.prod.yaml" "$@"; }

log "Kiểm tra toàn vẹn bundle $TAG"
(cd "$RELEASE_DIR" && sha256sum --quiet -c SHA256SUMS) || die "SHA256 không khớp, tải lại bundle."

log "Kiểm tra Docker rootless"
docker info --format '{{.SecurityOptions}}' 2>/dev/null | grep -q rootless \
  || die "Docker daemon chưa chạy hoặc không phải rootless. Xem docs/deployment-vps-sdh.md mục Docker rootless."

mkdir -p "$APP_DIR" "$APP_DIR/scripts"
if [ ! -f "$ENV_FILE" ]; then
  install -m 600 "$RELEASE_DIR/.env.production.example" "$ENV_FILE"
  die "Đã tạo $ENV_FILE từ mẫu. Điền các giá trị bắt buộc rồi chạy lại."
fi
chmod 600 "$ENV_FILE"
for key in POSTGRES_DB POSTGRES_USER POSTGRES_PASSWORD SESSION_SECRET DATA_ENCRYPTION_KEY FRONTEND_URL API_PUBLIC_URL WEB_BIND; do
  [ -n "$(env_get "$key")" ] || die "$key trong $ENV_FILE đang trống."
done
case "$(env_get FRONTEND_URL)" in https://*) ;; *) die "FRONTEND_URL phải là https://...";; esac

USED=$(df --output=pcent "$HOME" | tail -n1 | tr -dc '0-9')
[ "$USED" -lt 80 ] || die "Ổ đĩa đã dùng ${USED}% (ngưỡng biên bản 80%). Dọn image/backup cũ trước."

if [ -f "$RELEASE_DIR/images.tar.gz" ]; then
  log "Nạp image"
  gunzip -c "$RELEASE_DIR/images.tar.gz" | docker load
else
  # Bundle do build-on-vps.sh tạo: image đã build sẵn trên chính VPS.
  for image in "pgsms-api:$TAG" "pgsms-web:$TAG" postgres:16-alpine; do
    docker image inspect "$image" >/dev/null 2>&1 || die "Thiếu image $image."
  done
fi

PREV_API="$(env_get API_IMAGE)"; PREV_WEB="$(env_get WEB_IMAGE)"
[ -f "$APP_DIR/compose.prod.yaml" ] && cp "$APP_DIR/compose.prod.yaml" "$APP_DIR/compose.prod.yaml.prev"
cp "$RELEASE_DIR/compose.prod.yaml" "$APP_DIR/compose.prod.yaml"
cp "$RELEASE_DIR"/scripts/vps/*.sh "$APP_DIR/scripts/"
cp "$ENV_FILE" "$ENV_FILE.prev" && chmod 600 "$ENV_FILE.prev"
env_set API_IMAGE "pgsms-api:$TAG"
env_set WEB_IMAGE "pgsms-web:$TAG"
compose config --quiet

if [ -n "$(compose ps -q db 2>/dev/null)" ]; then
  if [ "${SKIP_BACKUP:-0}" = 1 ]; then
    echo "Bỏ qua sao lưu theo SKIP_BACKUP=1."
  else
    log "Sao lưu trước khi migrate"
    APP_DIR="$APP_DIR" bash "$APP_DIR/scripts/backup-data.sh" || die "Sao lưu thất bại; dừng triển khai."
  fi
fi

log "Khởi động database"
compose up -d --wait --pull never db

log "Dừng API/web và chạy migration"
compose stop web api 2>/dev/null || true
compose run --rm --pull never migrate || die "Migration lỗi. Hệ thống đang dừng API/web; xem log, KHÔNG chạy tiếp bước khác. Rollback: docs/deployment-vps-sdh.md."

log "Khởi động API và web"
compose up -d --no-build --pull never --force-recreate --wait api web
compose ps

log "Kiểm tra readiness"
WEB_PORT="$(env_get WEB_PORT)"
curl -fsS "http://$(env_get WEB_BIND):${WEB_PORT:-8080}/api/health/ready" && echo

cat <<EOF

Triển khai xong pgsms:$TAG.
Image trước: ${PREV_API:-<không có>} / ${PREV_WEB:-<không có>} (giữ lại để rollback, file env cũ: $ENV_FILE.prev).
Kiểm tra tiếp từ trình duyệt: $(env_get FRONTEND_URL)
EOF
