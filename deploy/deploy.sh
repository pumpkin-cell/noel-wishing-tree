#!/usr/bin/env bash
set -euo pipefail

# One-command deploy for an Ubuntu/Debian VPS with Docker + Compose.
# Run from anywhere:  sudo bash /opt/noel/deploy/deploy.sh
# It never asks for a cloud password; it only builds the local project.

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

say() { printf "\n\033[1;33m%s\033[0m\n" "$*"; }
die() { printf "\n\033[1;31m%s\033[0m\n" "$*" >&2; exit 1; }

if ! command -v docker >/dev/null 2>&1; then
  say "没有找到 Docker。先运行：sudo bash deploy/install-docker.sh"
  exit 1
fi

DOCKER="docker"
if ! docker info >/dev/null 2>&1; then
  if command -v sudo >/dev/null 2>&1; then
    DOCKER="sudo docker"
  else
    die "当前用户不能访问 Docker，请用 root 运行，或把用户加入 docker 组后重新登录。"
  fi
fi

if ! $DOCKER compose version >/dev/null 2>&1; then
  die "缺少 Docker Compose 插件。请先运行：sudo bash deploy/install-docker.sh"
fi

if [ ! -f .env ]; then
  say "第一次部署：需要填写域名"
  printf "域名（例如 tree.example.com，或 1.2.3.4.sslip.io）："
  read -r INPUT_DOMAIN
  INPUT_DOMAIN="$(printf '%s' "$INPUT_DOMAIN" | tr -d '[:space:]')"
  [ -n "$INPUT_DOMAIN" ] || die "域名不能为空"
  case "$INPUT_DOMAIN" in
    *.*) ;;
    *) die "域名格式看起来不对，需要包含点号，例如 tree.example.com" ;;
  esac
  printf "Let's Encrypt 通知邮箱（可留空）："
  read -r INPUT_EMAIL || true
  if [ "$(id -u)" -eq 0 ]; then
    APP_UID=1000
    APP_GID=1000
  else
    APP_UID="$(id -u)"
    APP_GID="$(id -g)"
  fi
  cat > .env <<EOF
DOMAIN=$INPUT_DOMAIN
ACME_EMAIL=$INPUT_EMAIL
NOEL_UID=$APP_UID
NOEL_GID=$APP_GID
EOF
  say "已写入 .env（域名 $INPUT_DOMAIN）"
fi

# shellcheck disable=SC1091
set -a
. ./.env
set +a

[ -n "${DOMAIN:-}" ] || die ".env 里缺少 DOMAIN"
mkdir -p data

if [ "$(id -u)" -eq 0 ]; then
  chown -R "${NOEL_UID:-1000}:${NOEL_GID:-1000}" data
fi

say "构建并启动（第一次会拉取 Python/Caddy 镜像，可能需要几分钟）"
$DOCKER compose up -d --build

say "等待服务健康检查"
for i in $(seq 1 30); do
  if $DOCKER compose exec -T app python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=2)" >/dev/null 2>&1; then
    say "应用已经启动"
    break
  fi
  sleep 2
  if [ "$i" -eq 30 ]; then
    say "应用还没通过健康检查，查看日志：$DOCKER compose logs --tail=100 app"
  fi
done

cat <<EOF

============================================================
  NOËL · 星愿圣诞树
  入口       https://$DOMAIN
  数据目录   $ROOT/data
  查看状态   $DOCKER compose ps
  查看日志   $DOCKER compose logs -f --tail=100
  停止服务   $DOCKER compose down
  重启服务   $DOCKER compose restart
  备份数据   sudo bash deploy/backup.sh
============================================================

如果 HTTPS 打不开，先确认：
1. 域名 A 记录已经指向这台服务器的公网 IP；
2. 阿里云防火墙 / 安全组已经放行 TCP 80 和 443；
3. 等待 1~2 分钟，然后看 Caddy 日志：$DOCKER compose logs --tail=100 caddy
EOF
