#!/usr/bin/env bash
# Walks one Kepil deal from payment to "released" through the demo API, printing each step and the deal pages.
# Needs the API in demo mode with escrow on and its in-memory wallet: `pnpm demo:all` (or DEMO_MODE=1 ESCROW_ENABLED=1).
#
#   pnpm demo:deal                 # a Telegram channel sale (the bot checks the new owner, then releases)
#   pnpm demo:deal username        # a personal @username sale (the bot checks that the buyer holds the name)
#   pnpm demo:deal service         # a service deal (the seller marks it delivered, the buyer confirms)
#   pnpm demo:deal service --open  # open the deal and stop: drive it from the two pages' Demo controls
#   DEMO_LANG=ru pnpm demo:deal    # the deal's terms and its links in Russian (or kk); English by default
#   API_PORT=3201 pnpm demo:deal   # or API_URL=http://127.0.0.1:3201
#
# Every step is an ordinary HTTP call; the two /api/demo routes stand in for the buyer's wallet payment and for the
# seller handing the channel or the username over in Telegram. They exist only in demo mode with the in-memory wallet.
set -euo pipefail

API="${API_URL:-http://127.0.0.1:${API_PORT:-3101}}"
OPEN=0
ARGS=()
for a in "$@"; do case "$a" in --open) OPEN=1 ;; *) ARGS+=("$a") ;; esac; done
KIND="${ARGS[0]:-channel}"
case "$KIND" in
  channel | tg_channel) KIND=tg_channel ;;
  username | tg_username) KIND=tg_username ;;
  service) ;;
  *) echo "usage: demo-deal.sh [channel|username|service] [--open]" >&2; exit 2 ;;
esac
PRICE="${DEMO_PRICE:-0.05}"
DEMO_LANG="${DEMO_LANG:-}" # en (default), ru or kk: the demo deal's terms and its links' ?lang=
case "$DEMO_LANG" in "" | en | ru | kk) ;; *) echo "DEMO_LANG must be en, ru or kk" >&2; exit 2 ;; esac
STEP_TIMEOUT="${DEMO_STEP_TIMEOUT:-120}" # seconds per wait; a demo deal releases in about 30 s

die() { printf 'demo:deal: %s\n' "$*" >&2; exit 1; }
command -v curl >/dev/null || die "curl is required"
command -v node >/dev/null || die "node is required"

# get <json> <dotted.path>: prints the value ("" when missing)
get() {
  node -e '
    let v = JSON.parse(process.argv[1]);
    for (const k of process.argv[2].split(".")) v = v == null ? undefined : v[k];
    process.stdout.write(v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));
  ' "$1" "$2"
}

# call <METHOD> <path> [json body]: prints the response body, fails on a non-2xx answer
call() {
  local out code
  out="$(mktemp)"
  if [ $# -ge 3 ]; then
    code="$(curl -sS -o "$out" -w '%{http_code}' -X "$1" -H 'content-type: application/json' --data "$3" "$API$2")" || { rm -f "$out"; die "$1 $2: the API at $API did not answer (is 'pnpm demo:all' running?)"; }
  else
    code="$(curl -sS -o "$out" -w '%{http_code}' -X "$1" "$API$2")" || { rm -f "$out"; die "$1 $2: the API at $API did not answer (is 'pnpm demo:all' running?)"; }
  fi
  local body; body="$(cat "$out")"; rm -f "$out"
  case "$code" in 2*) printf '%s' "$body" ;; *) die "$1 $2 answered $code: $body" ;; esac
}

step=0
say() { step=$((step + 1)); printf '\n%d. %s\n' "$step" "$*"; }

# wait_status <token> <status...>: polls the deal until it reaches one of the statuses, printing each change
wait_status() {
  local token="$1"; shift
  local want=" $* " last="" deadline=$((SECONDS + STEP_TIMEOUT)) dto st
  while :; do
    dto="$(call GET "/api/deals/$token")"
    st="$(get "$dto" status)"
    if [ "$st" != "$last" ]; then printf '   %-18s (%ss)\n' "$st" "$SECONDS"; last="$st"; fi
    case "$want" in *" $st "*) DTO="$dto"; return 0 ;; esac
    case "$st" in cancelled | expired | refunding | refunded | disputed) die "the deal ended up $st" ;; esac
    [ "$SECONDS" -lt "$deadline" ] || die "still '$st' after ${STEP_TIMEOUT}s, expected: $*"
    sleep 2
  done
}

health="$(call GET /api/health)"
[ "$(get "$health" demo)" = "true" ] || die "the API at $API is not in demo mode. Start it with 'pnpm demo:all'"
UNIT=ZEC; [ "$(get "$health" testnet)" = "true" ] && UNIT=TAZ
echo "API $API: network $(get "$health" network), demo mode"

