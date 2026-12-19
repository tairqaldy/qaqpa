# Qaqpa

Qaqpa sells access to private Telegram channels for shielded ZEC, holds money for safe deals between two people (Kepil), and explains a creator's income in tenge (Esep). Built at Zcash Build Weekend 2026 in Kazakhstan, running on Zcash testnet.

**Entries:** Category I, Payments, Finance & Commerce, plus the Overpay challenge "Open for Business".

Read next: [how it works](docs/how-it-works.md) (flows, money rules, state machines), [how we use Zcash](docs/zcash.md), [who sees what](docs/privacy.md), the [demo video script](docs/demo-script.md).

## 1. Team

| Name | GitHub | Role |
| --- | --- | --- |
| Tair Kaldybayev | [tairqaldy](https://github.com/tairqaldy) | Product and submission lead, backend, Zcash integration |
| Amina Aktayeva | [omodotori](https://github.com/omodotori) | Kepil deal design, web app |
| Dameli Kalikhanova | [dameo111](https://github.com/dameo111) | Telegram bot |

TODO (team): confirm each person's role line before submission.

## 2. Project Description

**The problem.** Creators in Kazakhstan sell access to private Telegram channels and sell channels and usernames to each other. Cards and KYC exclude many buyers, a payment on a public chain shows the creator's income to everyone, and deals between strangers run on a human "guarantor" in a chat, which is where the scams happen.

**Who it is for.** Telegram channel creators and their paying members, people who buy and sell Telegram channels or services, and creators who must report income.

**How it works.** Three parts, one server.

- **Passes.** A subscriber taps "Request to join" on a private channel. The bot replies with a pass page that shows the price in tenge, the same amount in ZEC for 30 minutes, and a ZIP-321 payment link with a QR code. Every pass has its own shielded address. When the payment reaches 1 confirmation, the bot approves the join request. Before that it shows "payment seen". The pass expires, enters a grace period, and the bot removes the member if they do not renew.
- **Kepil deals.** Two people agree a deal in the bot (a channel sale or a service). The AI turns free text into a terms card. The buyer pays into the deal's own escrow address and Kepil holds the money. For a channel sale the bot checks that the channel's owner changed to the buyer, then pays the seller the price minus a 1% fee. If the seller misses the deadline, the buyer is refunded. Each deal pays out once. Kepil holds other people's money, so it is testnet only.
- **Esep.** The creator picks a month. The server computes totals, tenge values at the National Bank rate and the tax figures in code. Overpay's model (`openai/gpt-5-mini`) only writes the explanation in Kazakh, Russian or English, and the server rejects any answer whose numbers differ from the computed ones.

More detail: [docs/how-it-works.md](docs/how-it-works.md).

## 3. Zcash Integration

**What Zcash does here.** Every payment is a shielded Orchard payment on Zcash testnet. Zcash is the whole payment layer: there is no card, no stablecoin and no second chain.

- **Per-pass addresses from a viewing key.** The creator gives the server a unified full viewing key (UFVK, [ZIP-316](https://zips.z.cash/zip-0316)). The server asks zecd for `z_getaddressforaccount` at a fixed index per pass, starting at 1001, so every pass has its own address and the pass is matched by the address the money arrived at, not by a memo.
- **Payment requests.** The pass page shows a [ZIP-321](https://zips.z.cash/zip-0321) link with a base64url memo (`Pass 1001`), plus copy fields for wallets that drop the memo.
- **Watch-only plus escrow.** One zecd instance is watch-only (UFVK, cannot spend) for passes. A second zecd instance holds the escrow spending wallet for Kepil. Payouts use `z_sendmany` with the `FullPrivacy` policy.
- **Confirmations.** 0 confirmations shows "seen", 1 confirmation activates a pass, escrow spends only after 10 confirmations ([ZIP-315](https://zips.z.cash/zip-0315)). A transaction that is dropped in a reorg is marked and no longer counts.
- **Libraries and protocols:** zecd (`ghcr.io/zecrocks/zecd:0.11.0-rc1`, JSON-RPC), lightwalletd on testnet, ZIP-316, ZIP-321, ZIP-302 memos, ZIP-317 fees, ZIP-315.

Details and the reasoning: [docs/zcash.md](docs/zcash.md).

**What stays private.** The chain shows that a shielded transaction happened, and its fee. It does not show the sender, the receiver, the amount or the memo. The AI sees only per-payment rows (date, plan, ZEC, tenge) and totals, never addresses, transaction ids, Telegram ids or memos. The accountant sees the income export, not who paid.

**Who can see what.**

| Party | Sees | Does not see |
| --- | --- | --- |
| Anyone on the chain | A shielded transaction and its fee | Sender, receiver, amount, memo |
| The creator's Qaqpa server | Pass number, amount, time, and the subscriber's Telegram ID while the pass is active or in grace | The payer's wallet, address or other transactions |
| Telegram | Channel membership and the bot's messages | The payment |
| The AI model (through Overpay) | Payment rows and totals for the month | Addresses, transaction ids, Telegram ids, memos |

Known limits (the server operator sees Telegram IDs, Kepil is custodial, rate APIs see the server's IP) are in [docs/privacy.md](docs/privacy.md).

## 4. Installation

- **Prerequisites:** Node.js 22.12 or newer, corepack (ships with Node). For the real testnet setup also Docker, a Telegram bot token, a Zcash testnet UFVK and an escrow wallet. The demo needs none of these.
- **Dependencies:** installed by pnpm: [hono](https://hono.dev), `@hono/node-server`, [grammY](https://grammy.dev), [zod](https://zod.dev), `@overpay/sdk` 0.0.2, `tsx`, `vitest`, TypeScript 5.9.
- **Steps:**

```bash
corepack enable
pnpm install
cp .env.example .env
```

## 5. Running the Project

**Configuration.** Copy `.env.example` to `.env`. An empty service setting means "use the in-memory fake", so the same build runs the demo and the real testnet setup. Never put a seed phrase, spending key or bot token in the repo. For testnet you set `DEMO_MODE=0`, `ZECD_URL`, `ZECD_UFVK`, `ESCROW_ZECD_URL`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHANNEL_ID` and `OVERPAY_TOKEN`; every variable is listed in `.env.example`. The zecd containers start with `docker compose -f infra/docker-compose.yml --profile chain up` and need a Zebra node and their own config ([docs/zcash.md](docs/zcash.md)).

**Run the demo (no wallet, no bot, no AI key):**

```bash
pnpm demo            # API on http://127.0.0.1:3101 with an in-memory wallet, bot and AI
```

Then, in another terminal:

```bash
curl -s localhost:3101/api/plans
curl -s -X POST localhost:3101/api/passes -H 'content-type: application/json' -d '{"planSlug":"insider"}'
curl -s -X POST localhost:3101/api/demo/simulate -H 'content-type: application/json' -d '{"token":"<token>"}'
curl -s localhost:3101/api/passes/<token>      # seen, then active within about 15 s
curl -s -X POST localhost:3101/api/demo/deals  # a deal with both sides' links
```

Real responses are saved in [docs/api-examples](docs/api-examples). The web app (`apps/web`, Next.js, port 3100, proxies `/api/*` to the server) is built by Amina and is not yet in this checkout. TODO (team): update this line when `apps/web` lands.

## 6. Testing

```bash
pnpm test        # 168 tests, no network
pnpm typecheck   # core and server
```

**Expected results:** every test passes and both type checks print nothing. The acceptance tests (`packages/core/test/passes.acceptance.test.ts`, `deals.acceptance.test.ts`) run a whole pass and a whole deal against in-memory wallets, a fake Telegram and a settable clock. CI (`.github/workflows`) runs the same two commands on every push.

**What is verified where.**

| | Demo mode (in-memory) | Real zecd on testnet |
| --- | --- | --- |
| Creator setup in the bot (add bot, price, period, join link) | Tested with a fake Telegram | **Done live** on 19 Dec with @atd_zcash_bot and a private test channel |
| Pass: quote, payment, activation | Runs end to end, tested | **Done** 19 Dec 17:32: 0.00641309 TAZ (2 000 ₸) paid to pass 1001; the watch-only wallet saw it at diversifier index 1001 with memo "Pass 1001" and the pass went active in about 12 s. Tx `67a413540168fa384dc09073f2b585045855fbeb20a7bce9c5d2e5e36c79ae30` |
| Pass: grace, expiry, renewals | Runs end to end, tested | Not yet run live (takes days of clock time) |
| Kepil: terms, funding, release, refund, one payout | Runs end to end, tested | **Escrow wallet checked** 19 Dec: funded with 0.05 TAZ (tx `3c2bb4ab6cba325b706bfa432eb8a31f356a839e7e3651e40c66176a64af8690`), then paid out 0.01 TAZ through Qaqpa's own zecd client after 10 confirmations (tx `7224b5db94bb1da0b4ff1060d150689a4b2ec73b0197a25dbc2a3698c9577850`). A whole deal through the bot is not yet run live |
| Esep with the Overpay model | Tested against a scripted model | **Done**: a real report from `openai/gpt-5-mini` through Overpay, 0.64 ¢ per report |

A row says "Done" only with a transaction id or a recorded live call.

## 7. Project Limitations

- **Incomplete:** the web app is not in this checkout yet; a whole Kepil deal has not yet been run through the bot on testnet (the escrow wallet's payout has); the AI summary of a dispute (the operator resolves disputes by hand), personal-username deals, an automatic Overpay top-up and "Ask the channel" are not built.
- **Kepil is custodial.** The escrow wallet holds the buyer's money until release. Holding other people's crypto for a fee is a licensed activity in most places, so deals are testnet only and a real service would need a licence or a non-custodial design (a 2-of-3 FROST multisig is future work).
- **Testnet coins have no value.** Tenge figures are shown at the mainnet price for illustration.
- **One creator per server.** The creator runs their own instance with their own bot token and viewing key.
- **Escrow spends only after 10 confirmations**, so a payout comes about 12 minutes after the deal is funded. This is not only our setting: on 19 Dec zecd refused to spend a 1-confirmation note ("0 zatoshis spendable"), following the ZIP-315 rule for money received from others. Demo mode, with its in-memory wallet, shortens it.
- **Zcash tooling is young.** zecd 0.11.0-rc1 is a release candidate. We checked its RPC shapes against a live testnet daemon on 19 Dec (address derivation, `z_sendmany`, operation status, `listsinceblock`), but not over a long run. The Telegram username-sale rules are unverified.
- **Crypto is not recognised as a means of payment in Kazakhstan.** This is a hackathon prototype, not tax or legal advice.

## What existed before the weekend

Nothing of this code. The repository was created on Saturday 19 December 2026, the first day of the event. The team had discussed ideas and written a spec the same day; the spec is in [docs/spec](docs/spec/README.md).

**Reused:**

- Open-source libraries: hono, @hono/node-server, grammy, zod, @overpay/sdk, tsx, vitest, TypeScript.
- zecd (`ghcr.io/zecrocks/zecd:0.11.0-rc1`) as an external wallet service, not modified.
- External data: National Bank of Kazakhstan USD/KZT rate, CoinGecko ZEC/USD price, Zcash testnet lightwalletd.

## How AI tools were used

AI tools are named here as tools. The authors are the three people listed under Team.

- **Claude Code (Anthropic)** was used as a coding assistant for scaffolding, tests and review, under the team's direction. The team wrote the spec, made the product and design decisions and reviewed every change.
- **Overpay, model `openai/gpt-5-mini`,** runs inside the product: Esep writes the income explanation, and the deal terms card turns free text into structured terms. Numbers are computed in code and checked against the model's answer.
- TODO (team): add any other AI tool used (design, images, video, translation).

## Layout

| Path | What |
| --- | --- |
| `packages/core` | Money rules, passes, deals, receipts, rates, zecd client, Overpay, Esep, the SQLite schema, in-memory fakes and the tests |
| `apps/server` | One process: HTTP API (Hono), Telegram bot (grammY), jobs |
| `apps/web` | Next.js front end (Amina; not yet in this checkout) |
| `infra` | Dockerfile and compose (server; zecd wallets under the `chain` profile) |
| `docs/spec` | The specification we build against |
| `docs/privacy.md` | Who sees what: passes, deals, the AI, and the known limits |
| `docs/api-examples` | Real API responses from the demo (`pnpm --filter @qaqpa/server examples`) |
