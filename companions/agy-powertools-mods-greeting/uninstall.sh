#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
NODE_BIN="$(command -v node 2>/dev/null || echo /usr/local/bin/node)"
cd /tmp
exec "${NODE_BIN}" "${SCRIPT_DIR}/scripts/uninstall.mjs" "$@"
