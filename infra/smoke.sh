#!/usr/bin/env bash
# Smoke test for a Qaqpa stack behind the edge (compose.yaml). Needs curl and jq; FUNNEL=relay also needs dig.
# Reads only, except: PLAN creates one unpaid pass (in demo mode it also simulates its payment), and RATE uses up the
# API's POST budget for your address for up to a minute.
#
#   infra/smoke.sh BASE_URL
#     https://homeserver.<tailnet>.ts.net          the public path through Funnel (port 443), or ...:8443
#     http://homeserver:3100                       a tailnet device, straight to the edge
#     http://127.0.0.1:3100                        on the server itself
#
# Environment:
#   EXPECT=live|demo      live (default): testnet, not demo, zecd and escrow ok. demo: the compose.demo.yaml stack.
#   FUNNEL=relay|header|off
#     relay   default for *.ts.net. Resolves the name through public DNS and pins curl to a Funnel relay, so the request
#             takes the public path even from a tailnet device (MagicDNS would send it straight over Tailscale).
#     header  private test of the edge rules: sends "Tailscale-Funnel-Request: ?1" as tailscaled does on Funnel requests.
#     off     default otherwise: a tailnet request. Admin paths then answer 401 without a token instead of 404.
#   PLAN=<slug>           create one unpaid pass and open its page (demo plans: insider, forever, demo10, practice)
#   RATE=1                X-Forwarded-For test against the API's POST limit; run it last
#   HOST_CHECK=local|<ssh target>   on the Docker host: nothing listens on 3101 or 18232/18233, the edge on 127.0.0.1 only
#   EDGE_PORT=<port>      the edge's host port for HOST_CHECK (default: the port in BASE_URL)
#   EDGE_LOGS="<command>" prints the edge's recent log lines, e.g.
#                         "ssh <docker host> 'cd <repo> && docker compose logs --no-log-prefix --tail 200 edge'"
#                         checks that no line holds a URI or the new pass token, and prints the client_ip values seen.
BASE=${1:?usage: infra/smoke.sh BASE_URL   (see the header)}
BASE=${BASE%/}
EXPECT=${EXPECT:-live}
proto=${BASE%%://*}; rest=${BASE#*://}; hostport=${rest%%/*}; host=${hostport%%:*}
if [ "$hostport" != "$host" ]; then port=${hostport#*:}; elif [ "$proto" = https ]; then port=443; else port=80; fi
case "$host" in *.ts.net) FUNNEL=${FUNNEL:-relay} ;; *) FUNNEL=${FUNNEL:-off} ;; esac

command -v jq >/dev/null || { echo "smoke: jq is missing"; exit 2; }
EXTRA=()
if [ "$FUNNEL" = relay ]; then
  ip=$(dig +short @1.1.1.1 "$host" A | grep -E '^[0-9.]+$' | head -1)
  [ -n "$ip" ] || { echo "smoke: public DNS has no A record for $host (is Funnel on?)"; exit 1; }
  EXTRA=(--resolve "$host:$port:$ip")
  echo "public path: $BASE pinned to Funnel relay $ip"
elif [ "$FUNNEL" = header ]; then
  EXTRA=(-H "Tailscale-Funnel-Request: ?1")
  echo "simulated Funnel requests: $BASE with Tailscale-Funnel-Request: ?1"
else
  echo "tailnet path: $BASE"
fi
public=0; [ "$FUNNEL" = off ] || public=1

pass=0 failn=0
ok()   { echo "ok    $*"; pass=$((pass + 1)); }
bad()  { echo "FAIL  $*"; failn=$((failn + 1)); }
note() { echo "      $*"; }
get()  { curl -sS -m 20 "${EXTRA[@]}" "$@"; }
code() { curl -sS -m 20 "${EXTRA[@]}" -o /dev/null -w '%{http_code}' "$@" 2>/dev/null || echo 000; }
xff_ip() { echo "198.51.100.$((RANDOM % 200 + 20))"; }

