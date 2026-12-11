#!/usr/bin/env bash
set -euo pipefail

# Back up SQLite + uploaded photos/music. Run from anywhere:
#   sudo bash deploy/backup.sh
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

STAMP="$(date +%Y%m%d-%H%M%S)"
OUT="noel-backup-${STAMP}.tar.gz"

if [ ! -d data ]; then
  echo "没有找到 $ROOT/data" >&2
  exit 1
fi

# SQLite WAL files are included; stopping the app is not required for this
# small single-writer site, but a consistent backup is safer:
#   docker compose stop app && sudo bash deploy/backup.sh && docker compose start app
tar -czf "$OUT" data
chmod 600 "$OUT"
echo "已生成 $ROOT/$OUT"
echo "建议下载到本地："
echo "  scp $(whoami)@你的服务器IP:$ROOT/$OUT ."
