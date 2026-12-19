# Architecture: Qaqpa + Kepil + Esep

> Planning document written on 19 Dec 2026 before the build; where it differs from the code, the code and README win.

**As built.** One process, `apps/server`: the HTTP API on Hono (`apps/server/src/http/app.ts`), the grammY bot (`apps/server/src/bot/`) and the jobs (`apps/server/src/jobs/scheduler.ts`), on Node's built-in `node:sqlite` with hand-written SQL in `packages/core/src/schema.sql`. There is no `apps/worker`, no Drizzle or better-sqlite3 and no Next.js API; the web app (`apps/web`, Next.js 16) shows the pages and forwards `/api` to the server. Compose has no `chain` profile: `infra/docker-compose.yml` runs the server and `infra/docker-compose.chain.yml` adds `zecd-watch` and `zecd-escrow` ([../deploy.md](../deploy.md)). Notes marked *As built* below say where else the code differs. Deals (escrow) have their own spec in [deals.md](deals.md); this file shows where they plug in.

How the requirements in [tz.md](tz.md) are built. The facts about zecd, ZIP-321, testnet and Overpay come from our research notes on the Zcash payment stack and on Overpay (private), which hold the sources and the reasons behind each choice. What we later checked against live testnet daemons is in [docs/zcash.md](../zcash.md).

## 1. Overview

```mermaid
flowchart LR
  subgraph SUB["Subscriber"]
    TG["Telegram app"]
    WAL["Zcash wallet: Zingo / Zodl (formerly Zashi)"]
    BR["Browser"]
  end
  subgraph SRV["Creator's server: docker compose"]
    WEB["web: Next.js checkout, pass page, dashboard, Esep, API"]
    WRK["worker: grammY bot, poller, settler, lifecycle jobs"]
    DB[("SQLite, WAL mode")]
    ZECD["zecd 0.11.0-rc1, watch-only UFVK"]
  end
  LWD["testnet.zec.rocks lightwalletd"]
  NBK["nationalbank.kz USD/KZT"]
  CG["CoinGecko ZEC/USD"]
  OP["Overpay: AI inference + credits"]
  TGAPI["Telegram Bot API"]

  TG -- "join request" --> TGAPI
  TGAPI <-- "long polling" --> WRK
  BR -- "checkout / pass page" --> WEB
  WAL -- "shielded payment" --> LWD
  ZECD -- "compact blocks" --> LWD
  WRK -- "JSON-RPC" --> ZECD
  WEB --- DB
  WRK --- DB
  WEB -- "rates" --> NBK
  WEB -- "rates" --> CG
  WEB -- "Esep report" --> OP
```

- **One creator per instance.** The creator runs the whole stack with their own bot token and their own UFVK (a dedicated account used only for this channel). Funds never pass through Qaqpa.
- **The worker is the only writer of receipts and pass state.** The web app creates passes and quotes and reads everything. In DEMO_MODE it can also insert a simulated receipt. That keeps the money logic in one loop. *As built:* the jobs inside the one server process write receipts and pass state; the HTTP API creates passes and quotes.

## 2. Stack and repo layout

| Part | Choice | Why |
| --- | --- | --- |
| Language | TypeScript, Node 22 | One language for the whole team; Node 22 is on Tair's Mac |
| Monorepo | pnpm workspaces (`corepack enable`) | *As built:* `apps/server` and `packages/core` share types and DB code; `apps/web` keeps its own copy of the API types (`apps/web/lib/dto.ts`) |
| Web | Next.js (App Router), Tailwind, shadcn/ui, `motion`, `@react-three/fiber` + `drei` (landing only), `qrcode` 1.5.4 | Fast to build; Amina's components (React Bits, 21st.dev) are React + Tailwind. *As built:* `apps/web` uses Next.js 16, Tailwind 4, shadcn/ui (Radix), `motion`, three.js without `@react-three/fiber` (the coin) and `qrcode` 1.5.4; the API is Hono in `apps/server` |
| Bot | grammY, long polling | No public webhook needed, so it works from the home server |
| DB | *As built:* SQLite through Node's built-in `node:sqlite` (Node 22.13 or newer), hand-written SQL in `packages/core/src/schema.sql`, WAL mode, one file. The plan was better-sqlite3 with Drizzle | Zero ops; one process |
| Validation | zod | API input, env, and the AI's JSON output |
| Zcash | zecd `ghcr.io/zecrocks/zecd:0.11.0-rc1` (pinned), JSON-RPC through `fetch` | The only option verified on testnet after NU8 (stack report §3). Fallback: zcash.js 2.0.1 with the one-line patch |
| AI | `@overpay/sdk@0.0.2` (pinned exactly), model `openai/gpt-5-mini` | Overpay challenge; `FakeOverpay` for DEMO_MODE and tests |
| Tests | vitest; a fake zecd JSON-RPC server (`packages/core/test/fake-zecd-server.ts`); in-memory wallets and Telegram; recorded NBK and CoinGecko fixtures | Runs in CI without the network |

