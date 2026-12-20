#!/usr/bin/env bash
# Judge quick start: the API in demo mode and the web app against it, with one command.
#
#   pnpm demo:all                       # web http://localhost:3100, API http://127.0.0.1:3101
#   WEB_PORT=3200 API_PORT=3201 pnpm demo:all
#
# The API runs with DEMO_MODE=1 and ESCROW_ENABLED=1 on a fresh database in a temporary folder: in-memory wallets,
# a fake Telegram bot and a fake AI, so it needs no wallet, no bot token, no AI key and no .env (it does not read
# .env, and it blanks every service setting, so a real bot or wallet configured on this machine is never used).
# The web app (next dev) reads real data from that API. Then, in a second terminal, `pnpm demo:deal` walks a Kepil
# deal to "released". Ctrl-C stops both; the temporary database is deleted (DEMO_DATA_DIR=<dir> keeps it there).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
API_PORT="${API_PORT:-3101}"
WEB_PORT="${WEB_PORT:-3100}"
HOST=127.0.0.1
WEB_URL="http://localhost:${WEB_PORT}"
API_URL="http://${HOST}:${API_PORT}"

die() { printf 'demo:all: %s\n' "$*" >&2; exit 1; }

command -v node >/dev/null || die "Node.js 22.13 or newer is required"
node -e 'require("node:sqlite")' 2>/dev/null || die "Node.js 22.13 or newer is required (node:sqlite), found $(node -v)"
command -v curl >/dev/null || die "curl is required"
[ -x "$ROOT/apps/web/node_modules/.bin/next" ] && [ -d "$ROOT/node_modules/tsx" ] || die "dependencies are missing: run 'corepack enable && pnpm install' first"
[ "$API_PORT" != "$WEB_PORT" ] || die "API_PORT and WEB_PORT must differ"

# A port is taken when something answers on it (IPv4 or IPv6 loopback) or we cannot bind it.
port_taken() {
  node -e '
    const net = require("node:net");
    const port = Number(process.argv[1]);
    const tryConnect = (host) => new Promise((done) => {
      const c = net.connect({ port, host });
      c.setTimeout(1000, () => { c.destroy(); done(false); });
      c.once("connect", () => { c.destroy(); done(true); });
      c.once("error", () => done(false));
    });
    (async () => {
      if (await tryConnect("127.0.0.1") || await tryConnect("::1")) process.exit(0);
      const s = net.createServer();
      s.once("error", () => process.exit(0));
      s.listen(port, "127.0.0.1", () => s.close(() => process.exit(1)));
    })();
  ' "$1"
}
for p in "$API_PORT" "$WEB_PORT"; do
  if port_taken "$p"; then
    die "port $p is already in use. Stop what runs there, or pick free ports: WEB_PORT=3200 API_PORT=3201 pnpm demo:all"
  fi
done

if [ -n "${DEMO_DATA_DIR:-}" ]; then
  mkdir -p "$DEMO_DATA_DIR"; DATA_DIR="$(cd "$DEMO_DATA_DIR" && pwd)"; OWN_DIR=0 # absolute: the API runs in apps/server
else
  tmp="${TMPDIR:-/tmp}"; DATA_DIR="$(mktemp -d "${tmp%/}/qaqpa-demo.XXXXXX")"; OWN_DIR=1
fi
API_LOG="$DATA_DIR/api.log"
WEB_LOG="$DATA_DIR/web.log"
# A dashboard token for this run only (the dashboard asks for it).
ADMIN_TOKEN="$(node -e 'process.stdout.write(require("node:crypto").randomBytes(24).toString("base64url"))')"

API_PID=""; WEB_PID=""
cleanup() {
  trap - EXIT INT TERM
  for pid in "$WEB_PID" "$API_PID"; do
    [ -n "$pid" ] && kill -TERM -- "-$pid" 2>/dev/null || true
  done
  for pid in "$WEB_PID" "$API_PID"; do
    [ -n "$pid" ] && wait "$pid" 2>/dev/null || true
  done
  if [ "$OWN_DIR" = 1 ]; then rm -rf -- "$DATA_DIR"; else echo "demo:all: database and logs kept in $DATA_DIR"; fi
  echo "demo:all: stopped"
}
trap cleanup EXIT
trap 'exit 130' INT TERM

