#!/usr/bin/env bash
set -euo pipefail

# Ubuntu/Debian only. Run: sudo bash deploy/install-docker.sh
# If download.docker.com is slow in mainland China, use:
#   sudo DOCKER_DOWNLOAD_URL=https://mirrors.aliyun.com/docker-ce bash deploy/install-docker.sh

if [ "$(id -u)" -ne 0 ]; then
  echo "请用 sudo 运行：sudo bash deploy/install-docker.sh" >&2
  exit 1
fi

. /etc/os-release
case "${ID:-}" in
  ubuntu) REPO_OS=ubuntu ;;
  debian) REPO_OS=debian ;;
  *) echo "目前只写了 Ubuntu/Debian 的安装脚本，当前系统：${PRETTY_NAME:-unknown}" >&2; exit 1 ;;
esac
CODENAME="${VERSION_CODENAME:-}"
[ -n "$CODENAME" ] || { echo "无法识别系统代号 VERSION_CODENAME" >&2; exit 1; }
ARCH="$(dpkg --print-architecture)"
DOWNLOAD_URL="${DOCKER_DOWNLOAD_URL:-https://download.docker.com}"

echo "系统：${PRETTY_NAME:-$ID} / $ARCH / $CODENAME"
echo "镜像源：$DOWNLOAD_URL"

apt-get update
apt-get install -y ca-certificates curl gnupg

install -m 0755 -d /etc/apt/keyrings
curl -fsSL "$DOWNLOAD_URL/linux/$REPO_OS/gpg" -o /tmp/docker.asc
install -m 0644 /tmp/docker.asc /etc/apt/keyrings/docker.asc
rm -f /tmp/docker.asc

cat > /etc/apt/sources.list.d/docker.list <<EOF
deb [arch=$ARCH signed-by=/etc/apt/keyrings/docker.asc] $DOWNLOAD_URL/linux/$REPO_OS $CODENAME stable
EOF

apt-get update
apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

systemctl enable --now docker

TARGET_USER="${SUDO_USER:-$(logname 2>/dev/null || true)}"
if [ -n "$TARGET_USER" ] && [ "$TARGET_USER" != "root" ]; then
  usermod -aG docker "$TARGET_USER" || true
  echo "已把 $TARGET_USER 加入 docker 组。请退出 SSH 再重新登录，然后运行：bash deploy/deploy.sh"
else
  echo "Docker 已安装。接下来运行：sudo bash deploy/deploy.sh"
fi

docker --version
docker compose version