*As built:*

```
qaqpa/
├─ apps/
│  ├─ server/              one process: src/http/app.ts (Hono API), src/bot/ (grammY), src/jobs/scheduler.ts, src/main.ts, scripts/
│  └─ web/                 Next.js web app: app/ (pages), components/, lib/api.ts (the only API caller), mocks/
├─ packages/
│  └─ core/                src/{schema.sql,db,config,zecd,zip321,rates,money,passes,receipts,deals,terms,retention,ledger,esep,tax-kz,overpay,texts,...}.ts + test/
├─ infra/
│  ├─ Dockerfile                 the server image
│  ├─ docker-compose.yml         the server
│  └─ docker-compose.chain.yml   zecd-watch and zecd-escrow
├─ docs/                   how-it-works, zcash, privacy, security, deploy, demo-script, api-examples/, spec/
├─ .env.example
└─ README.md               official buildz.cash template
```

## 3. Flows

### 3.1 Join and pay (primary flow)

```mermaid
sequenceDiagram
  autonumber
  actor S as Subscriber
  participant T as Telegram
  participant W as worker (bot)
  participant DB as SQLite
  participant Web as web
  participant Z as zecd
  S->>T: taps join-request link, "Request to join"
  T->>W: chat_join_request(user_id, user_chat_id)
  W->>DB: create pass (index j, address, token, tg_user_id), quote (30 min)
  W->>T: sendMessage(user_chat_id, "Pay privately: https://…/p/<token>")
  S->>Web: opens /p/<token>
  Web->>DB: read pass + quote
  Web-->>S: ₸ price, ZEC amount, ZIP-321 QR
  S->>S: pays from wallet (shielded)
  loop every 10 s
    W->>Z: listsinceblock(cursor, 3)
    Z-->>W: receive {txid, vout, amount, confirmations, diversifier_index=j}
    W->>DB: upsert receipt; settle when confirmations ≥ 1
  end
  W->>T: approveChatJoinRequest(chat, user_id)
  W->>T: DM "Welcome, valid until …, renew: /p/<token>"
  Web-->>S: page polls every 3 s → "You're in"
```

### 3.2 Fallback: pay first, then claim (F-BOT-6)

`/join/<plan>` (public page) → create pass without a Telegram ID → pay → page shows "Open in Telegram" = `t.me/<bot>?start=<token>` → bot binds `tg_user_id` → `createChatInviteLink(member_limit: 1, expire_date: +1 h)` → DM with the link → `chat_member` update confirms the join.

*As built* (`bindTelegram` in `packages/core/src/passes.ts`, `handleMemberJoined` in `apps/server/src/bot/handlers.ts`): the invite expires at the earlier of 1 hour and the pass's access end (`expires_at` plus grace), is reused while more than 10 minutes of it are left, and a pass gets at most 3 (`PASS_INVITE_CAP`); after that, or when Telegram refuses a new one, the DM carries the plan's join-request link, which the bot approves only for the bound account. An account already in the channel gets no link. Anyone else who joins through a pass's invite is removed. The kv `passinvite:<id>` keeps the link, its end and a count, no Telegram ID. A pass bound to another Telegram account is refused.

### 3.3 Renew, remind, remove

```mermaid
stateDiagram-v2
  [*] --> awaiting: pass created
  awaiting --> seen: mempool receipt
  seen --> partial: mined, credit < price
  awaiting --> partial: mined, credit < price
  seen --> active: mined, credit ≥ price
  partial --> active: top-up, credit ≥ price
  active --> active: payment (extends)
  active --> grace: now > expires_at
  grace --> active: payment
  grace --> expired: now > expires_at + grace (kick, forget tg id)
  expired --> active: late payment (rejoin via F-BOT-6)
```

