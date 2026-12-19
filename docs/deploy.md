# Run and self-host Qaqpa

Qaqpa is one Node process (`apps/server`: HTTP API, Telegram bot, jobs) with one SQLite file, plus the web app (`apps/web`), a Next.js process that shows the pages and forwards `/api` to the server. The real testnet setup adds two zecd wallets. Running the server with pnpm on the host is the main path and the way our live testnet server runs; Docker is an alternative. Anything marked **untested** we have not run.

## 1. Run with pnpm (main path)

Needs Node.js 22.13 or newer (the server uses the built-in `node:sqlite`; we run 22.23) and corepack.

```bash
corepack enable && pnpm install
cp .env.example .env           # DEMO_MODE=1: in-memory wallet, bot and AI
pnpm demo                      # API on http://127.0.0.1:3101
curl -s localhost:3101/api/health
```

Real testnet: set up the two wallets (section 3), then in `.env` set `DEMO_MODE=0`, `ADMIN_TOKEN` (24+ random characters, `openssl rand -hex 24`), `ZECD_URL=http://127.0.0.1:18232/`, `ESCROW_ZECD_URL=http://127.0.0.1:18233/`, both RPC passwords, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHANNEL_ID` and `OVERPAY_TOKEN`. Start with `pnpm start`. The database lands in `apps/server/data/qaqpa.db`, because `DATABASE_PATH` is relative to `apps/server`. `/api/health` shows `zecd.ok`, the block height and `escrow.ok` once the wallets answer; `bot` and `jobs` say whether the long poll and the jobs are fresh, and it answers 503 when one is stale. `escrow.ok` is true when the escrow wallet answers and its spendable balance covers every open deal it could pay out now: deals whose funding has 10 confirmations and whose payout has not left (no payout row, a `failed` one, or one not yet handed to `z_sendmany`). A deal funded in the last 10 blocks does not count yet, because zecd does not count its notes as spendable. A `failed` payout counts as owed until the operator deals with it. `/api/admin/health` also gives `spendableZec` and `openDealsZec`, the total held for all open deals; the two can differ while `escrow.ok` is true.

The web app (`apps/web`, Next.js) runs as a second process next to the server:

```bash
pnpm --filter web dev                                   # http://127.0.0.1:3100 on sample data
NEXT_PUBLIC_USE_MOCKS=0 pnpm --filter web dev           # real data from the server
pnpm --filter web build && pnpm --filter web start      # production build, real data, 127.0.0.1:3100
```

The browser calls `/api` on the web app, and Next forwards it to `http://127.0.0.1:3101` (set `API_HOST` and `API_PORT` in the web app's environment if the server listens elsewhere). `next dev` uses the sample data in `apps/web/mocks` unless `NEXT_PUBLIC_USE_MOCKS=0`; a production build uses the server unless `NEXT_PUBLIC_USE_MOCKS=1`. Set `PUBLIC_BASE_URL` in `.env` to the address people open the web app at, because the bot's page links start with it.

## 2. Run with Docker

The whole stack behind one TLS proxy (edge, web, server and both wallets) is `compose.yaml` at the repo root; how we run it for the judges is in [production.md](production.md), section 11. The files below run the server alone.

```bash
cp .env.example .env
docker compose -f infra/docker-compose.yml up -d --build      # demo: the server only
```

`infra/docker-compose.yml` takes everything from `.env` except four values it sets itself: `API_HOST=0.0.0.0` and `API_PORT=3101` inside the container, `DATABASE_PATH=/data/qaqpa.db` on the `server-data` volume, and `TRUST_PROXY=0` (section 4). The image runs as the `node` user, which owns `/data`.

For the real testnet setup, `infra/docker-compose.chain.yml` adds `zecd-watch` and `zecd-escrow` and points the server at them (`http://zecd-watch:18232/`, `http://zecd-escrow:18232/`). Their RPC stays on the compose network. Define a shortcut, create the wallets once (section 3), then start:

```bash
qdc() { docker compose --env-file .env -f infra/docker-compose.yml -f infra/docker-compose.chain.yml "$@"; }
qdc up -d --build
```

`--env-file .env` is required: the chain file reads the RPC users and passwords from it, and Compose would otherwise look for `infra/.env`.

## 3. The two zecd wallets

Both run zecd 0.11.0-rc1 as light clients. `--server zecrocks` makes zecd read blocks from the public testnet lightwalletd at `testnet.zec.rocks`, so no Zebra node is needed. zecd locks its data folder: run `init` before the daemon starts, and never point two zecd processes at one volume.

