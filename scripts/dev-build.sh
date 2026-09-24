#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
WORKSPACE_DIR="$(dirname "$SCRIPT_DIR")"
exec bash "$WORKSPACE_DIR/clinical-anesthesia-coze/scripts/coze-preview-build.sh"
