#!/usr/bin/env bash
# Phương án dự phòng khi KHÔNG bật được linger: khởi động Docker rootless và
# stack pgsms-prod từ crontab của user (không cần sudo).
#
#   crontab -e
#   @reboot bash $HOME/pgsms/scripts/start-docker-rootless.sh
#
# Khi dùng cách này, tắt docker user service để tránh hai daemon chạy song song:
#   systemctl --user disable --now docker
# và thêm vào ~/.bashrc:
#   export DOCKER_HOST=unix://$HOME/.docker/run/docker.sock
set -uo pipefail

APP_DIR="${APP_DIR:-$HOME/pgsms}"
export XDG_RUNTIME_DIR="$HOME/.docker/run"
export DOCKER_HOST="unix://$XDG_RUNTIME_DIR/docker.sock"
export PATH="$HOME/bin:/usr/bin:/usr/sbin:/bin:$PATH"
LOG="$HOME/.docker/start-docker.log"
mkdir -p "$XDG_RUNTIME_DIR" && chmod 700 "$XDG_RUNTIME_DIR"

if ! docker info >/dev/null 2>&1; then
  nohup dockerd-rootless.sh >>"$HOME/.docker/dockerd.out" 2>&1 &
  for _ in $(seq 1 60); do docker info >/dev/null 2>&1 && break; sleep 2; done
fi

if docker info >/dev/null 2>&1; then
  docker compose --env-file "$APP_DIR/.env.production" -f "$APP_DIR/compose.prod.yaml" up -d --no-build --pull never db api web \
    >>"$LOG" 2>&1
  echo "$(date -Is) started" >>"$LOG"
else
  echo "$(date -Is) dockerd-rootless không khởi động được, xem ~/.docker/dockerd.out" >>"$LOG"
  exit 1
fi