- **Watch-only (passes).** Holds only the creator's unified full viewing key (UFVK, `uviewtest1...`) and cannot spend. Take it, with its birthday height, from a wallet account used only for this channel. Keep it out of the repo and chats: it shows that account's whole history.
- **Escrow (Kepil).** A spending wallet created by zecd. `init` prints its 24-word mnemonic once; write it down offline and never put it in `.env`. The volume holds the encrypted seed together with the key that opens it, so treat the volume like the seed. Testnet only.

With pnpm, run zecd with plain Docker and publish RPC on loopback, as our live setup does:

```bash
set -a; . ./.env; set +a                                  # RPC users and passwords from .env
export ZECD_UFVK='uviewtest1...' ZECD_BIRTHDAY=<height>   # setup only, never read by the server
# the second -v makes a fresh volume writable for zecd's user 10001 on Linux (only /var/lib/zecd is its own)
docker run --rm -v qaqpa-zecd-watch:/data -v qaqpa-zecd-watch:/var/lib/zecd ghcr.io/zecrocks/zecd:0.11.0-rc1 \
  --datadir /data --testnet --server zecrocks init --ufvk "$ZECD_UFVK" --birthday "$ZECD_BIRTHDAY"
docker run --rm -v qaqpa-zecd-escrow:/data -v qaqpa-zecd-escrow:/var/lib/zecd ghcr.io/zecrocks/zecd:0.11.0-rc1 \
  --datadir /data --testnet --server zecrocks init
docker run -d --name qaqpa-zecd-watch --restart unless-stopped -p 127.0.0.1:18232:18232 \
  -v qaqpa-zecd-watch:/data -e ZECD_RPC_PASSWORD="$ZECD_RPC_PASSWORD" ghcr.io/zecrocks/zecd:0.11.0-rc1 \
  --datadir /data --testnet --server zecrocks --rpcuser "$ZECD_RPC_USER" --rpcbind 0.0.0.0 --rpcport 18232
docker run -d --name qaqpa-zecd-escrow --restart unless-stopped -p 127.0.0.1:18233:18232 \
  -v qaqpa-zecd-escrow:/data -e ZECD_RPC_PASSWORD="$ESCROW_ZECD_RPC_PASSWORD" ghcr.io/zecrocks/zecd:0.11.0-rc1 \
  --datadir /data --testnet --server zecrocks --rpcuser "$ESCROW_ZECD_RPC_USER" --rpcbind 0.0.0.0 --rpcport 18232
```

With Compose, export `ZECD_UFVK` and `ZECD_BIRTHDAY` the same way, run the two `init` steps through `qdc run` (the shortcut from section 2), then `qdc up -d --build`:

```bash
qdc run --rm zecd-watch --datadir /data --testnet --server zecrocks init --ufvk "$ZECD_UFVK" --birthday "$ZECD_BIRTHDAY"
qdc run --rm zecd-escrow --datadir /data --testnet --server zecrocks init
```

## 4. Ports: what is public

| Port | What | Bind |
| --- | --- | --- |
| 3101 | Qaqpa API | `127.0.0.1` only, with pnpm and with Docker |
| 18232, 18233 | zecd RPC, watch and escrow (pnpm setup) | `127.0.0.1` only; in Compose not published at all |
| 3100 | Web app (`apps/web`), which forwards `/api` to 3101 | `127.0.0.1` only (`next dev` and `next start` both bind it); public only through a TLS proxy |