# 1. Landing page and API health, with timings
r=$(curl -sS -m 30 "${EXTRA[@]}" -o /dev/null -w '%{http_code} %{time_total} %{content_type}' "$BASE/" 2>&1)
set -- $r
[ "$1" = 200 ] && [[ "${3:-}" == text/html* ]] && ok "landing page 200 html in ${2}s" || bad "landing page: $r"

t0=$(curl -sS -m 30 "${EXTRA[@]}" -o /dev/null -w '%{time_total}' "$BASE/api/health" 2>/dev/null)
h=$(get "$BASE/api/health")
# 503 means the bot's long poll or a job is stale (bot and jobs: null when the server does not report them)
c=$(code "$BASE/api/health")
jq -e '(.bot == null or .bot.ok == true) and (.jobs == null or .jobs.ok == true)' >/dev/null 2>&1 <<<"$h" && [ "$c" = 200 ] \
  && ok "health 200, bot $(jq -c '.bot' <<<"$h"), jobs $(jq -c '.jobs' <<<"$h")" || bad "health $c: bot $(jq -c '.bot' <<<"$h" 2>/dev/null), jobs $(jq -c '.jobs' <<<"$h" 2>/dev/null)"
if [ "$EXPECT" = demo ]; then
  jq -e '.network == "testnet" and .demo == true and .zecd.ok == true' >/dev/null 2>&1 <<<"$h" \
    && ok "health: testnet, demo, in-memory wallet ok (${t0}s)" || bad "health (demo): $h"
else
  jq -e '.network == "testnet" and .demo == false and .zecd.ok == true and (.zecd.height // 0) > 0 and (.escrow == null or .escrow.ok == true)' >/dev/null 2>&1 <<<"$h" \
    && ok "health: testnet, not demo, zecd ok at height $(jq -r .zecd.height <<<"$h"), escrow $(jq -c .escrow <<<"$h") (${t0}s)" \
    || bad "health (live): $h"
fi

# 2. Headers
hdr=$(get -D - -o /dev/null "$BASE/" | tr -d '\r')
for k in content-security-policy x-frame-options referrer-policy x-content-type-options permissions-policy; do
  grep -qi "^$k:" <<<"$hdr" && ok "page header $k" || bad "page header $k missing"
done
grep -qi '^strict-transport-security:' <<<"$hdr" && bad "HSTS is sent (the edge must strip it on the ts.net name)" || ok "no HSTS"
grep -qi '^x-powered-by:' <<<"$hdr" && bad "x-powered-by is sent" || ok "no x-powered-by"
grep -qi '^server:' <<<"$hdr" && note "server header: $(grep -i '^server:' <<<"$hdr")" || ok "no server header"
ahdr=$(get -D - -o /dev/null "$BASE/api/health" | tr -d '\r')
grep -qi '^x-content-type-options: *nosniff' <<<"$ahdr" && ok "api nosniff" || bad "api nosniff missing"
grep -qi '^cache-control: *no-store' <<<"$ahdr" && ok "api cache-control no-store" || bad "api cache-control missing"

# 3. Private paths. The dashboard page is public: it holds none of the creator's data, and every call for that data goes
#    to /api/admin, which the edge closes on Funnel requests (from the internet only its sample data works).
if [ "$public" = 1 ]; then
  for p in /api/admin /api/admin/health /api/admin/summary /api/demo/simulate \
           /api/%61dmin/health //api/admin/health /api/Admin/health /API/admin/health; do
    c=$(code "$BASE$p"); [ "$c" = 404 ] && ok "public GET $p -> 404" || bad "public GET $p -> $c (must be 404)"
  done
  c=$(code -X POST -H 'content-type: application/json' -d '{}' "$BASE/api/demo/simulate")
  [ "$c" = 404 ] && ok "public POST /api/demo/simulate -> 404" || bad "public POST /api/demo/simulate -> $c"
  for p in /dashboard /dashboard/esep; do
    c=$(code "$BASE$p"); [ "$c" = 200 ] && ok "public GET $p -> 200 (page served)" || bad "public GET $p -> $c (want 200)"
  done
