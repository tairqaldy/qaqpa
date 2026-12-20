# Production plan

Revised Sat 19 Dec 2026, 23:00 (Astana time, UTC+5), after two reviews of the deploy kit. Facts about prices, laws and providers were checked on 19 Dec and carry their links. **UNVERIFIED** marks what we could not check, and says what we tried. Nothing is bought or registered; what is public since 20 Dec is in section 0.

How to run Qaqpa anywhere: [deploy.md](deploy.md). Who can do what: [security.md](security.md). This page decides where the judges' copy runs and what production takes later. The step-by-step move (machine names, exact commands, timings) is in the team's private context repo, `ops/qaqpa-homeserver-runbook.md`, because it describes our own machines.

## 0. What runs now (20 Dec, 11:50)

The home-server move below was dropped on 20 Dec. What judges reach instead:

- **Web:** Vercel, project `qaqpa`, at https://qaqpa.vercel.app, built from the repo root with `apps/web` as its root directory. Its settings: `API_ORIGIN` (the tunnel's URL), `PUBLIC_BASE_URL=https://qaqpa.vercel.app`, `FRAME_ANCESTORS=https://web.telegram.org`, `NEXT_PUBLIC_USE_MOCKS=0`. It holds no data: it renders pages and passes `/api/*` on.
- **API, bot, jobs, database, both wallets:** the live testnet server on the team's Mac in Kazakhstan (`DEMO_MODE=0`, `TRUST_PROXY=1`, `PUBLIC_BASE_URL` as above), unchanged from the setup that made the live transactions in the README.
- **Between them:** a Cloudflare quick tunnel to [`infra/tunnel-edge.mjs`](../infra/tunnel-edge.mjs) on 127.0.0.1:3102, which passes `/api/*` only, answers 404 for `/api/admin*` and `/api/demo*`, and sets `X-Forwarded-For` from `CF-Connecting-IP` so the rate limits key on the caller Cloudflare saw. The admin API, and with it the creator's real dashboard data, stays on the Mac.
- **Limits:** the Mac must stay on and awake. A quick tunnel gets a new random name at every start, so a restart also updates `API_ORIGIN` on Vercel and redeploys (one script, about two minutes); while the tunnel is down the pages still load and every API call fails with the app's own error states. Requests pass through Vercel (US/EU) on their way to Kazakhstan, Telegram ids from the Mini App included; the database itself stays in Kazakhstan.
- **Keeping it live:** [`infra/keep-live.sh`](../infra/keep-live.sh) checks the public `/api/health` every minute. After three misses in a row, with the local API still up, it restarts the edge if needed and `cloudflared`, sets `API_ORIGIN` on Vercel to the new address and redeploys production. It never restarts the API itself; a dead API is only logged. Start it by hand (the command is at the top of the script); it is not started automatically.

## 1. Decision summary (19 Dec plan, superseded by section 0)

- **What runs.** The submitted commit, live on Zcash **testnet**, `DEMO_MODE=0`: edge (Caddy), web (Next), server (API, bot, jobs), and two zecd light wallets (watch-only for passes, custodial escrow for Kepil).
- **Where.** Tair's always-on home server (Windows 11, Docker in WSL), compose project `qaqpa`, public through Tailscale Funnel. $0. Up until results (about 28 Dec).
- **URL.** `https://homeserver.<tailnet>.ts.net` on Funnel port 443 (recommended, gate 2), or `:8443` if the home server's public status page must stay on 443.
- **What moves.** The bot @atd_zcash_bot, its database (`live.db`, the file the live server uses) and both wallets, as one snapshot taken with everything stopped. The bot token is revoked at cutover, so no stale copy can steal the poll.
- **When.** Tonight: insurance footage on the Mac, then a dress rehearsal on the server. Sunday: cutover 08:30. **11:00 is the last point to roll back**, before the server sees any payment.
- **Private, always.** The admin API and with it the creator's real dashboard data (tailnet devices only, `ADMIN_TOKEN` on top), API port 3101, both zecd RPCs (own network), the escrow mnemonic (paper), the env file, the database. The `/dashboard` page itself is public but holds none of the creator's data: from the internet it shows the sign-in card, whose "Look around with sample data" works (as does `/dashboard?sample=1`); signing in gets a 404, and the card then says the dashboard is private (section 4).
- **Never mainnet.** The server refuses `NETWORK=mainnet` with escrow on, and compose pins `testnet`.
- **Fallback.** Not green by 11:00: the Mac stays live, we record there and submit without a URL. Judges score the repo, README and video; a URL helps but is not required.
- **Domain.** Not needed (Funnel serves only `*.ts.net`). Deferred until after submission; if bought, `qaqpa.cash`.

## 2. Gates: decisions only Tair makes

| # | When | Decision | How | Undo |
| --- | --- | --- | --- | --- |
| 1 | Tonight, first | Stop Windows restarting the server | Settings → Windows Update → Pause for 5 weeks | Resume updates |
| 2 | Tonight | Funnel port for the project | 443: turn the public status page off, point 443 at the project. Or 8443 | Point 443 back at the status page |
| 3 | Tonight, optional | Open the rehearsal stack for 15 min to run the smoke test | Funnel on, `smoke.sh`, Funnel off | Funnel off |
| 4 | Tonight, optional | Phone alerts | A separate alerts bot in BotFather for Uptime Kuma | Delete that bot |
| 5 | Sun 08:30 | Stop the Mac copy, revoke the bot token | Stop the Mac server and wallets; BotFather `/revoke` | Roll back (before 11:00) |
| 6 | Sun 08:40 | Move the escrow wallet and secrets to the server | Copy the snapshot and env file over Tailscale SSH | Delete the copies, restart the Mac |
| 7 | Sun 09:30 | Go public | Funnel on for the project | Funnel off |
| 8 | Sun 11:00 | Go/no-go: the server becomes the only copy | Smoke test and bot check green | None after this |
| 9 | Sun ~17:00 | Make the GitHub repo public | After the secret scan | Private again (copies may exist) |
| 10 | Sun 18:00 | Submit both forms | buildz.cash/submit, Kazakhstan resident, +7 number | — |
| 11 | After results | Domain, redirect, paid hosting, Overpay spend limit, mainnet | Section 8; section 7; lawyer first for mainnet | — |

## 3. Topology

