#!/usr/bin/env bash
# Chạy trên máy build (Git Bash/Linux/macOS có Docker), KHÔNG chạy trên VPS.
# Build image production từ commit hiện tại, đóng gói image + file triển khai
# thành một file .tar để tải lên VPS qua jumpserver (không cần egress/git trên VPS).
#
#   bash scripts/vps/build-bundle.sh            # tag = short SHA của HEAD
#   bash scripts/vps/build-bundle.sh v1.2.0     # tag tùy chọn
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"

if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "Working tree có thay đổi chưa commit. Commit hoặc stash trước khi đóng gói." >&2
  exit 1
fi

TAG="${1:-$(git rev-parse --short=12 HEAD)}"
PLATFORM="${PLATFORM:-linux/amd64}"
API_IMAGE="pgsms-api:${TAG}"
WEB_IMAGE="pgsms-web:${TAG}"
DB_IMAGE="postgres:16-alpine"
OUT_DIR=".local/release"
STAGE="${OUT_DIR}/pgsms-${TAG}"
BUNDLE="${OUT_DIR}/pgsms-${TAG}.tar"

echo "==> Build ${API_IMAGE}, ${WEB_IMAGE} (${PLATFORM})"
docker build --platform "$PLATFORM" -t "$API_IMAGE" ./backend
docker build --platform "$PLATFORM" --build-arg REACT_APP_API_URL=/api -t "$WEB_IMAGE" ./frontend
docker pull --platform "$PLATFORM" "$DB_IMAGE"

rm -rf "$STAGE" && mkdir -p "$STAGE/scripts/vps"
echo "==> Lưu image (có thể mất vài phút)"
docker save "$API_IMAGE" "$WEB_IMAGE" "$DB_IMAGE" | gzip -6 > "$STAGE/images.tar.gz"
cp compose.prod.yaml .env.production.example "$STAGE/"
cp scripts/vps/deploy.sh scripts/vps/backup-data.sh scripts/vps/start-docker-rootless.sh "$STAGE/scripts/vps/"
printf '%s\n' "$TAG" > "$STAGE/RELEASE"
git rev-parse HEAD >> "$STAGE/RELEASE"
(cd "$STAGE" && sha256sum images.tar.gz compose.prod.yaml scripts/vps/*.sh > SHA256SUMS)

tar -cf "$BUNDLE" -C "$OUT_DIR" "pgsms-${TAG}"
rm -rf "$STAGE"

echo
echo "Đã tạo: $BUNDLE ($(du -h "$BUNDLE" | cut -f1))"
sha256sum "$BUNDLE"
echo "Tải file này lên VPS (~/releases/) qua jumpserver rồi chạy:"
echo "  tar -xf pgsms-${TAG}.tar -C ~/releases && bash ~/releases/pgsms-${TAG}/scripts/vps/deploy.sh ~/releases/pgsms-${TAG}"
