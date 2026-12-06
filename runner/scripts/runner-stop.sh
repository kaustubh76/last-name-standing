#!/bin/sh
# Stops the detached runner (the caffeinate wrapper, its restart loop and the runner itself).
cd "$(dirname "$0")/.." || exit 1
STATE="${STATE_DIR:-state}"
[ -f "$STATE/runner.pid" ] && kill "$(cat "$STATE/runner.pid")" 2>/dev/null
pkill -f "while true; do npx tsx scripts/runner.ts" 2>/dev/null
pkill -f "tsx scripts/runner.ts" 2>/dev/null
rm -f "$STATE/runner.pid"
echo "runner stopped"