- **Reminders:** at `expires_at − offset`, for each offset in `REMINDER_OFFSETS_SEC` (default `259200,86400`; demo `180,60`), sent only if `offset < period`.
- **Removal:** `banChatMember(chat, user, until_date = now + 60)` then `unbanChatMember(only_if_banned)`, so the user can come back after paying. *As built* (`apps/server/src/bot/notifier.ts`): skipped while the same account holds another pass that gives access to the channel, or once the channel was handed over in a Kepil sale or has a new owner. A removal Telegram refuses keeps the Telegram IDs and is retried, up to an hour apart, for about a week (200 tries); the creator is told at most once a day per plan. Then the IDs are cleared.

### 3.4 Esep report

```mermaid
sequenceDiagram
  actor C as Creator
  participant Web as web
  participant DB as SQLite
  participant OP as Overpay
  C->>Web: /dashboard/esep, month = Dec 2026, regime = self-employed, lang = ru
  Web->>DB: receipts (≥ 1 conf) in period, with stored rates
  Web->>Web: compute totals and tax in code (ai-and-tax.md §2)
  Web-->>C: "What the AI sees" (exact JSON)
  C->>Web: Generate
  Web->>OP: placeAndPay(inference, gpt-5-mini, system + payload, authorizationCents 5)
  OP-->>Web: JSON text + charged_cents
  Web->>Web: zod-validate; reject if tax base or tax differs, or the text names a tenge amount not in the payload
  Web->>DB: ai_runs(cost, payload hash, output)
  Web-->>C: report + CSV + print view
```

## 4. Data model (SQLite)

Money is integers only: **zat** for ZEC (1 ZEC = 10⁸ zat) and **tiyn** for tenge (1 ₸ = 100 tiyn). Times are Unix seconds in UTC. The tax date is computed in Asia/Almaty (UTC+5).

```sql
CREATE TABLE plans (
  id INTEGER PRIMARY KEY, slug TEXT UNIQUE NOT NULL, title TEXT NOT NULL,
  chat_id TEXT NOT NULL, invite_link TEXT,                 -- join-request link made by the bot
  price_tiyn INTEGER NOT NULL, period_sec INTEGER NOT NULL, grace_sec INTEGER NOT NULL,
  active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL
);
CREATE TABLE passes (
  id INTEGER PRIMARY KEY, plan_id INTEGER NOT NULL REFERENCES plans(id),
  addr_index INTEGER UNIQUE NOT NULL,                      -- ≥ ADDRESS_INDEX_OFFSET (1000)
  address TEXT NOT NULL,                                   -- z_getaddressforaccount [0,["orchard"],addr_index]
  token TEXT UNIQUE NOT NULL,                              -- as built: stored as is (not hashed), so the bot can resend the link
  tg_user_id TEXT, tg_user_chat_id TEXT, join_request_pending INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,                                    -- awaiting|seen|partial|active|grace|expired
  expires_at INTEGER, credit_tiyn INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE TABLE quotes (
  id INTEGER PRIMARY KEY, pass_id INTEGER NOT NULL REFERENCES passes(id),
  zat INTEGER NOT NULL, price_tiyn INTEGER NOT NULL,
  zec_usd_micros INTEGER NOT NULL, usd_kzt_micros INTEGER NOT NULL, -- rate × 10⁶
  created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL
);
CREATE TABLE receipts (
  txid TEXT NOT NULL, vout INTEGER NOT NULL,
  addr_index INTEGER, pass_id INTEGER REFERENCES passes(id),   -- NULL pass = "other income"
  zat INTEGER NOT NULL, confirmations INTEGER NOT NULL, block_height INTEGER,
  seen_at INTEGER NOT NULL, mined_at INTEGER,
  memo TEXT,                                               -- stored; not used for matching, not shown, not sent to the AI
  settle_tiyn INTEGER,                                     -- value used for access (locked quote rate if inside the window)
  value_tiyn INTEGER, zec_usd_micros INTEGER, usd_kzt_micros INTEGER, rate_date TEXT, rate_sources TEXT, -- accounting value
  applied INTEGER NOT NULL DEFAULT 0, simulated INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (txid, vout)
);
CREATE TABLE rates (date TEXT, pair TEXT, value_micros INTEGER, source TEXT, fetched_at INTEGER, stale INTEGER DEFAULT 0, PRIMARY KEY (date, pair));
CREATE TABLE ai_runs (
  id INTEGER PRIMARY KEY, kind TEXT, period_from TEXT, period_to TEXT, lang TEXT, regime TEXT,
  model TEXT, payload_sha256 TEXT, output_json TEXT, cost_cents INTEGER, simulated INTEGER, created_at INTEGER
);
CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT);              -- zecd cursor, last height, bot state
CREATE TABLE events (id INTEGER PRIMARY KEY, ts INTEGER, type TEXT, pass_id INTEGER, data TEXT); -- audit, no personal data
```

