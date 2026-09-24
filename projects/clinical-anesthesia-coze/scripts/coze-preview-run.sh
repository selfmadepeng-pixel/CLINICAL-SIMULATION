#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
cd "$PROJECT_DIR"

# 从 .preview 读取 expose_port，读取不到 fallback 5000
EXPOSE_PORT=$(awk -F '[ =]+' '/^expose_port/ {gsub(/[^0-9]/, "", $2); print $2; exit}' .preview 2>/dev/null || true)
EXPOSE_PORT="${EXPOSE_PORT:-5000}"
export PORT="$EXPOSE_PORT"

# 清理残留端口进程（绝不碰 9000）
fuser -k "${EXPOSE_PORT}/tcp" 2>/dev/null || true
sleep 1

# 依赖缺失时自动补装，避免平台跳过 dev.build 导致白屏
if [ ! -x node_modules/.bin/vite ]; then
  pnpm install --prefer-frozen-lockfile
fi

exec pnpm exec vite --host 0.0.0.0 --port "$EXPOSE_PORT" --strictPort