```
 visitor (browser, phone)                                            Telegram users
        | HTTPS 443 (or 8443)                                              |
        v                                                                  v
 Tailscale Funnel relay: passes TLS through, cannot read it           api.telegram.org
        |                                                                  ^ long polling,
        v                                                                  | outbound only
 home server (Windows): tailscaled ends TLS (ts.net certificate),          |
   sets X-Forwarded-For to the visitor, adds Tailscale-Funnel-Request      |
        | http://127.0.0.1:${PORT}                                         |
        v                                                                  |
 WSL + Docker, compose project "qaqpa"                                     |
  network "default"                                                        |
   edge   Caddy :8080, the only published port (127.0.0.1:${PORT})         |
            Funnel requests to /api/admin, /api/demo -> 404                |
            /api/*  -> server:3101        everything else -> web:3000      |
   web    Next :3000, pages                                                |
   server Hono API :3101, grammY bot, jobs, SQLite /data/qaqpa.db ---------+
            also out to overpay.com, nationalbank.kz, api.coingecko.com
  network "monitor": the edge alone; Uptime Kuma joins it for http://edge:8080/api/health
  networks "wallet-watch", "wallet-escrow" (the server and one wallet each; not edge or web)
   zecd-watch :18232 (UFVK, cannot spend)   zecd-escrow :18232 (spending key, testnet)
            both out to testnet.zec.rocks:443 (lightwalletd)
 Tailnet devices: https://homeserver.<tailnet>.ts.net/dashboard. MagicDNS sends them
 straight over Tailscale, so no Funnel header: the admin API answers them (token required).
 Internet visitors get the same /dashboard page, but its admin calls get 404: sample data only.
```

| Address | What | Reachable from |
| --- | --- | --- |
| `https://homeserver.<tailnet>.ts.net` (443 or 8443) | Funnel → edge | The internet |
| `127.0.0.1:${PORT}` on the server | edge | The server, and tailnet devices at `http://homeserver:${PORT}` |
| `/dashboard` | The dashboard page: code, none of the creator's data; `/dashboard?sample=1` renders sample data bundled in the web app | The internet. The creator's data comes only from `/api/admin/*` (next row), so from the internet only the sample data shows |
| `/api/admin/*` | Admin API: the creator's real numbers | Tailnet devices only (404 on Funnel requests), and the admin token on top |
| `/api/demo/*` | Simulated payments | Nobody: 404 at the edge, and 404 in the server with `DEMO_MODE=0` |
| `web:3000`, `server:3101` | Next, API | The compose network only |
| `zecd-watch:18232`, `zecd-escrow:18232` | Wallet RPC, plaintext Basic auth; the escrow can spend | Its own network, shared only with the server. Never published |

**One host name.** Pages and `/api` share one origin: no CORS, and the CSP keeps `connect-src 'self'`. The edge sends `/api/*` straight to the server. That skips Next's rewrite proxy, which cuts requests at 30 s by default (`proxyTimeout || 30000` in Next 16.5.3, `proxy-request.js`); an Esep run calls Overpay with no timeout of its own and may retry once.

**TLS.** Funnel relays pass TLS through; tailscaled on the server ends it with the node's certificate. Tailscale says the relays "do not decrypt the traffic" ([Funnel](https://tailscale.com/kb/1223/funnel)). Hops inside the machine are plain HTTP. Public DNS points at the relays, so the home IP address stays hidden.