say "Open a demo deal ($KIND, $PRICE $UNIT): both sides have accepted the terms"
opened="$(call POST /api/demo/deals "{\"kind\":\"$KIND\",\"price\":\"$PRICE\"${DEMO_LANG:+,\"lang\":\"$DEMO_LANG\"}}")"
DEAL_ID="$(get "$opened" dealId)"
SELLER_TOKEN="$(get "$opened" sellerToken)"
BUYER_TOKEN="$(get "$opened" buyerToken)"
SELLER_URL="$(get "$opened" seller)"
BUYER_URL="$(get "$opened" buyer)"
echo "   deal #$DEAL_ID"
echo "   seller's page: $SELLER_URL"
echo "   buyer's page:  $BUYER_URL"

DTO="$(call GET "/api/deals/$BUYER_TOKEN")"
echo "   status $(get "$DTO" status); the buyer pays $(get "$DTO" price.zec) $UNIT to the escrow address with memo $(get "$DTO" payTo.memo)"
echo "   ZIP-321 URI: $(get "$DTO" payTo.uri)"

if [ "$OPEN" = 1 ]; then
  WEB="${WEB_URL:-${SELLER_URL%%/d/*}}" # the web app the deal links point at
  # The pages open in the deal's language, so name their buttons as they show them (apps/web/lib/i18n/flow/deal-bot.ts
  # bot.* and demo.simulate.*, common.ts status.deal.held), with the English after them.
  case "$DEMO_LANG" in
    ru)
      B_PAY='"Имитировать оплату" (Simulate payment)'; B_TRANSFER='"Имитировать передачу прав" (Simulate ownership transfer)'
      B_HELD='"Деньги у Kepil" (Held by Kepil)'; B_DELIVERED='"Передано" (Delivered)'
      B_RECEIVED='"Получил, всё хорошо" (Received, all good)'; B_PROBLEM='"Есть проблема" (There'"'"'s a problem)' ;;
    kk)
      B_PAY='"Төлемді имитациялау" (Simulate payment)'; B_TRANSFER='"Иелік құқығының берілуін имитациялау" (Simulate ownership transfer)'
      B_HELD='"Ақша Kepil-де" (Held by Kepil)'; B_DELIVERED='"Тапсырылды" (Delivered)'
      B_RECEIVED='"Алдым, бәрі дұрыс" (Received, all good)'; B_PROBLEM='"Мәселе бар" (There'"'"'s a problem)' ;;
    *)
      B_PAY='Simulate payment'; B_TRANSFER='Simulate ownership transfer'; B_HELD='Held by Kepil'; B_DELIVERED='Delivered'
      B_RECEIVED='Received, all good'; B_PROBLEM="There's a problem" ;;
  esac
  echo
  echo "   The deal waits for payment. Open both pages and use their Demo controls:"
  if [ "$KIND" != service ]; then
    echo "   $B_PAY on either page, then $B_TRANSFER once it says $B_HELD."
    echo "   Kepil then releases the money to the seller (once the payment is about 15 s old)."
  else
    echo "   $B_PAY on either page, then $B_DELIVERED on the seller's page. Then, on the buyer's page,"
    echo "   $B_RECEIVED releases the money and $B_PROBLEM opens a dispute."
    echo "   Settle a dispute (release or refund) in $WEB/dashboard/deals with the dashboard token 'pnpm demo:all' printed."
  fi
  echo
  echo "   seller: $SELLER_URL"
  echo "   buyer:  $BUYER_URL"
  exit 0
fi

say "The buyer pays (simulated shielded payment into the in-memory escrow wallet)"
call POST "/api/demo/deals/$BUYER_TOKEN/simulate" '{"step":"payment"}' >/dev/null
if [ "$KIND" != service ]; then
  wait_status "$SELLER_TOKEN" awaiting_transfer
  if [ "$KIND" = tg_username ]; then
    say "The seller frees the username and the buyer sets it (simulated); the bot checks who holds it"
  else
    say "The seller hands the channel over in Telegram (simulated); the bot checks the new owner"
  fi
  call POST "/api/demo/deals/$SELLER_TOKEN/simulate" '{"step":"transfer"}' >/dev/null
else
  wait_status "$SELLER_TOKEN" in_progress
  say "The seller marks the work delivered"
  call POST "/api/deals/$SELLER_TOKEN/delivered" '{"note":"Three logo options sent in the chat"}' >/dev/null
  echo "   status $(get "$(call GET "/api/deals/$SELLER_TOKEN")" status)"
  say "The buyer confirms receipt"
  call POST "/api/deals/$BUYER_TOKEN/confirm" '{}' >/dev/null
fi

say "Kepil releases the money to the seller (waits for the payout transaction to confirm)"
wait_status "$SELLER_TOKEN" released

say "Done"
echo "   status:   $(get "$DTO" status); the seller gets $(get "$DTO" sellerGets.zec) $UNIT (price $(get "$DTO" price.zec), fee $(get "$DTO" fee.zec))"
echo "   payout:   $(get "$DTO" payout.kind), $(get "$DTO" payout.status), txid $(get "$DTO" payout.txid)"
echo "   timeline: $(node -e 'const d = JSON.parse(process.argv[1]); process.stdout.write((d.timeline || []).map((e) => e.type).join(" → "))' "$DTO")"
echo
echo "   Open the deal pages:"
echo "   seller: $SELLER_URL"
echo "   buyer:  $BUYER_URL"