Plans: `period_sec` is NULL for a **lifetime** plan (F-PASS-9). `plans` gains `max_periods INTEGER DEFAULT 1` (F-PASS-7: the checkout offers 1, 3 or 12 up to this). Deals add the `deals` and `deal_payouts` tables, `receipts.wallet`, `receipts.deal_id` and `events.deal_id` ([deals.md §8](deals.md)).

## 5. Money rules

1. **Quote.** `zat = ceil(price_tiyn / 100 / (zec_usd × usd_kzt) × 10⁸)`. Valid for 30 min, and refreshed on demand.
2. **Receipts count from 1 confirmation.** A confirmation-0 receipt only sets `seen`. A receipt with negative confirmations that was not applied yet is deleted (`receipt.dropped`). *As built:* an applied one keeps its row with confirmations −1, leaves every sum and is logged (`receipt.reorged`); access already granted stays.
3. **Settle value:**
   - If `seen_at ≤ quote.expires_at`, use the quote's locked rate, so the subscriber isn't punished by price moves within the 30 minutes.
   - Otherwise use the rate on the receipt's day.
   - Add the value to `credit_tiyn`.
4. **Grant.** While `credit_tiyn ≥ price_tiyn × 0.98`: set `expires_at = max(now, expires_at) + period` and `credit_tiyn −= price_tiyn` (floored at 0).
   - The 2% tolerance covers rounding and wallet fee quirks.
   - Overpayment stays in credit for the next period.
5. **Accounting value.** For the ledger, Esep and exports, every receipt also stores `value_tiyn` at the **official** rates for its day: CoinGecko ZEC/USD for that date × the National Bank's USD/KZT for that date. If the date has no NBK rate, use the latest published one before it, up to 7 days back. Each receipt records both rates and their sources.
6. **Other income.** A receipt to an index with no pass is kept with `pass_id = NULL`. Esep includes it as "other income". Its memo is stored but not used.
7. **Testnet label.** When `NETWORK=testnet`, every ₸ figure carries "valued at the mainnet price for illustration".

## 6. Who sees what (goes into the README as is)

| Party | Sees | Never sees |
| --- | --- | --- |
| Anyone looking at the chain | that a shielded transaction happened, and its fee | sender, receiver, amount, memo |
| Telegram | channel membership, and the bot's messages to the user, which carry the tenge price, the exact ZEC amount, the pass address and when the payment was seen | which wallet sent the payment |
| The creator's Qaqpa server | pass number, amount, time; the subscriber's Telegram ID **until the pass expires** (*as built:* a never-paid pass loses it 30 days after its last activity); the creator's own account history (it holds a UFVK) | the payer's wallet, address, balance or other transactions |
| The creator (dashboard) | members' count, payments per pass number, totals in ZEC and ₸ | Telegram IDs in the ledger, payers' wallets |
| The AI model (through Overpay) | per-payment rows (date, plan, ZEC, ₸) and totals for the chosen period | addresses, txids, Telegram IDs, memos |
| The accountant | the income ledger (CSV), or all incoming payments if given the UIVK | the creator's spending, payers' identities |
| Overpay | inference requests and the creator's top-ups to the allowance address | subscribers |
| The rate APIs (NBK, CoinGecko) | the server's IP and the dates it asks about | anything about payments |
| **Deals:** the escrow operator, buyer, seller, Telegram and AI | see [deals.md §11](deals.md) | |

## 7. Interfaces

### 7.1 HTTP API (*as built:* Hono, `apps/server/src/http/app.ts`; the plan was Next.js route handlers)

Public:

