#!/usr/bin/env bash
# Chạy trên VPS khi có egress tới GitHub, Docker Hub và npm registry.
# Kéo code mới nhất qua HTTPS (repo public, không cần khóa/token trên VPS),
# build image tại chỗ rồi gọi deploy.sh.
#
#   bash build-on-vps.sh              # nhánh master
#   BRANCH=release bash build-on-vps.sh
#
# Biến tùy chọn: SRC_DIR=~/pgsms-src, REPO_URL, BRANCH=master, NO_DEPLOY=1 (chỉ build)
set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/tinh97658-hash/DuansauDH.git}"
BRANCH="${BRANCH:-master}"
SRC_DIR="${SRC_DIR:-$HOME/pgsms-src}"
RELEASES="${RELEASES:-$HOME/releases}"

log() { printf '\n==> %s\n' "$*"; }

if [ ! -d "$SRC_DIR/.git" ]; then
  log "Clone $REPO_URL"
  git clone --branch "$BRANCH" --single-branch "$REPO_URL" "$SRC_DIR"
else
  log "Pull $BRANCH"
  git -C "$SRC_DIR" fetch --prune origin "$BRANCH"
  git -C "$SRC_DIR" checkout -q "$BRANCH"
  git -C "$SRC_DIR" merge --ff-only "origin/$BRANCH"
fi
[ -z "$(git -C "$SRC_DIR" status --porcelain)" ] || { echo "Có file bị sửa tay trong $SRC_DIR; không build." >&2; exit 1; }

TAG="$(git -C "$SRC_DIR" rev-parse --short=12 HEAD)"
git -C "$SRC_DIR" log -1 --format='Commit: %h %ad %s' --date=short

USED=$(df --output=pcent "$HOME" | tail -n1 | tr -dc '0-9')
[ "$USED" -lt 75 ] || { echo "Ổ đĩa đã dùng ${USED}%; build cần thêm vài GB. Dọn image/build cache trước." >&2; exit 1; }

log "Build pgsms-api:$TAG và pgsms-web:$TAG (2 vCPU nên mất vài phút)"
docker build -t "pgsms-api:$TAG" "$SRC_DIR/backend"
docker build --build-arg REACT_APP_API_URL=/api -t "pgsms-web:$TAG" "$SRC_DIR/frontend"
docker pull postgres:16-alpine

STAGE="$RELEASES/pgsms-$TAG"
rm -rf "$STAGE" && mkdir -p "$STAGE/scripts/vps"
cp "$SRC_DIR/compose.prod.yaml" "$SRC_DIR/.env.production.example" "$STAGE/"
cp "$SRC_DIR"/scripts/vps/*.sh "$STAGE/scripts/vps/"
printf '%s\n%s\n' "$TAG" "$(git -C "$SRC_DIR" rev-parse HEAD)" > "$STAGE/RELEASE"
(cd "$STAGE" && sha256sum compose.prod.yaml scripts/vps/*.sh > SHA256SUMS)

# Build cache có thể chiếm nhiều GB trên ổ 64 GB.
docker builder prune -f --filter until=72h >/dev/null || true

if [ "${NO_DEPLOY:-0}" = 1 ]; then
  echo "Đã build. Triển khai: bash $STAGE/scripts/vps/deploy.sh $STAGE"
else
  exec bash "$STAGE/scripts/vps/deploy.sh" "$STAGE"
fi