**Client address and rate limits.**
- For Funnel requests tailscaled sets `X-Forwarded-For` to the visitor with `Header.Set`, which replaces whatever the client sent (`addProxyForwardedHeaders` in [serve.go](https://github.com/tailscale/tailscale/blob/main/ipn/ipnlocal/serve.go), read 19 Dec).
- The edge trusts private ranges, takes `{client_ip}` from that header (`trusted_proxies_strict`, [Caddy options](https://caddyserver.com/docs/caddyfile/options)) and sends one value on: `header_up X-Forwarded-For {client_ip}`. The API (`TRUST_PROXY=1`) keys its limits on the last value. Port 3101 is unpublished, so nothing else can write that header to the API.
- **Checked on the tailnet path (19 Dec, section 11):** `header_up` replaces the header, so the API keys on exactly the `{client_ip}` the edge sends (31 POSTs with one value gave 429, a second value still passed). The public path is checked at gate 3 with `RATE=1`: if a visitor-chosen value ever reaches the API, the answer is `TRUST_PROXY=0` (every visitor then shares one bucket: coarse, not forgeable; one visitor's 30 POSTs a minute then block everyone's POSTs for that minute, the operator's admin POSTs with the right token excepted, and 30 wrong admin tokens make wrong tokens get 429, never the right one).

**Telegram bot.** Long polling, so no inbound port.
- One poller per token. A second `getUpdates` caller gets 409, and grammY 1.48 then rethrows and stops polling for good (`handlePollingError`, `out/bot.js` line 451). The server then logs "bot polling stopped" and exits with code 1, and Docker (`restart: unless-stopped`) starts it again, so it takes the poll back after one restart. The bot and the API share the process: while the poll fails (409 from a second poller, or a wrong or revoked token, 401, which fails `getMe` before the API listens), the server restarts every few seconds and `/api` answers 502; pages still load (tested 19 Dec with a fake Bot API). On the way out it waits up to 20 s for a job run in progress, such as a payout being sent. `/api/health` answers 503 when the last answered long poll is over 2 minutes old. Two live copies would still take the poll from each other in a loop: hence the token revoke at cutover.
- Updates wait at Telegram for up to 24 hours ([Bot API](https://core.telegram.org/bots/api)) and the bot keeps them (`drop_pending_updates: false`), so a short move loses nothing.
- No webhook. It would need a public route outside the `/api` POST limit and a secret-token check, and helps only with more than one server process.

## 4. Security

**Escrow key custody.**
- Custodial, testnet only. The volume holds the encrypted seed and the key that opens it: treat it like the seed ([deploy.md](deploy.md) §3).
- The 24 words are on paper with Tair, the only backup. The volume carries `homeserver.backup=no`, so nightly archives and `hs backup pull` copies never hold it. The watch wallet's volume carries it too: it holds the UFVK, and `init` rebuilds it from the UFVK and birthday. The label works only on volumes compose created: the nightly backup archives every volume outside a compose project, labelled or not, so never create `qaqpa_zecd-*` with `docker run` (the runbook checks both labels before a restore).
- **Never `docker compose down -v`, never `hs rm qaqpa`** on the live copy. `down -v` deletes every volume of the project, the wallets and the database included (tested 19 Dec); `hs rm` first archives every volume of the project, the escrow one unencrypted and whatever its label, for 30 days (`project.sh rm`, read 19 Dec). Use `docker compose down` or `hs down qaqpa`.
- **Never run `hs restore qaqpa` while a deal is open.** The restore first archives every volume of the project, the escrow volume included and despite the label, into `/var/backups/homeserver-before-restore`. Then it rolls the database back against the live escrow wallet (read in `linux/ops/restore.sh` of the home server's source).
- The Mac's old wallet volumes stay stopped until results. Before deleting the escrow one, check the paper words restore the same wallet (`zecd init --restore` on a throwaway volume; untested by us, **UNVERIFIED**).

**Secrets.**
- The server's env file holds the bot token (new after the revoke), the Overpay token, a new `ADMIN_TOKEN` and the two RPC passwords (kept from the Mac: the RPC is never published, so new ones would add nothing). It does not hold `ZECD_UFVK` or `ZECD_BIRTHDAY`: the server never reads them, and they would show in `docker inspect` and in the nightly code archive.
- `AI_MAX_CENTS_PER_HOUR=10` caps the worst case at $2.40 a day. A spend limit in Overpay's console is **UNVERIFIED** (we did not find where).
- **Overpay credit top-up job (off by default).** The server has a `credits-reload` job (every 15 minutes, `apps/server/src/jobs/scheduler.ts`) that exists only when `OVERPAY_RELOAD_ENABLED=1`; with the flag unset the job list is unchanged and nothing can move. When on, it reads the Core credit balance and, if it is under `OVERPAY_RELOAD_MIN_CENTS`, sends one small mainnet top-up to Overpay's allowance address from its own zecd wallet (`OVERPAY_RELOAD_ZECD_*`), within per-top-up and per-day caps, a cooldown and an optional pinned address (`reloadIfLow` in `packages/core/src/credits.ts`). It refuses to run on the watch or escrow wallet, and logs only the result status. Enabling it means funding a mainnet wallet; see `.env.example` for the settings.
- **Known gap, accepted for testnet:** the nightly backup archives `~/projects` with the env file and the `server-data` volume (the database: Telegram ids, payout addresses until retention clears them), both **unencrypted**, and `hs backup pull` copies them to the Mac. Both wallet volumes are left out (label above). `infra/backup.sh` makes the encrypted copies. At launch: `age`- or `sops`-encrypted secrets and database dumps, outside code backups.

**Admin over Tailscale only.**
- The edge answers 404 for `/api/admin*` and `/api/demo*` on every request carrying `Tailscale-Funnel-Request`. tailscaled sets it on Funnel traffic and strips copies a client sends ([serve.go](https://github.com/tailscale/tailscale/blob/main/ipn/ipnlocal/serve.go)). The matcher checks only that the header is present, whatever its value, and the smoke test sends it (`FUNNEL=header`) or goes through a real relay (`FUNNEL=relay`).
- **The dashboard page is public, on purpose** (changed 20 Dec; it takes effect when the edge is redeployed, and the sample needs a web image built from 0027ad2 or later). `/dashboard*` is the web app's page code: it holds none of the creator's data, and every call for that data goes to `/api/admin`, which the line above closes (the public `/api/health`, which every page reads, is the same for everyone). From the internet the page first shows the sign-in card, which always offers "Look around with sample data"; signing in gets that 404, which the card reads as "This server's dashboard is private. Look around with sample data." `/dashboard?sample=1` renders fixtures bundled in the web app with no call to the admin API. So judges can see the dashboard on the live URL, and nobody on the internet reaches the creator's numbers, with a token or without.
- Tair opens `https://homeserver.<tailnet>.ts.net/dashboard` from a tailnet device for the real data: HTTPS makes it a secure context, so the copy buttons work (`http://homeserver:${PORT}` is not one). The token stays required; the dashboard keeps it in `sessionStorage`.

**Headers.** Next sends a CSP (`default-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`, `form-action 'self'`; scripts still `'unsafe-inline'`), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and no `X-Powered-By`. The API adds `Cache-Control: no-store`; the edge adds `nosniff` to `/api`.
- **HSTS is stripped at the edge** for this host. Next sends one year with `includeSubDomains` (`apps/web/next.config.ts`), and HSTS ignores ports: it would force every `http://homeserver.<tailnet>.ts.net:<port>` link to the server's other tools (Kuma, Portainer, Beszel) to HTTPS and break them. Funnel listens only on HTTPS anyway. HSTS comes back with `qaqpa.cash`.

**Logs.**
- Access log: status and duration; no URI, no headers, because pass and deal tokens ride in paths and `Referer`, and no `client_ip` or `remote_ip` (`request>client_ip delete`, added 20 Dec; needs a redeploy of the edge).
- Error log: Caddy's error entries carry the full request (`server.go`, `loggableReq`, v2.11.9), so the global default logger gets the same filter, the visitor's IP included. Otherwise `/p/<token>` would reach the docker logs whenever web is down.
- The server has no request log and scrubs token-shaped strings from bot and outbox errors ([security.md](security.md)). Docker keeps 3 × 10 MB per container.
- Who sees visitor IPs: Tailscale's Funnel relays (operated by Tailscale, outside Kazakhstan); the edge keeps none in its logs. Both are in [privacy.md](privacy.md) ("Opening the web pages").

**Rate limits.** In memory, reset on restart, POST requests and failed admin logins only; GET is not limited ([security.md](security.md)). The stock Caddy image has no rate limiter; the edge caps bodies at 64 KB (the API at 16 KB), and Funnel's bandwidth limit is a crude ceiling.

**Backups.** Nightly at 04:30 the home server pauses the project while it copies the volumes (a crash-consistent SQLite copy), checks each archive with `zstd -t` and writes SHA-256 sums. Take a `VACUUM INTO` copy before every deploy: migrations run at start. At launch: `age`-encrypted dumps, stored in Kazakhstan, with a monthly restore drill.

**Monitoring.** Uptime Kuma checks `/api/health` and the landing page every 60 s and alerts Tair's phone through a separate alerts bot (gate 4); `hs alerts` reaches only the Mac, and only while it is awake. `/api/health` reports the bot's last answered long poll and each job's last run (`bot`, `jobs`: ok flags, seconds and job names) and answers 503 when one is stale; the compose healthcheck uses it too. Kuma reaches the edge on the `monitor` network, which holds the edge alone. Gap: `lag` is always null, so a stalled zecd shows only as a height that stops moving.

**Update policy.** No updates during judging except security fixes. One SQLite writer, so a deploy stops the old process before the new one starts: never a rolling deploy. Images pinned by digest (section 5). After results: `hs update`, and a stable zecd once one exists.

## 5. Deploy kit: what must be in the repo

The kit is in the working tree (section 11), tested on the home server on 19 Dec, and must be committed before the rehearsal. It contains:

1. **`compose.yaml` at the repo root**, project `qaqpa`, the only documented Docker path.
   - Services `edge`, `web`, `server`, `zecd-watch`, `zecd-escrow`. Only `edge` is published, at `127.0.0.1:${PORT}:8080`.
   - Images pinned by digest: `ghcr.io/zecrocks/zecd:0.11.0-rc1@sha256:37ad8a80db6e68931e172eb828066c8948c06404b081943955b00c9febf17e29` (the multi-arch index the Mac runs; its amd64 entry is `sha256:97fe5b3f…6044`) and `caddy:2.11.9-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0` (equal to `2-alpine` on 19 Dec). Both checked with `docker buildx imagetools inspect`.
   - Four networks: `default` (edge, web, server), `monitor` (the edge alone, for the uptime monitor), `wallet-watch` and `wallet-escrow` (the server and one wallet each; not `internal`, because zecd must reach lightwalletd).
   - The server's `environment` forces `NETWORK: testnet`, `DEMO_MODE: "0"`, `API_HOST: 0.0.0.0`, `API_PORT: "3101"`, `DATABASE_PATH: /data/qaqpa.db`, `TRUST_PROXY: ${TRUST_PROXY:-1}`, `ESCROW_ENABLED: ${ESCROW_ENABLED:-1}`, the two zecd URLs by service name, and `AI_MAX_CENTS_PER_HOUR: ${AI_MAX_CENTS_PER_HOUR:-10}`.
   - `homeserver.backup: "no"` on both wallet volumes; `stop_grace_period: 30s`; json-file logs 3 × 10 MB; health checks for web and server (the server's on `/api/health`); `restart: unless-stopped`; `mem_limit` and `pids_limit` on every service; `cap_drop: [ALL]` and `no-new-privileges` on every service (the edge runs as uid 65534 with no capabilities).
   - A header comment that lists the env keys the server needs (names only).
   - No `${TELEGRAM_BOT_TOKEN:?}` or `${OVERPAY_TOKEN:?}` guard, deliberately: the rehearsal runs this same file without tokens. The runbook's start check refuses to continue unless the "qaqpa server up" log line shows `telegram: "@atd_zcash_bot"` and `ai: "overpay"`.
2. **`infra/homeserver/Caddyfile`**: `admin off`; trusted proxies (private ranges, strict) and `client_ip_headers X-Forwarded-For`; a filtered default logger (`request>uri` and `request>headers` deleted); the Funnel-header 404 rule for `/api/admin*` and `/api/demo*`; `request_body max_size 64KB`; `/api/*` to `server:3101` with `nosniff`; the rest to `web:3000` with `header_down -Strict-Transport-Security`; both proxies with `header_up X-Forwarded-For {client_ip}`; an access log without URI and headers. It must pass `caddy validate` in the pinned image (the draft passed on 2.11.9, checked by the reviewer; the 20 Dec version with a public `/dashboard` passed too).
3. **`infra/web.Dockerfile`** with `infra/web.Dockerfile.dockerignore`: two stages on `node:22-slim`; build args `API_HOST=server`, `API_PORT=3101` and `PUBLIC_BASE_URL` (baked into `metadataBase` at build, so changing the URL means rebuilding web); `NEXT_PUBLIC_USE_MOCKS=0`; runs as `node` with `next start -H 0.0.0.0 -p 3000`. The ignore file keeps out `.env*`, `.secrets`, data folders, `node_modules`, `.next` and `.loop`.
4. **`infra/Dockerfile`** (the server image, already in git): `node:22-slim` pinned by the same digest as the web image.
5. **`infra/smoke.sh <URL>`**: on a `*.ts.net` URL it pins curl to a Funnel relay through public DNS, so the request takes the public path even from a tailnet device. It always checks the landing page, `/api/health` (testnet, not demo, zecd and escrow ok, bot and jobs fresh), the CSP and other headers, the **absence** of HSTS, 404 for `/api/admin/*` and `/api/demo/*` and 200 for the `/dashboard` page on Funnel requests, the sample mode in the dashboard's scripts (a web image older than 0027ad2 has none), and the body cap. Opt-in, by environment variable: `RATE=1` (the forged-`X-Forwarded-For` test), `HOST_CHECK` (3101 and 18232 not listening on the host, the edge on 127.0.0.1 only), `PLAN=<slug>` (one unpaid pass) and `EDGE_LOGS` (no URI or token in the edge log).
6. **The old Docker path retired.** `infra/docker-compose.yml` (with `infra/docker-compose.chain.yml`) is project `qaqpa-local` now, so its volumes never collide with the root file's, and [deploy.md](deploy.md) points at the root file.
7. **Every file the app imports is in git.** On 19 Dec at 21:19, `apps/web` had untracked pages (`creators`, `how-it-works`, `privacy`, `start`, `status`, `terms`), `error.tsx`, `not-found.tsx`, `global-error.tsx`, `proxy.ts`, `public/` (the coin assets), `components/coin`, `lib/coin`, `lib/i18n` and more. A build from git would fail. The freeze check builds from a clean clone.

## 6. Environments

| | Local demo | Judges' copy | Mac, after the move | Mainnet (later) |
| --- | --- | --- | --- | --- |
| Where | Any laptop | Home server, Funnel URL | Tair's Mac | A VPS in Kazakhstan (section 7) |
| `DEMO_MODE` | 1 | 0 | 1, or 0 with a dev bot | 0 |
| Wallets | In memory | Watch-only + escrow zecd, testnet | Another UFVK account + own escrow | Watch-only only |
| Bot | Fake, but **only if no token is set**: with a token even demo mode polls for real | @atd_zcash_bot | None, or a second dev bot | Production bot |
| Kepil | Simulated | On, testnet | On, testnet | **Off** until licensed |

- **Why live testnet for the judges.** Use of Zcash is 25 points. A live copy shows a real block height in `/api/health`, real `utest1` addresses and real txids. [deploy.md](deploy.md) also says `DEMO_MODE=0` on any shared server: demo mode replaces a weak `ADMIN_TOKEN` with a generated one printed to the log, and opens `/api/demo/*`.
- **The cost.** Paying needs a testnet wallet and coins. The README's "Try it" box (ask R5) gives judges links that need neither; `pnpm demo` covers the rest.
- **After the move the Mac must not hold @atd_zcash_bot's token or reuse its wallets.** `pnpm dev` and `pnpm demo` load `.env`, and `main.ts` starts the real bot whenever a token is set, demo mode or not. The revoke makes old copies fail with 401; the runbook also blanks them.

## 7. Hosting

**For the hackathon: the home server with Tailscale Funnel.**
- $0. Docker 29 with Compose, about 24 GB RAM and 898 GB disk free, `~/projects` empty. Funnel already serves the status page on 443, so the tailnet policy allows Funnel.
- In Kazakhstan, which matters for the data rule below.
- Limits: Funnel is beta, has fixed bandwidth limits, listens only on 443, 8443 and 10000, and has no custom domains ([Funnel](https://tailscale.com/kb/1223/funnel)). Home power and the home ISP are single points of failure.
- **Windows Update restarts it.** System event 1074 shows MoUsoCoreWorker and TrustedInstaller restarting it on 17 Dec between 06:04 and 06:18. The update pause expired on 14 Nov 2025, and active hours (08:00–02:00) allow restarts every night from 02:00 to 08:00. Recovery works (containers and Funnel came back by themselves), but a restart mid-judging is avoidable: gate 1.

| Option | Per month | Notes |
| --- | --- | --- |
| **Home server + Funnel** (chosen) | $0 | No domain, beta, fixed bandwidth ([Funnel](https://tailscale.com/kb/1223/funnel)) |
| Home server + Cloudflare Tunnel | $0 plus a domain | Domain on Cloudflare DNS ([Tunnel](https://developers.cloudflare.com/tunnel/)); quick tunnels have random names, no uptime guarantee ([TryCloudflare](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/)) |
| Hoster.kz | 3,800 ₸ (1 vCPU, 2 GB) or 7,600 ₸ (2 vCPU, 4 GB) ([hoster.kz](https://hoster.kz/cloud/vps/)) | 9 ms. A 7-day trial per a third party ([whtop](https://www.whtop.com/plans/hoster.kz/155165), **UNVERIFIED**) |
| Yandex Cloud, kz1 | About 8,576 ₸ with VAT for 2 vCPU at 20 % and 2 GB, plus disk and IP ([pricing](https://yandex.cloud/ru-kz/docs/compute/pricing)) | 40 ms. SLA, managed backups |
| PS.kz, QazCloud | No public prices ([ps.kz](https://www.ps.kz/hosting/vps), [qazcloud.kz](https://qazcloud.kz/), **UNVERIFIED**) | 27 ms and 12 ms |
| Hetzner | €5.49 to €6.49 | Both plan pages said "currently unavailable" on 19 Dec ([cost-optimized](https://www.hetzner.com/cloud/cost-optimized), [regular](https://www.hetzner.com/cloud/regular-performance)). EU only |
| DigitalOcean | $6 (1 GB) or $12 (2 GB) ([pricing](https://www.digitalocean.com/pricing/droplets)) | Not in Kazakhstan |
| Railway / Fly.io / Render | About $15–25 / $12–20 / $30–60 for our four services, our estimates from [Railway](https://docs.railway.com/pricing/plans), [Fly](https://docs.fly.io/about/pricing), [Render](https://render.com/pricing) | Not in Kazakhstan. Overlapping deploys can run two pollers (409) |
| Vercel (web only) | $0 on Hobby, non-commercial only ([Hobby](https://vercel.com/docs/plans/hobby)) | The API still needs a host |

Latencies: TCP connect times from the home server (median of 3). Rates: 1 USD = 463.02 ₸, 1 EUR = 496.17 ₸ (National Bank, [19 Dec](https://nationalbank.kz/rss/get_rates.cfm?fdate=19.12.2026)).

**For launch: a VPS in Kazakhstan** (Yandex Cloud kz1 or PS Cloud for an SLA, Hoster.kz for the price), running Caddy and this compose file.

**Kazakhstan constraints.** Our reading of the laws, not legal advice; more in `research/kazakhstan-context.md` in the context repo.

| Rule | Source | Judging week (testnet) | At launch |
| --- | --- | --- | --- |
| Personal data is stored "в базе и (или) цифровом объекте, которые находятся на территории Республики Казахстан" (in a database or digital object located in Kazakhstan): Law 94-V, Art. 12(2). In force since 1 Jan 2016 (Law 419-V); amended in 2021 (Law 399-VI) and by Law 326-VIII of 24 Jun 2026 | [Law 94-V](https://zakon.uchet.kz/rus/docs/Z1300000094) | The server is in Kazakhstan. Telegram ids are very likely personal data (our reading, **UNVERIFIED**) | The main database stays in Kazakhstan: no Railway, Fly, Render, Vercel or EU VPS for it |
| Notify the authorised body before processing personal data (Art. 10-1, added by Law 326-VIII). "Small and medium" owners and operators are exempt (Art. 10-1(2)); Art. 25-1 sets small at up to 10,000 data subjects | [Law 94-V](https://zakon.uchet.kz/rus/docs/Z1300000094) | A handful of testers: exempt. A one-line notice anyway (ask R7) | Count data subjects; notify above the threshold |
| Cross-border transfer (Art. 16): Telegram gets ids and messages; backups abroad would too. Esep sends Overpay no personal data by design; text users type into Kepil deal drafts might contain some | [Law 94-V](https://zakon.uchet.kz/rus/docs/Z1300000094); [privacy.md](privacy.md) | Testnet, team and judges. Say so in the privacy note | Consent text in the bot's `/start` and on the pass page; backups stay in Kazakhstan |
| Fines up to 600 MRP (about 2.6m ₸) for large businesses, Administrative Code Art. 79 | A secondary source only ([the-tech.media](https://the-tech.media/articles/saas-i-zarubezhnye-ii-modeli-gde-hranit-dannye-i-chto-razreshaet-zakon-o-personalnyh-dannyh-v-kazahstane)); we did not read Art. 79 (**UNVERIFIED**) | n/a | A lawyer checks |
| A `.kz` name is suspended for "размещении интернет-ресурсов на аппаратно-программных комплексах вне территории Республики Казахстан" (hosting outside Kazakhstan): Domain Rules, order 38/НҚ, para. 16(6), text as of 21 Jul 2026 (order 379/НҚ) | [continent-online](https://continent-online.com/Document/?doc_id=35205534) (nic.kz's own PDF returned 404 on 19 Dec); [reg.ru](https://help.reg.ru/support/domains/spravka-po-domennym-zonam/domennaya-zona-kz) | No `.kz` name. Funnel's address is a relay we do not control | `.kz` only on a server in Kazakhstan, DNS-only records |
| Unbacked digital assets "не признаются средством платежа" (are not a means of payment): Law 193-VII, Art. 12-1(2) | [Law 193-VII](https://zakon.uchet.kz/rus/docs/Z2300000193) | Testnet coins have no value | Real ZEC subscriptions are not legal for Kazakh merchants today (section 10) |
| Exchange services need a National Bank licence (Art. 12-2(2)); the first licence covers buying, selling and **storing** | [Law 193-VII](https://zakon.uchet.kz/rus/docs/Z2300000193); [Kapital.kz](https://kapital.kz/finance/149973/nacbank-vydal-pervuyu-licenziyu-kriptoobmenniku.html) | Kepil on testnet only | Custodial Kepil probably needs a licence or the sandbox (our inference, **UNVERIFIED**) |
| The AIFC bans regulated activity with a "Privacy Token" (Rule 2.15.1) | [AIFC DAA rules](https://aifc.kz/wp-content/uploads/2024/06/daa_v5_01.01.2026.pdf) | Not an AIFC firm | No AIFC route for ZEC |

## 8. Domain (deferred until after submission)

Not needed for the judges' copy, and it changes no score. Checked at 21:25 on 19 Dec: all five are free (Vercel availability API; registry RDAP returned 404 for the four we could query). Vercel prices from its price API ([vercel.com/domains](https://vercel.com/domains)); Porkbun prices are its public per-TLD list ([API](https://api.porkbun.com/api/json/v3/pricing/get)), so a single name could still be premium there.

| # | Name | First year | Renewal | Why | Risk |
| --- | --- | --- | --- | --- | --- |
| 1 | **qaqpa.cash** | $17.99 Vercel; $9.78 Porkbun | $33 Vercel; $34.50 Porkbun | Keeps the brand; "cash" fits shielded money | qaqpa.com is a Chinese AI-chat site, qaqpa.kz an Almaty gate company; a bot @qaqpabot ("Qaqpa AI") exists, owner unknown |
| 2 | qaqpa.channel | $13.99 Vercel; $10.81 Porkbun | $13.99; $10.81 | A TLD for creators, flat price | Long to type |
| 3 | qupia.cash | $17.99; $9.78 | $33; $34.50 | Kazakh құпия, "secret" | Needs teaching how to say it |
| 4 | simsim.cash | $17.99; $9.78 | $33; $34.50 | "Сим-сим, откройся" (open sesame) | SimSim was a Pakistani wallet (now FINCA Pay) |
| 5 | qaqpa.app | $9.99 Vercel; $8.75 Porkbun | $15; $14.93 | Cheap, HTTPS-only TLD | Plain |

Avoid premium names (simsim.fun: $687.50, then $2,750 a year) and renewal jumps (`.tax`: $8.24 first year at Porkbun, then $60.25). We keep "zcash" out of the name to stay clear of a trademark question. We could not read the Zcash Foundation's trademark policy (zfnd.org returned 403 again on 19 Dec), so what it allows is **UNVERIFIED**; the bot's own username, @atd_zcash_bot, has the same open question.

**Recommendation: qaqpa.cash**, after the submission, at Porkbun for the cheaper first year or at Vercel where Tair has an account; renewals cost about the same. Ask the team about @qaqpabot first. Funnel cannot serve a custom domain, so during judging a name could only redirect `/` to the Funnel URL. Pass and deal links carry tokens, so they are never redirected.

**At launch, on a VPS in Kazakhstan:** records `A`/`AAAA` for `@` and `www` with TTL 300, and `CAA @ 0 issue "letsencrypt.org"`; Caddy gets the certificate itself; `www` redirects to the apex; admin moves to a second site bound to the VPS's Tailscale address; `PUBLIC_BASE_URL=https://qaqpa.cash` and rebuild web; HSTS back on; TTL 3600 after a quiet day; HSTS preload only after a month.

## 9. Asks for the code owners and docs

**Required before Sunday's freeze:**
- **R1.** Commit the deploy kit (section 5).
- **R2.** Done in the working tree (19 Dec): the server exits with code 1 when polling stops or the bot cannot start, `/api/health` answers 503 when the bot or a job is stale, and shutdown waits up to 20 s for a job run in progress (`apps/server/src/bot/bot.ts`, `main.ts`, `http/app.ts`, `jobs/scheduler.ts`, `test/liveness.test.ts`, `test/scheduler.test.ts`). Commit it with the kit.
- **R3.** Commit every file the app imports, so a clean clone builds (section 5, item 7).
- **R4.** Remove the stale "not in this commit" lines. `grep -rn -i "not in this commit\|separate pull request" README.md docs` finds them in README.md, how-it-works.md, deploy.md, zcash.md, demo-script.md and spec/ (architecture.md, README.md, design.md, deals.md).
- **R5.** A README box, "Try it in 60 seconds":
  - `/api/health`, which shows the live testnet height;
  - a fresh `/p/` link with a real `utest1` address and QR code;
  - an already paid pass link, first bound to a team Telegram account so nobody can claim it;
  - deal №1's released page, with links to testnet.zcashexplorer.app;
  - the dashboard on sample data, `/dashboard?sample=1` (no token; the creator's real data stays behind the admin API, tailnet only; only once the edge is redeployed and checked, section 4), or run `pnpm demo:all` for a dashboard on demo data.
- **R6.** [deploy.md](deploy.md) points Docker users at the root `compose.yaml`.
- **R7.** [privacy.md](privacy.md): the edge logs visitor IPs (no paths), and Tailscale's Funnel relays, outside Kazakhstan, see them too (done 20 Dec: privacy.md says so, and the access log no longer keeps the IP). Still open: a one-line notice in the bot's `/start` and on the pass page: "Testnet demo. We keep your Telegram ID until your pass ends."

**During judging week:**
- **W1.** A real `lag` in `/api/health` (bot and job liveness are in R2).
- **W2.** Done with R2: shutdown waits up to 20 s for a running job before `db.close()`.
- **W3.** `Referrer-Policy: no-referrer` on `/p/*` and `/d/*` (the path holds the token).
- **W4.** A nonce-based CSP in place of `'unsafe-inline'`.
- **W5.** A timeout on the Overpay call; if `/api` ever goes through Next again, `experimental.proxyTimeout` in `next.config.ts`.

**Not risks (no time needed):** DNS propagation and TLS issuance (the ts.net name and certificate exist, Funnel is on); CGNAT (Funnel uses outbound connections); a Telegram webhook (not used).

## 10. After the hackathon: production roadmap

1. **Make the judged copy dependable (21–28 Dec).** Land W1–W5. Versioned migrations with SQLite's `user_version` and an automatic `VACUUM INTO` before each. A weekly restore drill on a copy.
2. **Mainnet passes, watch-only.** The pass wallet cannot spend, so that part is non-custodial. The law still limits it:
   - Crypto is "not a means of payment" in Kazakhstan ([Law 193-VII, Art. 12-1(2)](https://zakon.uchet.kz/rus/docs/Z2300000193)).
   - Lawful options: creators and buyers outside Kazakhstan; a licensed converter that pays the merchant in tenge (the National Bank sandbox model, as with Alatau City Bank's Crypto Pay; see `research/kazakhstan-context.md` §1.4); or our own [sandbox](https://nationalbank.kz/ru/page/Regulatory-Sandbox) application.
   - Whether a watch-only tool needs a licence is **UNVERIFIED**: a Kazakh lawyer's review comes first.
   - Also needs a stable zecd, a second lightwalletd, and consent text for the Telegram and Overpay transfers.
   - **Tried on 20 Dec, passes only, on one Mac.** Two zecd 0.11.0-rc1 containers on mainnet (`--network main --server zecrocks`), bound to 127.0.0.1: the creator's own wallet (`init`, then `export-ufvk`), and the server's watch-only wallet (`init --ufvk … --birthday <height when the creator wallet was made>`; without the birthday it rescans from NU5). The server ran with `NETWORK=mainnet`, `ESCROW_ENABLED=0`, `DEMO_MODE=0`, no bot token and no Overpay token, its own database and `ADDRESS_INDEX_OFFSET=1000`. `/api/health` reported `network: mainnet` with zecd in sync, and a pass for a 100 ₸ plan got a mainnet quote (0.00032304 ZEC, a `zcash:u1…` URI with the pass memo). No payment was made, so detection on mainnet is not shown. The config guard refused `ESCROW_ENABLED=1` with `NETWORK=mainnet`, as intended.
3. **Hosting in Kazakhstan.** The VPS from section 7 with Caddy, `qaqpa.cash` (or a `.kz` mirror on the same server), HSTS, database and backups in Kazakhstan, admin over Tailscale.
4. **Kepil licensing.** Custodial escrow on mainnet probably needs a National Bank licence or the sandbox (our inference from the first licence covering storage, **UNVERIFIED** for escrow). Two ways out: partner with a licensed operator who holds the funds, or a non-custodial 2-of-3 threshold design. The Zcash Foundation maintains FROST ([frost.zfnd.org](https://frost.zfnd.org/)), but its book lists no Pallas ciphersuite, so Orchard support and wallet tooling are **UNVERIFIED**. Until then, Kepil stays on testnet.
5. **SQLite or Postgres.** Stay on SQLite while one process writes: simple deploys, one-file backups, small load. Move only for more than one API process or point-in-time recovery; streaming the WAL to storage in Kazakhstan (Litestream) is the step in between.
6. **Observability.** A metrics endpoint (passes created, payments seen, payout failures, zecd height and lag, the bot's last poll); alerts on a `failed` payout and on a memo clash; structured logs without tokens.
7. **ZNS names** (Zingo × Zcash Names): show the creator's name at checkout; accept a name as a Kepil payout address, resolved and shown before accepting. SDK `zcashname-sdk`, testnet resolver `https://light.zcash.me/zns-testnet` ([guide](https://www.zcashnames.com/docs/zns-developer-guide)).
8. **Telegram Mini App: built and registered as the bot's menu button** ([miniapp.md](miniapp.md)). `/tg` shows a Telegram account its own passes and Kepil deal sides, runs the deal steps that need no payment (mark delivered, received, report a problem, decline) and "Delete my data", and shows the month's numbers to `CREATOR_TG_ID`. It takes no payment: Telegram requires Stars for digital goods inside bots and Mini Apps ([Bot Payments](https://core.telegram.org/bots/payments-stars)), so "Pay" and "Renew" open the web page in the browser, and checkout stays on the web.
   - Sign-in: Telegram's signed launch data, checked with the bot token on every request; nothing stored.
   - The menu button points at https://qaqpa.vercel.app/tg (checked with `getChatMenuButton`, 20 Dec). On a new host, change it with BotFather `/setmenubutton` ([miniapp.md](miniapp.md), section 6).
   - The device checks in [miniapp.md](miniapp.md), section 10, are not recorded yet.
9. **More regions:** not needed. A warm standby in a second Kazakh data centre comes before any foreign region.

## 11. Using the deploy kit

The kit from section 5 is `compose.yaml` at the repo root plus `infra/` (19 Dec, 23:00; not committed yet). It was tested three times on the home server, in a throwaway project bound to 127.0.0.1: at 21:45 from a clean `git archive` of `3a5abfa`, at 22:10 from `fafee4f` plus the review fixes (demo mode and live testnet mode with throwaway wallets and no real tokens), and at 22:50 in demo mode from `14f0f72` plus the second review's fixes, through the tailnet and with the Funnel header simulated. Then everything was removed. Real Funnel, real tokens and the Mac snapshot are still untested.

| File | What |
| --- | --- |
| `compose.yaml` | The stack, run from the repo root with plain `docker compose` (what project.sh does) |
| `infra/compose.demo.yaml` | Override with in-memory wallets, bot and AI, project `qaqpa-demo`, its own `demo-data` volume, no env file. Private tests only, never behind Funnel |
| `infra/homeserver/Caddyfile` | The edge: the Funnel-header 404s (admin and demo APIs), the body cap, `/api` straight to the server, HSTS stripped, logs without URIs or headers |
| `infra/web.Dockerfile`, `.dockerignore` | The web image: `PUBLIC_BASE_URL` and the `/api` target are fixed at build time |
| `infra/production.env.example` | The `.env` template, placeholders only |
| `infra/smoke.sh` | `infra/smoke.sh <URL>`, configured by environment variables (header) |
| `infra/backup.sh` | `VACUUM INTO`, integrity check, zstd, then gpg AES-256 to `~/backups/qaqpa`, in one container call; `CONFIRM=rollback infra/backup.sh restore <file>` |

```bash
project.sh up qaqpa                                             # on the server (its project script), after the move
EXPECT=live HOST_CHECK=<ssh host> infra/smoke.sh http://homeserver:3100                  # from a tailnet device
EXPECT=live FUNNEL=header RATE=1 HOST_CHECK=local \
  EDGE_LOGS="docker compose logs --no-log-prefix --tail 300 edge" infra/smoke.sh http://127.0.0.1:3100   # on the server
RATE=1 infra/smoke.sh https://homeserver.<tailnet>.ts.net       # gate 3, from a Mac (needs dig); add :8443 if used
PLAN=<slug> infra/smoke.sh https://homeserver.<tailnet>.ts.net  # gate 7: also makes one unpaid pass
infra/backup.sh                                                 # needs ~/.config/qaqpa/backup-passphrase (mode 600; header)
```

**Measured on 19 Dec (second run, 22:10).** Builds took 17 s with a warm cache (server image 867 MB, web 1.06 GB); `project.sh up` printed `PORTS 3118` after 7.4 s with every service healthy. Smoke test: 25/25 in demo mode over the tailnet (`demo payment simulated: pass is now seen`), 38/38 with the Funnel header simulated on the server, 31/31 in live mode (`zecd ok at height 4763075`). Backup: under 1 s, with the server running and with it stopped. Restore with `CONFIRM=rollback`: 1.1 s; without it, or with a wrong passphrase, it refuses and leaves nothing in `/tmp`. `docker compose stop`: 1.5 s, exit code 0 for the server, both wallets and the edge (143 for Next, which ends on SIGTERM). A bad bot token: the server logged `telegram start failed ... (401: Unauthorized)` without the token, exited with 1, and Docker restarted it 5 times in 8 s.

**Third run (22:50, demo mode, project name forced through `.env`).** Build 40 s, `up -d` 3.3 s with every service healthy; `/api/health` gave `"bot":null,"jobs":{"ok":true,"stale":[]}`. Smoke: 25/25 over the tailnet from the Mac (`demo payment simulated: pass is now seen`), 38/38 on the server with the Funnel header, `RATE=1`, `HOST_CHECK` and `EDGE_LOGS`. The edge ran as uid 65534 with `CapPrm`, `CapEff` and `CapBnd` all 0 and `NoNewPrivs: 1`. Backup 0.3 s with the server up and 0.8 s with it stopped; with `BACKUP_KEEP=2` the pruned file also left `SHA256SUMS` (`sha256sum -c` all OK); restore 1.1 s. A restore whose container step failed still started the server again and left nothing in `/tmp`. `docker compose stop` 0.7 s. `down -v` removed only `demo-data`; a stand-in `server-data` volume of the forced project kept its file.

**What the tests settled:**
- **Rate limits key on the visitor on the tailnet path.** After 31 POSTs with one `X-Forwarded-For` value the API answered 429, and a second value still got through. So the API keys its limits on exactly the `{client_ip}` the edge sends. `RATE=1` through a Funnel relay (gate 3) confirms the public side.
- **A fresh zecd volume mounted only at `/data` fails `init`** with "Permission denied (os error 13)". The image is distroless, runs as uid 10001 and has no `/data`. The compose files also mount each wallet volume at `/var/lib/zecd`, which the image gives to uid 10001, and the wallet stays in `/data`; [deploy.md](deploy.md) §3 does the same.
- **zecd starts on a volume whose `.lock` was left by another container**, whether that was an `init` container or a killed daemon.
- **The Funnel rule matches on the header alone.** It blocks any request that carries `Tailscale-Funnel-Request`, whatever the value, including `/api/%61dmin/...`, `//api/admin/...` and uppercase variants.
- **The logs are clean.** With web down, the error entry kept neither the path token nor the `Referer`; the access log has no URI or headers. HSTS, `X-Powered-By` and `Server` are absent. Ports 3101 and 18232/18233 are not on the host.
- **Least privilege holds.** The edge runs as uid 65534 with no capabilities and `no-new-privileges`; the wallets run as uid 10001 with no capabilities and `no-new-privileges`. A container on `wallet-watch` resolves `zecd-watch` but not `zecd-escrow`, and one on `monitor` reaches `edge:8080/api/health` (200) but neither `server` nor `web`.
- **Memory.** Each zecd holds about 455 MiB of its own memory on a fresh wallet, so the wallets get 1.5 GiB; the other services use under 80 MiB (limits in `compose.yaml`).
- **The demo override keeps away from the live data.** `docker compose -f compose.yaml -f infra/compose.demo.yaml config`, run beside a `.env` with live-looking values, gives project `qaqpa-demo`, no env file, an empty bot token, Overpay token and zecd URLs, and only the volume `demo-data`. `-p` and `COMPOSE_PROJECT_NAME` (shell or the folder's `.env`) beat `name:`; never point them at `qaqpa`, because `up` would then replace the live containers. Even then the override never mounts or deletes the live volumes: with the name forced, `down -v` left a stand-in `server-data` volume untouched.
- **The old Docker path is retired.** `infra/docker-compose.yml` is project `qaqpa-local`, and its healthcheck also uses `/api/health`.

**Left for the web owner:** with `output: "standalone"` in `next.config.ts`, the last stage of `web.Dockerfile` could copy `.next/standalone`, `.next/static` and `public` instead of `node_modules`, and the web image would shrink from 1.06 GB.