| Method and path | Body or query | Returns |
| --- | --- | --- |
| `POST /api/passes` | `{ planSlug }` | `{ token, url }` (rate-limited) |
| `GET /api/passes/:token` | — | `{ status, plan, expiresAt, creditTiyn, quote: { zat, zec, kzt, uri, expiresAt }, remaining: { zat, uri } \| null, payments: [{ at, zec, confirmations }], testnet }` |
| `POST /api/passes/:token/quote` | — | a new quote |
| `POST /api/passes/:token/forget` | — | *As built:* `204` (also for a link already forgotten); `401` for a pass a Telegram account holds (deleted with `/forget` in the bot or in the Mini App); `409` while the pass gives access or a payment to it is confirming; `404` |
| `POST /api/deals/:token/forget` | — | *As built:* `200 { dealId, role, already, refundAddressKept }`; `401` for a side a Telegram account holds (`/forget` in the bot); `409` while the deal is open or its payout is unconfirmed; `404` ([privacy.md](../privacy.md)) |
| `POST /api/demo/simulate` (DEMO_MODE only) | `{ token, zec? }` | `{ txid }` |
| `GET /api/health` | — | *As built:* ok flags, network, testnet and demo flags, zecd height and scan lag, `bot: { ok, lastPollSecAgo }`, `jobs: { ok, stale }` (503 when the bot or a job is stale); the escrow balance and the Overpay credit are only in the admin `GET /api/admin/health` ([api-contract.md](api-contract.md)) |

Admin (`Authorization: Bearer $ADMIN_TOKEN`):

| Method and path | Purpose |
| --- | --- |
| `GET /api/admin/summary?month=2026-12` | Tiles (F-DASH-2) |
| `GET /api/admin/ledger?from&to` | Ledger rows (F-DASH-3) |
| `GET/POST /api/admin/plans` | List or create plans (the worker makes the invite link) |
| `GET /api/admin/esep/payload?from&to&regime&lang` | The exact AI payload (F-ESEP-1) |
| `POST /api/admin/esep/report` | Runs Esep (F-ESEP-2) |
| `GET /api/admin/export.csv?from&to` | CSV (F-ESEP-5) |
| `GET /api/admin/overpay` (P1, not built) | Credit balance, allowance address, ZIP-321 URI |
| `GET /api/admin/health`, `GET /api/admin/deals`, `POST /api/admin/deals/:id/resolve` | *As built:* full health; deals list; release, refund, `retry_payout`, or `abandon_payout` for a sent payout unmined after 3 hours |

### 7.2 Pages

`/` landing · `/d/[token]` deal page (two roles) · `/dashboard/deals` · `/join/[plan]` public plan page (fallback flow) · `/p/[token]` checkout and pass page (one page, two states) · `/dashboard` tiles · `/dashboard/ledger` · `/dashboard/plans` · `/dashboard/esep` · `/dashboard/esep/print` · `/accountant` (P1, static guide). *As built* (`apps/web/app`): all of these except `/join/[plan]` and `/accountant`, plus `/start`, `/how-it-works`, `/privacy`, `/creators`, `/terms`, `/status` and `/styleguide`.

### 7.3 Worker jobs

*As built* (`apps/server/src/jobs/scheduler.ts`): `passes` (poll and settle) and `deals` (escrow poll, settle, owner checks, deadlines, payouts) every `POLL_INTERVAL_SEC` (10 s; 3 s in demo mode), `lifecycle` every 30 s (5 s in demo mode), `notifier` every 2 s, `retention` hourly. Rates are fetched on demand, with no job of their own.

| Job | Every | Does |
| --- | --- | --- |
| `poll` | 10 s | `listsinceblock(cursor, 3)`; upsert receipts; update confirmations; save `lastblock` as the cursor |
| `settle` | after each poll | applies receipts with ≥ 1 confirmation, using the §5 rules; emits `pass.activated` |
| `lifecycle` | 30 s | active→grace→expired transitions, reminders, removals, forgetting Telegram IDs |
| `rates` | hourly, and on demand | warms today's NBK and CoinGecko cache |
| `bot` | long polling | `chat_join_request`, `/start <token>`, `chat_member`, `my_chat_member`, `/stats`; `channel_post` for P1 "Ask the channel". *As built:* the commands are `/start`, `/deal`, `/deals`, `/esep`, `/forget`, `/cancel` and `/help` (no `/stats`), and there is no `channel_post`; each user's updates run in order on their own queue, join requests on a separate queue per user (`createLanes` in `apps/server/src/bot/bot.ts`); `chat_member` removes anyone who joined through another person's pass invite |

