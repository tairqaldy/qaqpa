# Qaqpa

Qaqpa sells access to private Telegram channels for shielded ZEC, holds money for safe deals between two people (Kepil), and explains a creator's income in tenge (Esep). Built at Zcash Build Weekend 2026 in Kazakhstan. It runs on Zcash testnet.

**Entries:** Category I, Payments, Finance & Commerce, plus the Overpay challenge "Open for Business".

Read next: [how it works](docs/how-it-works.md) (flows, money rules, state machines), [how we use Zcash](docs/zcash.md), [who sees what](docs/privacy.md), [security model](docs/security.md), [run and self-host](docs/deploy.md), [check our claims](docs/verify.md), the [demo video script](docs/demo-script.md).

## 1. Team

| Name | GitHub | Role |
| --- | --- | --- |
| Tair Kaldybayev | [tairqaldy](https://github.com/tairqaldy) | Product, backend, bot and Zcash integration, submission |
| Amina Aktayeva | [omodotori](https://github.com/omodotori) | Design and the web app |
| Dameli Kalikhanova | [dameo111](https://github.com/dameo111) | Team member |

## 2. Project Description

**The problem.** Creators in Kazakhstan sell access to private Telegram channels and sell channels and usernames to each other. Cards and KYC exclude many buyers, a payment on a public chain shows the creator's income to everyone, and deals between strangers run on a human "guarantor" in a chat, which is where the scams happen.

**Who it is for.** Telegram channel creators and their paying members, people who buy and sell Telegram channels or services, and creators who must report income.

**How it works.** Three parts, one server.

- **Passes.** A subscriber taps "Request to join" on a private channel. The bot sends them the price in tenge. "Pay right here" shows the exact ZEC amount, held for 30 minutes, and the pass's own shielded address, with copy buttons. The other button opens the pass page in the web app (section 5), with the same amount and address as a ZIP-321 QR code. When the payment appears unconfirmed, the bot tells the subscriber it has seen it. At 1 confirmation the bot approves the join request. The pass expires, enters a grace period, and the bot removes the member if they do not renew.
- **Kepil deals.** Two people agree a deal in the bot (a channel sale or a service). The AI turns free text into a terms card, which the person confirms. The other side joins through a single-use invite link. The buyer pays into the deal's own escrow address and Kepil holds the money. For a channel sale the bot checks that the channel's owner changed to the buyer, then pays the seller the price minus a 1% fee. If the seller misses the deadline, the buyer is refunded. Each deal pays out once. Kepil holds other people's money, so it is testnet only: the server refuses to start with escrow switched on and `NETWORK=mainnet`.
- **Esep.** The creator picks a month. The server computes totals, tenge values at the National Bank rate and the tax figures in code. Overpay's model (`openai/gpt-5-mini`) only writes the explanation in Kazakh, Russian or English. The server rejects an answer whose tax base or tax differs from the computed ones. It also reads the headline, summary, highlights and tax explanation for tenge amounts: a number that a marker touches (₸, KZT, tenge, тенге or теңге before or after it, тг or т. after it), multiplied by a scale word if it has one ("5 млн ₸", "7k KZT"), and both ends of a range or list ("2 000–6 000 ₸", "от 2 000 до 6 000 ₸"). Each must be plain digits, or thousands split by commas or by spaces and apostrophes, with at most 2 decimals. Its value must be a number in the data the model was given, that number rounded or cut to whole tenge, or that number rounded at the scale written ("1,3 млн ₸"). After one retry the server shows a labelled report built from the code's numbers. Numbers without a marker, a bare 1- or 2-digit number at the end of a range, flags, next steps and the disclaimer are not checked ([the full rule](docs/spec/ai-and-tax.md)).

**Why this is new.** Paid Telegram channels already exist. Tribute takes card payments, keeps 10% of each one and asks the creator to pass verification. Telegram's own Stars subscription links have a fixed 30-day period and are paid in Stars bought with a card or through an app store; creators cash out through Fragment into TON, a public chain. Shielded ZEC payments for merchants also exist: CipherPay and Sotto give each invoice its own address from a viewing key. CipherPay has subscriptions but no tenge and no Telegram; Sotto has payment links but no subscriptions. Qaqpa uses the same address-per-payment idea where these creators already sell. The subscriber pays shielded ZEC with no Qaqpa account. The bot lets them into the channel by itself. Each pass has its own address, so the creator sees which pass was paid but not the paying wallet. Kepil escrow for deals between two people and a monthly income report in tenge come on top.

More detail: [docs/how-it-works.md](docs/how-it-works.md).

## 3. Zcash Integration

**What Zcash does here.** Every payment goes to a shielded address on Zcash testnet; the chain hides the sender and the amount when the payer pays from a shielded balance. Zcash is the whole payment layer: no card, no stablecoin, no second chain.

**Orchard address, Ironwood pool, checked on 19 Dec.** Qaqpa asks zecd only for addresses with an Orchard receiver. Since the NU6.3 upgrade, money sent to an Orchard receiver lands in the Ironwood shielded pool, while the address format stays the same ([zecd documentation](https://zecd.org/)). We checked all seven transactions in Qaqpa's two wallets on 19 Dec on two explorers, [testnet.zcashexplorer.app](https://testnet.zcashexplorer.app) and [CipherScan](https://testnet.cipherscan.app): each is a version 6 transaction with an Ironwood bundle of 2 actions, no transparent inputs or outputs and a 10,000 zat fee. Our zecd wallets list every receive and send with `pool: "ironwood"`. The explorer JSON and the redacted zecd listings are in [docs/api-examples/ironwood](docs/api-examples/ironwood/README.md); `node --import tsx scripts/verify.ts` checks the transactions again, and [docs/verify.md](docs/verify.md) explains every check and its limits.

- **Per-pass addresses from a viewing key.** The creator's unified full viewing key (UFVK, [ZIP-316](https://zips.z.cash/zip-0316)) is loaded into a watch-only zecd. For each pass the server calls zecd's `z_getaddressforaccount` with only the Orchard receiver and a fixed index, starting at 1001. Every pass has its own address, and a payment is matched to its pass by the address it arrived at, not by a memo.
- **Payment requests.** The API gives every pass and deal payment a [ZIP-321](https://zips.z.cash/zip-0321) link with a base64url memo (`Pass 1001`, `Kepil 1`). The bot's "Pay right here" message gives the address and amount on their own, for wallets that drop the memo.
- **Watch-only plus escrow.** One zecd instance is watch-only (UFVK, cannot spend) for passes. A second zecd instance holds the escrow spending wallet for Kepil. Payouts use `z_sendmany` with the `FullPrivacy` policy. A payout or refund address must be a unified address with an Orchard receiver.
- **Confirmations.** 0 confirmations shows "seen"; 1 activates a pass or funds a deal; escrow spends only after 10 ([ZIP-315](https://zips.z.cash/zip-0315)). If a counted payment is reorged out, it leaves every sum and the server logs it; access already granted is not taken back.
- **Libraries and protocols:** zecd (`ghcr.io/zecrocks/zecd:0.11.0-rc1`, JSON-RPC), lightwalletd on testnet, ZIP-316, ZIP-321, ZIP-302 memos, ZIP-317 fees, ZIP-315.

Details and the reasoning: [docs/zcash.md](docs/zcash.md).

**What stays private.** The chain shows that a shielded transaction happened, and its fee. It does not show the receiver or the memo, nor the sender and the amount when the payer pays from a shielded balance (a payment from a transparent address shows that address and the amount). The AI sees only per-payment rows (date, plan, ZEC, tenge) and totals, never addresses, transaction ids, Telegram ids or memos. The accountant sees the income export, not who paid.

**Who can see what.**

| Party | Sees | Does not see |
| --- | --- | --- |
| Anyone on the chain | A shielded transaction and its fee; for a payment from a transparent address, also that address and the amount | Receiver and memo; sender and amount too, when paid from a shielded balance |
| The creator's Qaqpa server | Pass number, amount, time; the subscriber's Telegram ID from the join request until the pass expires (a never-paid or partly paid pass: until 30 days after its last activity; a partly paid pass keeps its credit, reachable only through its pass link; a new join request after that starts a new pass at full price); in its database, payment memos, delivery notes and dispute text until 30 days after the pass or deal closes, while amounts, dates and txids stay for the books (zecd's wallet on the same server keeps every memo) | The payer's wallet, address or other transactions |
| Telegram | Channel membership and the bot's messages: exact ZEC and tenge amounts, the pass or deal address, when a payment was seen, deal prices and payout txids, and any address a user types into the chat | Which wallet sent a payment |
| The AI model (through Overpay) | Payment rows and totals for the month; the text a user types to describe a deal | Addresses, transaction ids, Telegram ids, memos |

Known limits (the server operator sees Telegram IDs, Kepil is custodial, rate APIs see the server's IP) are in [docs/privacy.md](docs/privacy.md). Threats and defences are in [docs/security.md](docs/security.md).

## 4. Installation

- **Prerequisites:** Node.js 22.13 or newer (the server uses the built-in `node:sqlite`), corepack (ships with Node). For the real testnet setup also Docker, a Telegram bot token, a Zcash testnet UFVK and an escrow wallet. The demo needs none of these.
- **Dependencies:** installed by pnpm: [hono](https://hono.dev), `@hono/node-server`, [grammY](https://grammy.dev), [zod](https://zod.dev), `@overpay/sdk` 0.0.2, `tsx`, `vitest`, TypeScript 5.9; for the web app, Next.js 16, React 19, Tailwind CSS 4, shadcn/ui (Radix), `motion`, three.js and `qrcode` 1.5.4.
- **Steps:**

```bash
corepack enable
pnpm install
cp .env.example .env
```

## 5. Running the Project

**Configuration.** Copy `.env.example` to `.env`. An empty service setting means "use the in-memory fake", so the same build runs the demo and the real testnet setup. Never put a seed phrase, spending key or bot token in the repo. For testnet you set `DEMO_MODE=0`, `ADMIN_TOKEN` (24+ random characters, `openssl rand -hex 24`), `ZECD_URL`, `ESCROW_ZECD_URL`, both zecd RPC passwords, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHANNEL_ID` and `OVERPAY_TOKEN`; every variable is listed in `.env.example`. The server never reads the viewing key: it goes into the watch-only zecd once, at `init`. Both zecd wallets are light clients that read blocks from the public testnet lightwalletd (`testnet.zec.rocks`), so no full node is needed. Wallet setup, Docker and ports: [docs/deploy.md](docs/deploy.md).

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

Real responses are saved in [docs/api-examples](docs/api-examples).

**The web app.** `apps/web` (Next.js 16) has these pages:

- `/p/<token>`: the pass page: price in tenge and ZEC, a ZIP-321 QR code, copy buttons for the address and amount, "Open in wallet", the live status, and renewal.
- `/d/<token>`: one side's deal page: the terms, the buyer's payment QR with its memo, and the status timeline with payout txids.
- `/dashboard`: the creator's pages, after signing in with `ADMIN_TOKEN`: overview, `/dashboard/ledger` (with CSV export), `/dashboard/plans`, `/dashboard/deals` and `/dashboard/esep` (what the AI sees, the report, and a print view at `/dashboard/esep/print`).
- `/` (landing), `/start` (a first testnet payment, step by step), `/how-it-works`, `/privacy`, `/creators`, `/terms`, `/status`, and `/styleguide` with the demo links for mock mode.

```bash
pnpm --filter web dev                          # http://127.0.0.1:3100 on sample data
NEXT_PUBLIC_USE_MOCKS=0 pnpm --filter web dev  # real data: start the server first (pnpm demo)
```

The browser calls `/api` on the web app's own address, and Next forwards it to the server at `127.0.0.1:3101` (`API_HOST` and `API_PORT` in the environment change it). `next dev` uses the sample data in `apps/web/mocks` unless `NEXT_PUBLIC_USE_MOCKS=0`; a production build (`pnpm --filter web build`, then `pnpm --filter web start`, also on `127.0.0.1:3100`) uses the API unless `NEXT_PUBLIC_USE_MOCKS=1`. Pages on sample data show a banner. The dashboard needs `ADMIN_TOKEN`: outside demo mode the server will not start without a strong one (24 or more random characters, for example `openssl rand -base64 32`); in demo mode a missing or weak one is replaced by a random token printed once at start. The bot links to the pages at `PUBLIC_BASE_URL`; Telegram refuses a button link that is not https on a public host, so on `localhost` the bot sends the link as text.

The bot also covers the whole payment inside Telegram: "Pay right here" shows the exact amount and the address with copy buttons, for a pass and for the buyer of a deal.

## 6. Testing

```bash
pnpm test        # core and server: about 600 tests, no network
pnpm typecheck   # core and server
pnpm --filter web test        # the web app's own tests
pnpm --filter web typecheck
```

**Expected results:** every core and server test passes and both of their type checks print nothing. The acceptance tests (`packages/core/test/passes.acceptance.test.ts`, `deals.acceptance.test.ts`) run a whole pass and a whole deal against in-memory wallets, a fake Telegram and a settable clock. CI (`.github/workflows/ci.yml`) runs `pnpm typecheck` and `pnpm test` on every push to `main` and on every pull request; it does not run the web app's commands yet.

**What is verified where.**

| | Demo mode (in-memory) | Real zecd on testnet |
| --- | --- | --- |
| Creator setup in the bot (add bot, price, period, join link) | Tested with a fake Telegram | **Tested by hand** on testnet on 19 Dec with @atd_zcash_bot and a private test channel; no record of it is saved in this repo |
| Pass: quote, payment, activation | Runs end to end, tested | **Done** 19 Dec 17:32: 0.00641309 TAZ (2 000 ₸) paid to pass 1001; the watch-only wallet saw it at diversifier index 1001 with memo "Pass 1001", and the pass went active about 12 s after the send (one run; testnet blocks come about every 26 s, so a first confirmation often takes longer). Tx `67a413540168fa384dc09073f2b585045855fbeb20a7bce9c5d2e5e36c79ae30` |
| Pass: grace, expiry, renewals | Runs end to end, tested | Not yet run live (takes days of clock time) |
| Kepil: terms, funding, release, refund, one payout | Runs end to end, tested | **Done** 19 Dec, deal №1, a 0.02 TAZ service deal: funded by tx `60c1e1c2c226057c02635c5e43636c84f2346cb2e0205b3de652f4a3952a3ae3`; after 10 confirmations Kepil paid the seller 0.0198 TAZ, tx `e06a17d994250c6aed7d88694ef6a1628a8dd0cba65078877002fa1bb0481483`; the 1% fee stays in escrow. The seller side ran in the bot (`/deal`, AI terms card, payout address). The buyer side ran through the HTTP API with a second testnet wallet, because we had one Telegram account; this was before the single-use invite, which now makes the buyer open the invite in Telegram first. The run found two bugs, both fixed: Telegram refuses inline URL buttons that point to localhost (now any button URL that is not https on a public host name becomes a line of text), and escrow confirmations stopped counting at 4 (now read with `gettransaction`). A refund and a channel sale have not run live |
| Esep with the Overpay model | Tested against a scripted model | **Done**: six live calls to `openai/gpt-5-mini` through Overpay on 19 Dec, 3.39 ¢ in all, failures included ([overpay-live-runs.json](docs/api-examples/overpay-live-runs.json)). Esep: two runs failed and stored the labelled fallback report, two passed the number check (0.64 ¢ and 0.63 ¢). Deal terms: one run spent its tokens on hidden reasoning, so the cap was raised to 3000 tokens; the next passed (0.34 ¢) |

A row says "Done" only with a transaction id or a recorded live call.

## 7. Project Limitations

- **Incomplete:** a channel sale, a refund and a deal with both sides in Telegram have not run live (deal №1 was a service deal with the buyer over the API); no live testnet run through the web pages is recorded (section 6 lists the runs); the AI summary of a dispute (the operator resolves disputes by hand), personal-username deals, an automatic Overpay top-up and "Ask the channel" are not built.
- **Kepil is custodial.** The escrow wallet holds the buyer's money until release. Holding other people's crypto for a fee is a licensed activity in most places, so deals are testnet only (`loadConfig` refuses `ESCROW_ENABLED=1` with `NETWORK=mainnet`) and a real service would need a licence or a non-custodial design (a 2-of-3 FROST multisig is future work).
- **Testnet coins have no value.** Tenge figures are shown at the mainnet price for illustration.
- **One creator per server.** The creator runs their own instance with their own bot token and viewing key.
- **Telegram sees payment details.** The bot's messages carry amounts, the pass or deal address and payout txids, and bot chats are not end-to-end encrypted ([docs/privacy.md](docs/privacy.md)).
- **Escrow spends only after 10 confirmations.** Once a deal is verified, its payout leaves at the first poll after its funding has 10 confirmations. Our estimate for a deal verified as soon as it is funded (1 confirmation) is about 4 minutes: 9 more blocks at about 25 s each. Observed on testnet on 19 Dec: a deal's funding transaction was mined in block 4,762,462 at 12:58:39 UTC and its payout in block 4,762,522 at 13:23:52 UTC, 60 blocks in 1,513 s (about 25 s a block; that payout waited longer than 10 blocks, so the pair measures block time, not the payout delay). This is not only our setting: on 19 Dec zecd refused to spend a 1-confirmation note ("0 zatoshis spendable"), following the ZIP-315 rule for money received from others. Demo mode, with its in-memory wallet, shortens it to 3.
- **Zcash tooling is young.** zecd 0.11.0-rc1 is a release candidate. We checked its RPC shapes against a live testnet daemon on 19 Dec (address derivation, `z_sendmany`, operation status, `listsinceblock`, `gettransaction`), but not over a long run. The Telegram username-sale rules are unverified.
- **Crypto is not recognised as a means of payment in Kazakhstan.** This is a hackathon prototype, not tax or legal advice.

## What existed before the weekend

None of this code. The repository was created on Saturday 19 December 2026, the first day of the event. The team discussed ideas and agreed a spec the same day; the spec is in [docs/spec](docs/spec/README.md). It was written before the build, so where it differs from the code, the code and this README win.

**Reused:**

- Open-source libraries: hono, @hono/node-server, grammy, zod, @overpay/sdk, tsx, vitest, TypeScript; in the web app, Next.js, React, Tailwind CSS, shadcn/ui and Radix, motion, three.js, qrcode, lucide-react, sonner and next-themes.
- zecd (`ghcr.io/zecrocks/zecd:0.11.0-rc1`) as an external wallet service, not modified.
- External data: National Bank of Kazakhstan USD/KZT rate, CoinGecko ZEC/USD price, Zcash testnet lightwalletd.

## How AI tools were used

AI tools are named here as tools. The authors are the three people listed under Team.

- **Claude Code (Anthropic)** was used for coding, tests, code review, documentation drafts, design exploration (SVG logo sketches, a Blender render script) and research. People made the decisions and reviewed the work.
- **Overpay, model `openai/gpt-5-mini`,** runs inside the product: Esep writes the income explanation, and the deal terms card turns free text into structured terms. Numbers are computed in code; the server checks the model's tax figures and tenge amounts and the deal price, channel and deadline before using them.

## Layout

| Path | What |
| --- | --- |
| `packages/core` | Money rules, passes, deals, receipts, rates, zecd client, Overpay, Esep, the SQLite schema, in-memory fakes and the tests |
| `apps/server` | One process: HTTP API (Hono), Telegram bot (grammY), jobs |
| `apps/web` | Next.js web app: pass and deal pages, the creator dashboard with Esep, and the public pages (section 5) |
| `infra` | Dockerfile, `docker-compose.yml` (the server) and `docker-compose.chain.yml` (the two zecd wallets); see [docs/deploy.md](docs/deploy.md) |
| `docs/spec` | The planning spec, written before the build |
| `docs/privacy.md` | Who sees what: passes, deals, the AI, and the known limits |
| `docs/security.md` | Security model: threats, defences and limits |
| `docs/api-examples` | Real API responses from the demo (`pnpm --filter @qaqpa/server examples`) and the log of live Overpay runs |
