#!/bin/sh
# Runs the league runner detached from the terminal, restarting it if it ever exits, and keeps the
# Mac awake while it runs. Log: runner/state/runner.log   Stop: npm run runner:stop
#   npm run runner:bg -- <season>
cd "$(dirname "$0")/.." || exit 1
SEASON="${1:-0}"
STATE="${STATE_DIR:-state}"
mkdir -p "$STATE"
if [ -f "$STATE/runner.pid" ] && kill -0 "$(cat "$STATE/runner.pid")" 2>/dev/null; then
  echo "runner already running (pid $(cat "$STATE/runner.pid")); stop it first: npm run runner:stop"
  exit 1
fi
nohup caffeinate -is sh -c "while true; do npx tsx scripts/runner.ts $SEASON; echo \"runner exited (\$?), restarting in 10 s\"; sleep 10; done" >>"$STATE/runner.log" 2>&1 &
echo $! >"$STATE/runner.pid"
echo "runner started for season $SEASON (pid $!). Log: tail -f runner/$STATE/runner.log"
