#!/bin/sh
# Keeps a laptop-hosted live API reachable from the web app on Vercel (docs/production.md, "Keeping it live").
#
#   cloudflared (quick tunnel) -> infra/tunnel-edge.mjs (EDGE_PORT) -> apps/server (API_PORT)
#
# Every minute it asks ORIGIN/api/health. A quick tunnel keeps its trycloudflare.com address only while its
# cloudflared process lives. After three misses in a row, with the local API still answering, it restarts the edge
# if needed and cloudflared, reads the new address, sets API_ORIGIN on Vercel to it and redeploys production from
# DEPLOY_DIR (a clone linked to the Vercel project). It never restarts the API itself: a dead API is only logged,
# because restarting it needs the operator's env file and a look at why it stopped.
#
# Run:  ORIGIN=https://<name>.trycloudflare.com DEPLOY_DIR=~/qaqpa-deploy sh infra/keep-live.sh >> keep-live.log 2>&1 &
# Stop: kill the PID it prints on start.
set -u
ORIGIN=${ORIGIN:?set ORIGIN to the public API origin, e.g. https://name.trycloudflare.com}
DEPLOY_DIR=${DEPLOY_DIR:?set DEPLOY_DIR to the clone linked to the Vercel project}
API_PORT=${API_PORT:-3101}
EDGE_PORT=${EDGE_PORT:-3102}
LOG_DIR=${LOG_DIR:-$HOME/qaqpa-public}
CLOUDFLARED=${CLOUDFLARED:-$(command -v cloudflared || echo "$HOME/.local/bin/cloudflared")}
REPO=$(cd "$(dirname "$0")/.." && pwd)
INTERVAL=${INTERVAL:-60}

say() { echo "$(date '+%F %T') $*"; }
ok() { curl -fs -o /dev/null -m "${2:-15}" "$1/api/health"; }

say "keep-live pid $$ watching $ORIGIN"
miss=0
while :; do
  if ok "$ORIGIN"; then
    [ "$miss" -gt 0 ] && say "public health back after $miss miss(es)"
    miss=0
  else
    miss=$((miss + 1))
    say "public health miss $miss"
    if ! ok "http://127.0.0.1:$API_PORT" 10; then
      say "the local API on $API_PORT does not answer either: restart it by hand (README, Running the Project)"
    elif [ "$miss" -ge 3 ]; then
      if ! ok "http://127.0.0.1:$EDGE_PORT" 5; then
        say "restarting the tunnel edge on $EDGE_PORT"
        (cd "$REPO" && nohup node infra/tunnel-edge.mjs >> "$LOG_DIR/tunnel-edge.log" 2>&1 &)
        sleep 2
      fi
      say "restarting cloudflared"
      pkill -f "cloudflared tunnel --no-autoupdate --url http://127.0.0.1:$EDGE_PORT" 2>/dev/null
      sleep 2
      : > "$LOG_DIR/cloudflared.log"
      nohup "$CLOUDFLARED" tunnel --no-autoupdate --url "http://127.0.0.1:$EDGE_PORT" >> "$LOG_DIR/cloudflared.log" 2>&1 &
      new=""
      i=0
      while [ $i -lt 30 ] && [ -z "$new" ]; do
        sleep 2
        new=$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' "$LOG_DIR/cloudflared.log" | head -1)
        i=$((i + 1))
      done
      if [ -z "$new" ]; then
        say "cloudflared gave no address; trying again next round"
      else
        i=0
        while [ $i -lt 30 ] && ! ok "$new" 10; do sleep 4; i=$((i + 1)); done
        say "new address $new; updating API_ORIGIN on Vercel and redeploying"
        (
          cd "$DEPLOY_DIR" || exit 1
          vercel env rm API_ORIGIN production --yes >/dev/null 2>&1
          printf %s "$new" | vercel env add API_ORIGIN production >/dev/null 2>&1 &&
            vercel deploy --prod --yes >/dev/null 2>&1
        ) && say "redeployed with $new" || say "Vercel update failed: set API_ORIGIN=$new and redeploy by hand"
        ORIGIN=$new
        miss=0
      fi
    fi
  fi
  sleep "$INTERVAL"
done