else
  c=$(code "$BASE/api/admin/health"); [ "$c" = 401 ] && ok "tailnet /api/admin/health without token -> 401" || bad "tailnet /api/admin/health -> $c (want 401)"
  c=$(code "$BASE/dashboard"); [ "$c" = 200 ] && ok "tailnet /dashboard -> 200" || bad "tailnet /dashboard -> $c"
  if [ "$EXPECT" = live ]; then
    c=$(code -X POST -H 'content-type: application/json' -d '{}' "$BASE/api/demo/simulate")
    [ "$c" = 404 ] && ok "demo routes off (DEMO_MODE=0) -> 404" || bad "POST /api/demo/simulate -> $c (want 404)"
  fi
fi
# The browser reads ?sample=1, so a 200 for /dashboard?sample=1 proves nothing. The sample flag in the dashboard's
# scripts does: a web image built before 0027ad2 has no sample mode.
dhtml=$(get "$BASE/dashboard" 2>/dev/null); sample=0
for s in $(grep -oE '/_next/static/[^"'"'"'\\ ]+\.js' <<<"$dhtml" | sort -u); do
  get "$BASE$s" 2>/dev/null | grep -q 'qaqpa:sample' && { sample=1; break; }
done
if [ "$sample" = 1 ]; then ok "dashboard sample mode in the web build (/dashboard?sample=1)"
elif [ -z "$dhtml" ]; then bad "sample mode not checked: /dashboard sent no page"
else bad "no sample mode in the dashboard's scripts: rebuild web from 0027ad2 or later"; fi

# 4. Body cap, plans
c=$(head -c 70000 /dev/zero | tr '\0' a | code -X POST -H 'content-type: application/json' --data-binary @- "$BASE/api/passes")
[ "$c" = 413 ] && ok "70 KB body -> 413" || bad "70 KB body -> $c (want 413)"
pl=$(get "$BASE/api/plans")
jq -e 'type == "array"' >/dev/null 2>&1 <<<"$pl" && ok "plans: $(jq -r 'map(.slug) | join(", ")' <<<"$pl")" || bad "plans: $pl"

# 5. One pass (optional)
token=""
if [ -n "${PLAN:-}" ]; then
  r=$(get -X POST -H 'content-type: application/json' -d "{\"planSlug\":\"$PLAN\"}" "$BASE/api/passes")
  token=$(jq -r '.token // empty' <<<"$r" 2>/dev/null)
  if [ "${#token}" -ge 16 ]; then
    ok "pass created (token not printed)"
    p=$(get "$BASE/api/passes/$token")
    want='.status == "awaiting" and (.address | length) > 20 and ((.quote.zec // .quote.zat // "0") | tostring | tonumber) > 0'
    [ "$EXPECT" = live ] && want="$want and (.address | startswith(\"utest1\"))"
    jq -e "$want" >/dev/null 2>&1 <<<"$p" \
      && ok "pass awaiting payment at ${p:+$(jq -r '.address[0:8]' <<<"$p")}... for $(jq -r '.quote.zec // .quote.zat' <<<"$p") $(jq -r 'if .testnet then "TAZ" else "ZEC" end' <<<"$p")" \
      || bad "pass DTO: $(jq -c '{status, testnet, demo, quote}' <<<"$p" 2>/dev/null || echo "$p")"
    c=$(code "$BASE/p/$token"); [ "$c" = 200 ] && ok "pass page /p/<token> 200" || bad "pass page -> $c"
    if [ "$EXPECT" = demo ] && [ "$public" = 0 ]; then
      c=$(code -X POST -H 'content-type: application/json' -d "{\"token\":\"$token\"}" "$BASE/api/demo/simulate")
      st=""; for _ in 1 2 3 4 5 6 7 8 9 10; do st=$(get "$BASE/api/passes/$token" | jq -r .status); [ "$st" = awaiting ] || break; sleep 1; done
      [ "$c" = 200 ] && [ "$st" != awaiting ] && ok "demo payment simulated: pass is now $st" || bad "demo simulate -> $c, pass $st"
    fi
  else
    bad "pass create: $r"
  fi