- The bot uses long polling, so Telegram needs no inbound port. The bot can carry the whole payment ("Pay right here" for a pass and for a deal's buyer), so nothing needs to be public: keep everything on loopback, and open the web pages on the same machine.
- Outbound traffic: `testnet.zec.rocks:443` (zecd), `api.telegram.org`, `overpay.com`, `nationalbank.kz` and `api.coingecko.com` (rates).
- Never publish zecd RPC: it is plaintext Basic auth, and the escrow wallet can spend. Use `DEMO_MODE=0` on any shared server, which also turns off `/api/demo/*`. `/api/admin/*` needs `ADMIN_TOKEN`; reaching it only over loopback or an SSH tunnel is safer still.
- To publish the web pages, put a TLS reverse proxy on the host in front of the web app, keep 3100 and 3101 on loopback and set `TRUST_PROXY=1` (in `.env` for pnpm, in `infra/docker-compose.yml` for Docker). Without it, every visitor shares the proxy's rate limit; with it, the limit keys on the last `X-Forwarded-For` hop, which Caddy and nginx (`$proxy_add_x_forwarded_for`) set to the client, and which the web app passes on to the API unchanged (per `apps/web/next.config.ts`; **untested**). A minimal Caddyfile (**untested**): `pay.example.com { reverse_proxy 127.0.0.1:3100 }`.

## 5. Backups

- **SQLite** holds passes, deals, the ledger and events, including Telegram ids, payout addresses, payment memos, delivery notes and dispute text until retention clears them (`DATA_RETENTION_DAYS`, `RETENTION_PARTIAL_DAYS`, `RETENTION_TEXT_DAYS`, 30 days each by default). Retention does not reach copies or the zecd wallets, which keep every memo, so encrypt backups and delete old ones. An online copy, safe while the server runs (checked on a scratch database with Node 22.23):

  ```bash
  node -e "new (require('node:sqlite').DatabaseSync)(process.argv[1]).exec(\"VACUUM INTO '\" + process.argv[2] + \"'\")" \
    apps/server/data/qaqpa.db "qaqpa-$(date +%F).db"
  ```

  In Docker, run the same with `docker compose -f infra/docker-compose.yml exec server node -e "..." /data/qaqpa.db /data/backup.db`, copy it out with `docker compose -f infra/docker-compose.yml cp server:/data/backup.db .`, then delete it from the volume. Or stop the server and copy `qaqpa.db` with its `-wal` and `-shm` files. To restore, stop the server, put the file back and start it.
- **The database and the wallets belong together.** Never delete, replace or roll back the database while keeping the two wallets, and never run two databases against one wallet at the same time. Restoring an older backup is a rollback: deals and passes made after it are lost to the server, though their money is in the wallets. If it happens anyway, the server limits the damage ([security.md](security.md)):
  - Before it hands out its first pass or deal address, a database with no wallet cursor reads that wallet's whole history. Payments to the old database's addresses are stored with no owner. If the wallet has any history (a received payment at any index and in any state, or any sent note; a wallet whose sent notes zecd cannot list counts as used) and this database has no passes (watch wallet) or no deals (escrow wallet) yet, that first poll stores a floor in `kv` once (`addr_floor:watch` or `addr_floor:escrow`), kept across restarts: the highest index paid above `ADDRESS_INDEX_OFFSET`, or `ADDRESS_INDEX_OFFSET` itself if none was, plus 1,000. Indexes more than 1,000,000 above the offset count as another wallet's and are ignored.
  - Each new address index is then 1 above the highest of this database's own passes (or deals), `ADDRESS_INDEX_OFFSET` and the floor. If the wallet was paid at a higher index than that, the next index is that index plus 1,001 instead. So pass numbers jump (2002 after a wallet paid at 1001). Addresses the old database handed out that nobody paid leave no trace in zecd; only that gap protects them, and only up to 1,000 of them above its highest paid index.
  - A wallet with no history at all starts at `ADDRESS_INDEX_OFFSET` + 1 again, because zecd cannot tell it from a wallet whose old addresses were handed out and never paid. The floor also comes only from what the wallet shows, so a second reset after a database whose addresses nobody paid gets the same floor and hands those indexes out again. **Before you start a new database on kept wallets, raise `ADDRESS_INDEX_OFFSET` above the dropped database's last pass and deal number.**
  - Payments that first poll finds with no owner, mined before the new database began (by block time, or estimated from their confirmations at 75 seconds a block when zecd gives none), are kept as historical: never valued, without their memo, and left out of the ledger, the CSV and Esep. They are the old database's income. A payment mined after the database began, or still unmined, counts as other income as usual.
  - Payout memos end with the database's tag, six hex characters made once (`Kepil 7 release #a1b2c3`), so a new database's deal 7 does not take the old deal 7's payout for its own. A wallet note with the right memo counts only if it also pays the row's address and amount, where zecd lists them; otherwise the payout is marked `failed` with "memo clash", and you pay or refund that deal by hand.
  - At start the server logs one warning with the deal ids of Kepil payouts in the escrow wallet that this database did not make. Check those deals by hand.
  - A restored or copied database keeps its tag. Its own deals' payouts are found again, but a deal the old copy made after the backup is told apart only by the address and amount check.
- **Watch-only wallet:** nothing to back up beyond the UFVK and birthday; `init` rebuilds it from the chain.
- **Escrow wallet:** the offline mnemonic is the backup. zecd documents `init --restore` for recovery (**untested** by us).

## 6. What we have not tested

- The Docker path end to end. We checked both Compose files with `docker compose config` and the Dockerfile with `docker buildx build --check`, but did not build the image or start the stack. The Compose zecd services use the same image, flags, password variable and `/data` volume layout as the zecd containers we run live with `docker run`.
- corepack fetching pnpm 12.18.0 inside `node:22-slim` during the build.
- A reverse proxy in front with `TRUST_PROXY=1`, and wallet recovery with `init --restore`.