fail_with_log() { # $1 message, $2 log file
  echo "demo:all: $1. Last lines of $2:" >&2
  tail -n 40 "$2" >&2 || true
  exit 1
}

echo "demo:all: starting the API on $API_URL (demo mode, Kepil escrow on, data in $DATA_DIR)"
# set -m only while starting a server: it gets its own process group (so stopping the group stops its children too),
# while Ctrl-C still reaches this script, which then stops both groups.
set -m
(
  cd "$ROOT/apps/server"
  exec env NODE_ENV=development NETWORK=testnet DEMO_MODE=1 ESCROW_ENABLED=1 \
    API_HOST="$HOST" API_PORT="$API_PORT" DATABASE_PATH="$DATA_DIR/qaqpa.db" PUBLIC_BASE_URL="$WEB_URL" \
    ADMIN_TOKEN="$ADMIN_TOKEN" ZECD_URL= ESCROW_ZECD_URL= TELEGRAM_BOT_TOKEN= TELEGRAM_CHANNEL_ID= CREATOR_TG_ID= \
    OVERPAY_TOKEN= OPENAI_API_KEY= TRUST_PROXY=0 \
    node --no-warnings=ExperimentalWarning --import tsx src/main.ts
) >"$API_LOG" 2>&1 &
API_PID=$!
set +m

for _ in $(seq 1 60); do
  kill -0 "$API_PID" 2>/dev/null || fail_with_log "the API stopped" "$API_LOG"
  curl -fsS -o /dev/null --max-time 2 "$API_URL/api/health" 2>/dev/null && break
  sleep 0.5
done
curl -fsS -o /dev/null --max-time 2 "$API_URL/api/health" 2>/dev/null || fail_with_log "the API did not answer in 30 s" "$API_LOG"

echo "demo:all: starting the web app on $WEB_URL (the first page compiles once, up to a minute)"
set -m
(
  cd "$ROOT/apps/web"
  exec env NEXT_PUBLIC_USE_MOCKS=0 API_HOST="$HOST" API_PORT="$API_PORT" PUBLIC_BASE_URL="$WEB_URL" NEXT_TELEMETRY_DISABLED=1 \
    ./node_modules/.bin/next dev -p "$WEB_PORT" -H "$HOST"
) >"$WEB_LOG" 2>&1 &
WEB_PID=$!
set +m

code=""; deadline=$((SECONDS + 180))
while [ "$SECONDS" -lt "$deadline" ]; do
  kill -0 "$WEB_PID" 2>/dev/null || fail_with_log "the web app stopped (is another 'next dev' running in apps/web?)" "$WEB_LOG"
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 30 "http://${HOST}:${WEB_PORT}/" 2>/dev/null || true)"
  [ "$code" = 200 ] && break
  sleep 1
done
[ "$code" = 200 ] || fail_with_log "the web app did not answer in 3 minutes" "$WEB_LOG"

cat <<EOF

  Qaqpa demo is running (testnet, demo mode: in-memory wallets, fake Telegram bot and AI)

  Web app     $WEB_URL
  Start       $WEB_URL/start
  Dashboard   $WEB_URL/dashboard   token: $ADMIN_TOKEN
  API         $API_URL/api/health
  Logs        $API_LOG
              $WEB_LOG

  In another terminal:
    API_PORT=$API_PORT pnpm demo:deal                # a Kepil deal from payment to "released", with its page links
    API_PORT=$API_PORT pnpm demo:deal service --open # open a deal and stop: drive it from its two pages' Demo controls

  Ctrl-C stops both servers.

EOF

# Stay up until Ctrl-C or until one of the servers stops.
while kill -0 "$API_PID" 2>/dev/null && kill -0 "$WEB_PID" 2>/dev/null; do sleep 1; done
kill -0 "$API_PID" 2>/dev/null || fail_with_log "the API stopped" "$API_LOG"
fail_with_log "the web app stopped" "$WEB_LOG"