fi

# 6. Edge logs (optional)
if [ -n "${EDGE_LOGS:-}" ]; then
  logs=$(bash -c "$EDGE_LOGS" 2>&1 | tail -n 400)
  if [ -z "$logs" ]; then bad "EDGE_LOGS printed nothing"
  else
    grep -q '"uri"' <<<"$logs" && bad "edge log holds request URIs" || ok "edge log has no URI field"
    grep -qi '"referer"\|"headers"' <<<"$logs" && bad "edge log holds request headers" || ok "edge log has no request headers"
    if [ -n "$token" ]; then grep -qF "$token" <<<"$logs" && bad "edge log holds the pass token" || ok "edge log does not hold the pass token"; fi
    ips=$(grep -o '"client_ip":"[^"]*"' <<<"$logs" | sort | uniq -c | sort -rn | head -5 | awk '{printf "%s %s; ", $2, $1}')
    note "client_ip in the edge log (value count): ${ips:-none}"
  fi
fi

# 7. X-Forwarded-For and the API's rate limit (optional, last: it blocks your POSTs for up to a minute)
if [ "${RATE:-0}" = 1 ]; then
  a=$(xff_ip); last=""
  for _ in $(seq 31); do last=$(code -X POST -H "X-Forwarded-For: $a" "$BASE/api/deals/none/decline"); done
  if [ "$FUNNEL" = relay ]; then
    # Funnel replaces X-Forwarded-For with the visitor: all 31 count against your own address.
    c=$(code -X POST "$BASE/api/deals/none/decline")
    [ "$last" = 429 ] && [ "$c" = 429 ] && ok "forged X-Forwarded-For ignored on the public path (31st POST and a plain one -> 429)" \
      || bad "forged X-Forwarded-For: 31st -> $last, plain -> $c. A forged value reaches the API: set TRUST_PROXY=0 now"
  else
    # Tailnet requests may set the header (trusted by design). This checks that the API keys on exactly the value the
    # edge sends ({client_ip}), so on the Funnel path it keys on the visitor and not on a shared proxy address.
    b=$(xff_ip); while [ "$b" = "$a" ]; do b=$(xff_ip); done
    c=$(code -X POST -H "X-Forwarded-For: $b" "$BASE/api/deals/none/decline")
    if [ "$last" = 429 ] && [ "$c" != 429 ]; then ok "API rate limit keys on the edge's client_ip (31st POST from $a -> 429, $b -> $c)"
    elif [ "$last" = 429 ]; then bad "every address shares one bucket ($b -> 429): the API sees the edge, not client_ip"
    else bad "31 POSTs from $a -> $last (want 429)"; fi
  fi
fi

# 8. The Docker host (optional)
if [ -n "${HOST_CHECK:-}" ]; then
  if [ "$HOST_CHECK" = local ]; then l=$(ss -Htln 2>/dev/null); else l=$(ssh -o BatchMode=yes "$HOST_CHECK" ss -Htln 2>/dev/null); fi
  if [ -z "$l" ]; then bad "HOST_CHECK: could not list listening ports"
  else
    for p in 3101 18232 18233; do
      grep -qE ":$p$" <<<"$(awk '{print $4}' <<<"$l")" && bad "something listens on port $p on the host" || ok "port $p not listening on the host"
    done
    ep=${EDGE_PORT:-$port}
    lines=$(awk '{print $4}' <<<"$l" | grep -E ":$ep$")
    if [ -z "$lines" ]; then bad "edge port $ep not listening on the host"
    elif grep -qvE "^127\.0\.0\.1:$ep$" <<<"$lines"; then bad "edge port $ep listens beyond 127.0.0.1: $(tr '\n' ' ' <<<"$lines")"
    else ok "edge port $ep on 127.0.0.1 only"; fi
  fi
fi

echo "$pass ok, $failn failed"
[ "$failn" -eq 0 ]
