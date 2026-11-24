#!/usr/bin/env bash
# One-command launcher for macOS/Linux: ./start.sh   (add --mock to rehearse with the mock MCP)
set -e
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then echo "Node.js 18+ is required → brew install node   (or https://nodejs.org)"; exit 1; fi
[ -d node_modules/@modelcontextprotocol/sdk ] || npm install --no-audit --no-fund
if [ "$1" = "--mock" ]; then TANGEM_MCP_MOCK=1 exec node server/index.js; else exec node server/index.js; fi