Deal jobs (`deal_poll`, `deal_settle`, `deal_verify`, `deal_deadlines`, `deal_payout`, `retention`) and deal API routes are in [deals.md §9](deals.md).

Bot setup: the bot is an **admin of the private channel** with *Invite users via link* and *Ban users*. `allowed_updates` must include `chat_join_request` and `chat_member`.

## 8. External services

### 8.1 zecd (watch-only, for passes; the escrow spending wallet is in [deals.md §10](deals.md))

- One-time init: `zecd --datadir /data --testnet --server zecrocks init --ufvk "$UFVK" --birthday "$BIRTHDAY"`.
- Daemon: RPC only on the compose network.
- Addresses: `z_getaddressforaccount [0, ["orchard"], index]`, with indexes above 1000 (the first pass gets 1001). **Never call `getnewaddress`.**
- Amounts arrive as JSON numbers with 8 decimals: convert with `Math.round(amount * 1e8)` to `bigint`.
- Full client, init commands and smoke test: our stack report, §3 and §11 (private). The client in the code is `packages/core/src/zecd.ts`.

### 8.2 ZIP-321

One payment per URI: `zcash:<address>?amount=<decimal>&message=<pct-encoded>`. Matching is by address, because wallets may drop the memo. *As built:* the link carries a base64url memo (`Pass 1001`, `Kepil 7`) as a convenience for the payer. Use the tested 10-line builder in our stack report, §5 (private). The builder in the code is `packages/core/src/zip321.ts`. Always show the copy fields next to the QR, since `zcash:` links may not open from Telegram's in-app browser.

### 8.3 Rates

- **NBK:** `GET https://nationalbank.kz/rss/get_rates.cfm?fdate=DD.MM.YYYY` → XML `<item><title>USD</title><description>…</description>`. Checked today: it returns `<date>18.12.2026</date>`.
- **CoinGecko:**
  - live: `GET https://api.coingecko.com/api/v3/simple/price?ids=zcash&vs_currencies=usd,kzt` (checked: `usd 678.87, kzt 316073` at 15:03);
  - by date: `GET /api/v3/coins/zcash/history?date=DD-MM-YYYY&localization=false` (checked: HTTP 200).
  - Add a free demo API key header if it starts rate-limiting (**UNVERIFIED** whether it's needed).
- **The quote** uses CoinGecko ZEC/USD × NBK USD/KZT, so the checkout and the ledger use the same formula.

### 8.4 Overpay

- Server side only. Use `new Client({ baseUrl, token: OVERPAY_TOKEN })` and `placeAndPay` on the inference listing `7d695e95-6c9c-5a26-a685-57fec7f8bfad`, then `stream` or `wait`.
- Record `charged_cents`. Map `InsufficientCredits` to "top up AI" on the dashboard.
- The adapted snippet is in our Overpay research notes, §5 (private) (**UNVERIFIED at runtime**, so test it in the first hours). The client in the code is `packages/core/src/overpay.ts`.
- Give the developer key a **daily spend limit** (e.g. $3/day) when Tair creates it.
- Allowance address (P1): `execute({ method: "GET", path: "/api/v1/merchant_credits/allowance_address" })`.

## 9. Configuration (`.env.example`)

The values below are examples; `PLACEHOLDER` marks one you must replace. *As built:* `.env.example` lists every variable the server reads, with `ADMIN_TOKEN` empty, and the server runs on `API_PORT` 3101. `ZECD_UFVK` and `ZECD_BIRTHDAY` are commented out there, because they are needed only once to set up the watch-only zecd ([../deploy.md](../deploy.md)); the server never reads them.

```dotenv
NETWORK=testnet                     # testnet | mainnet (P1, Tair decides)
DEMO_MODE=0                         # 1 = simulated payments + FakeOverpay + seed data
PUBLIC_BASE_URL=http://localhost:3100
ADMIN_TOKEN=change-me-long-random
DATABASE_PATH=/data/qaqpa.db

ZECD_URL=http://zecd:18232/
ZECD_RPC_USER=qaqpa
ZECD_RPC_PASSWORD=change-me
ZECD_UFVK=uviewtest1PLACEHOLDER     # setup only (zecd init); dedicated account
ZECD_BIRTHDAY=0
ADDRESS_INDEX_OFFSET=1000

TELEGRAM_BOT_TOKEN=000000:PLACEHOLDER
TELEGRAM_CHANNEL_ID=-100PLACEHOLDER
REMINDER_OFFSETS_SEC=259200,86400

OVERPAY_BASE_URL=https://overpay.com
OVERPAY_TOKEN=op_PLACEHOLDER
OVERPAY_MODEL=openai/gpt-5-mini
OVERPAY_MAX_CENTS_PER_CALL=5

DEFAULT_LANG=ru

# Kepil (deals, escrow) — see spec/deals.md
ESCROW_ENABLED=1
ESCROW_ZECD_URL=http://zecd-escrow:18232/
ESCROW_ZECD_RPC_USER=kepil
ESCROW_ZECD_RPC_PASSWORD=change-me
ESCROW_FEE_BPS=100                  # 1%
ESCROW_MIN_FEE_ZAT=10000
ESCROW_MAX_DEAL_ZAT=100000000       # 1 TAZ on testnet
ESCROW_MAX_OPEN_ZAT=300000000
ESCROW_PAY_WINDOW_SEC=3600
ESCROW_ACCEPT_WINDOW_SEC=172800     # demo: 120
DATA_RETENTION_DAYS=30
RETENTION_PARTIAL_DAYS=30           # partly paid passes forget Telegram ids after this much quiet
RETENTION_TEXT_DAYS=30              # memos, delivery notes, dispute text: this long after a pass or deal closes
```

`.env` is git-ignored. Real keys, the UFVK, the bot token and the Overpay key live only in `.env` on the machine that runs the stack. The escrow wallet's seed is not in `.env` at all: it lives in the `zecd-escrow` volume and on Tair's offline note.

## 10. Deployment (Tair decides)

- **Default:** Tair's home server, private over Tailscale.
  - `hs new qaqpa node`, or copy `infra/docker-compose.yml` to `~/projects/qaqpa` and run `docker compose --profile chain up -d`. *As built:* `infra/docker-compose.yml` for the server and `infra/docker-compose.chain.yml` for the two zecd wallets, no profile ([../deploy.md](../deploy.md)).
  - Web on port 3100. *As built:* the web app listens on `127.0.0.1:3100` and the API on `127.0.0.1:3101`. The team's phones on Tailscale can open the checkout for the video.
- The bot uses long polling, so no inbound port is needed.
- **Public URL:** only with Tair's OK (`hs publish 3100` or a tunnel). It isn't needed for the video or for judging: judges run DEMO_MODE locally.
- zecd needs about 1 GB of RAM and a volume. Initial sync from a recent birthday takes minutes on testnet.

## 11. Testing

| Layer | What | How |
| --- | --- | --- |
| Unit (core) | ZIP-321 builder against the spec's vectors; quote rounding; settle rules (under, over, late, prepay, lifetime); state machine; deal rules from [deals.md §13](deals.md); NBK XML parser; tax calculation (ai-and-tax.md §2); Esep output validation | vitest |
| Integration | poll → settle → activate, against a **fake zecd** JSON-RPC server serving scripted `listsinceblock` pages, including a reorg re-report | vitest, `packages/core/test/fake-zecd-server.ts` |
| AI | `FakeOverpay` with a stubbed answer; a test that a wrong number in the AI answer is rejected | vitest |
| Manual end-to-end (testnet) | S1–S4 from tz.md with two Zingo wallets and a 10-minute demo plan | [../demo-script.md](../demo-script.md) and the README's demo steps |
| CI | GitHub Actions on Node 22: `pnpm i --frozen-lockfile`, typecheck, test (no lint step) | `.github/workflows/ci.yml` |

## 12. First hour

Before any product code, run the **smoke test** from our stack report, §11 (private). What we ran on 19 Dec is in [docs/zcash.md §8](../zcash.md#8-what-we-checked-on-the-live-testnet-19-dec-2026). The steps:

1. a Zingo testnet wallet gives a UFVK;
2. zecd init;
3. paste the address at index 1001 into the faucet;
4. pay index 1002 from a second wallet with a memo;
5. check that `listsinceblock` shows both with the right `diversifier_index`;
6. the escrow send test from [deals.md §10](deals.md): `z_sendmany` from the escrow wallet reaches Zingo with a memo.

In parallel, check Overpay: one real `placeAndPay` call with the developer key. Both checks feed the kill criteria in our proposal, §3.4 (private).
