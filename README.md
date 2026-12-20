# Qaqpa

**Private access. Provable income.** Qaqpa (қақпа, "the gate") sells access to private Telegram channels for shielded ZEC, holds the money in escrow for deals between two people (Kepil), and turns shielded income into a tenge report and tax draft (Esep). Built at Zcash Build Weekend 2026 in Kazakhstan. It runs on Zcash testnet.

[Live app](https://qaqpa.vercel.app) · [Telegram bot](https://t.me/atd_zcash_bot) · [Code](https://github.com/tairqaldy/qaqpa) · [Docs index](docs/README.md) · [User guide](docs/guide.md) · [Research](docs/research.md)

Launch film (0:58), the video we submitted: [watch it](apps/web/public/media/qaqpa-launch.mp4). It also plays near the top of the [live site](https://qaqpa.vercel.app/#film).

Full demo (1:58, no sound, sped up 2.5×), recorded on 20 Dec: the live site (landing, creator setup, a pass page, a deal page, the dashboard and the Mini App on sample data, Esep, the status page), then Kepil deal №2 in Telegram, from terms to refund, and `pnpm verify` passing 10 of 10. [Watch it](apps/web/public/media/qaqpa-demo.mp4), or on the [live site](https://qaqpa.vercel.app/#demo).

[![Full demo of the live site and the bot](apps/web/public/media/qaqpa-demo.jpg)](apps/web/public/media/qaqpa-demo.mp4)

![Qaqpa: landing page, creator dashboard on sample data, a Kepil deal page and the Telegram Mini App](docs/media/hero.jpg)

**Entries:** Category I, Payments, Finance & Commerce, plus the Overpay challenge "Open for Business". **Licence:** MIT ([LICENSE](LICENSE)); reused code and its licences: [docs/licenses.md](docs/licenses.md).

> **Testnet only, on purpose.** Test coins (TAZ) have no value. Kazakh law does not recognise unbacked digital assets such as ZEC as a means of payment, so real use there would need tenge settlement through a licensed provider ([section 7](#7-project-limitations)). The server refuses to run escrow on mainnet.
>
> **The live app can go offline.** Its web pages run on Vercel, but the API, bot, database and both wallets run on the team's own machine behind a tunnel ([docs/production.md](docs/production.md), section 0). After judging it may be down. `pnpm demo:all` always works on your machine and needs no wallet, bot or key.

## 60-second judge path

| # | Open or run | What it proves |
| --- | --- | --- |
| 1 | [qaqpa.vercel.app](https://qaqpa.vercel.app) and [/start](https://qaqpa.vercel.app/start) | The product, in three languages (EN, RU, KK), and a first testnet payment walked step by step |
| 2 | [/d/sample](https://qaqpa.vercel.app/d/sample) | Our real Kepil deal №1: 0.02 TAZ in, 0.0198 TAZ paid out, with explorer links |
| 3 | [/creators](https://qaqpa.vercel.app/creators#setup) | Creator onboarding in 5 guided steps: the bot's real setup messages, then the real Mini App screen as a sample payment lands |
| 4 | [/tg?mock=creator](https://qaqpa.vercel.app/tg?mock=creator) and [/tg?mock=newcreator&screen=home](https://qaqpa.vercel.app/tg?mock=newcreator&screen=home) | The Telegram Mini App on sample data, including a new creator's setup checklist; the bot's menu button opens the live one |
| 5 | [/dashboard](https://qaqpa.vercel.app/dashboard), then "Look around with sample data" | The creator's ledger, deals and Esep ("What the AI sees"), with no token; also the [form 910.00 draft](https://qaqpa.vercel.app/dashboard/esep/form910?sample=1), Kazakhstan's half-year declaration filled in by code |
| 6 | `pnpm demo:all`, then `pnpm demo:deal` | The whole stack locally in demo mode: pass, deal, Esep, every simulated payment labelled |
| 7 | `pnpm verify` | Re-checks our ten live testnet transactions on two public explorers ([docs/verify.md](docs/verify.md)) |
| 8 | [Kepil deal №2 in Telegram](docs/media/demo/kepil-deal2-1-terms.jpg) ([dispute](docs/media/demo/kepil-deal2-2-disputed.jpg), [refund](docs/media/demo/kepil-deal2-3-refunded.jpg)) | Two real Telegram accounts on 20 Dec: terms read without the AI, payment, delivery, dispute and a refund with its txid |
| 9 | Write to [@atd_zcash_bot](https://t.me/atd_zcash_bot) in your own words, e.g. "how do I sell access to my channel?" | The live bot on testnet: it asks before anything goes to the AI, then answers and opens the right step. A seed phrase or a private key is stopped before any AI call ([screen](docs/media/demo/assistant-seed-key-stop.jpg)) |

## What it is

- **Passes.** A creator sets a price in tenge. A subscriber opens the join link, pays ZEC from a shielded wallet to a pass-specific address, and the bot approves the join request at 1 confirmation. No Qaqpa fee on passes.
- **Kepil.** Escrow for a channel sale or a service. The buyer pays the deal's own address; money is released to the seller or refunded. Custodial, so testnet only.
- **Esep.** Income in ZEC becomes a tenge report and a tax draft. Code computes the numbers; an AI model (through Overpay) only writes the explanation, and the server checks its figures. Esep for hire (`/esep`) does the same for anyone's CSV.
- **Mini App.** `/tg`: a Telegram account's passes and deals, the creator's month, and a three-step wallet walkthrough for newcomers.
- **Creator setup.** In the bot it is three questions: make it admin of a private channel, set a price in whole tenge, choose monthly or one payment forever. It replies with the join link. [/creators](https://qaqpa.vercel.app/creators#setup) walks a visitor through it in five steps, from opening the bot to the first payment. The live demo bot already has its creator (one creator per server), so a visitor cannot connect their own channel to it; to sell your own, run your own copy ([docs/deploy.md](docs/deploy.md)). Walkthrough: [docs/guide.md](docs/guide.md).

Read next: [how it works](docs/how-it-works.md), [how we use Zcash](docs/zcash.md), [who sees what](docs/privacy.md), [security model](docs/security.md), [run and self-host](docs/deploy.md), [check our claims](docs/verify.md), [research](docs/research.md).

## Status and evidence

Details and every txid are in [What works now](#what-works-now). In short:

| Area | Status | Evidence |
| --- | --- | --- |
| Pass payment and activation | Live on testnet | [pass-active.json](docs/api-examples/pass-active.json), [Ironwood evidence](docs/api-examples/ironwood/README.md) |
| Kepil service deal, funding and payout | Live on testnet | [/d/sample](https://qaqpa.vercel.app/d/sample), [Ironwood evidence](docs/api-examples/ironwood/README.md) |
| Esep for hire, paid and reported | Live on testnet | [esep-for-hire-live.json](docs/api-examples/esep-for-hire-live.json) |
| Overpay AI calls and cost | Live, 16 calls | [overpay-live-runs.json](docs/api-examples/overpay-live-runs.json) |
| Wallet reconciliation | Live | [reconcile-live.json](docs/api-examples/reconcile-live.json) |
| Kepil in Telegram with two real accounts: dispute and refund | Live on testnet, deal №2 | [bot screens](docs/media/demo/kepil-deal2-3-refunded.jpg), [Ironwood evidence](docs/api-examples/ironwood/README.md) |
| AI assistant in the bot; a seed phrase or a key is stopped before any AI call | Live on testnet, 20 Dec | [bot screen](docs/media/demo/assistant-seed-key-stop.jpg): an answer, a seed phrase stopped, and a fake spending key before the fix (cut out, then answered) and after it (stopped) |
| Renewals, channel sale | Demo mode and tests, not live | `pnpm demo:deal` |
| Mini App | Registered as the bot's menu button; checked on sample data and in tests; real-device checks not recorded | [docs/miniapp.md](docs/miniapp.md) |

Tests and checks, measured on 20 December before submission:

- `pnpm test`: 1475 tests in 92 files pass.
- `pnpm typecheck` and `pnpm lint:web`: no errors.
- `pnpm verify`: 10 of 10 live testnet transactions pass on two public explorers.
- End to end through the public site, 20 Dec 17:33: pass №1032 created on qaqpa.vercel.app, paid 0.00644736 TAZ from a testnet wallet (txid `16e6ba13…921a63e5`, not in `pnpm verify`), seen in 20 seconds and active 82 seconds after sending.
- CI runs the type checks, tests and a production build on every push: [Actions](https://github.com/tairqaldy/qaqpa/actions).

## Submitted version

| | |
| --- | --- |
| Repository | https://github.com/tairqaldy/qaqpa |
| Live app | https://qaqpa.vercel.app (see the offline note above) |
| CI | [GitHub Actions](https://github.com/tairqaldy/qaqpa/actions/workflows/ci.yml): type checks, tests, ESLint and the web build on every push to `main` |
| Network | Zcash testnet only |

## Quick start (local demo)

You need Node.js 22.13 or newer and an internet connection (the server fetches the day's ZEC and tenge rates; it falls back to the last stored rate only if it has one). You do not need a wallet, a Telegram bot or an AI key: demo mode uses an in-memory wallet, a fake bot and a scripted AI, and labels every simulated payment.

```bash
corepack enable && pnpm install
pnpm demo:all    # API in demo mode on 127.0.0.1:3101, web app on http://localhost:3100; prints a dashboard token
```

In a second terminal:

```bash
pnpm demo:deal                  # a Kepil channel sale from payment to "released"; prints the seller's and the buyer's page
pnpm demo:deal username         # a sale of a personal @username
pnpm demo:deal service --open   # a service deal that waits for payment: walk it yourself from the two pages
curl -s -X POST 127.0.0.1:3101/api/passes -H 'content-type: application/json' -d '{"planSlug":"insider"}'   # a new pass and its page link
```

Then open, on `http://localhost:3100`:

- the pass link, and press "Simulate payment" (seen, then active within about 15 s);
- `/start`: a first payment step by step; in demo mode step 3 makes a practice pass;
- `/dashboard` with the printed token (ledger, Esep with "What the AI sees", deals), or `/dashboard?sample=1` for sample data with no token;
- `/esep` for Esep for hire;
- the seller's and the buyer's page that each `pnpm demo:deal` run prints. With `--open` the pages show the pay QR, "Held by Kepil", delivery and the buyer's answer through their Demo controls; a dispute is settled in `/dashboard/deals`;
- `/d/sample` and `/tg?mock=subscriber` (or `?mock=creator`), the Mini App on sample data ([docs/miniapp.md](docs/miniapp.md), section 5).

The first page compiles once, which can take a minute. Ctrl-C stops both servers and deletes the demo database. `pnpm verify` needs internet.

## 1. Team

| Name | GitHub | Role |
| --- | --- | --- |
| Tair Kaldybayev | [tairqaldy](https://github.com/tairqaldy) | Product, backend, bot and Zcash integration, submission |
| Amina Aktayeva | [omodotori](https://github.com/omodotori) | Design and the web app, the form 910.00 draft in Esep, the bot's AI assistant |
| Dameli Kalikhanova | [dameo111](https://github.com/dameo111) | Kepil in the bot: `/delivered` with a note for the buyer, channel-sale tests on full Telegram admin lists, and Kepil sales of a personal @username (`pnpm demo:deal username`) |

## 2. Project Description

**The problem.** Creators in Kazakhstan sell access to private Telegram channels, and sell channels and services to each other. The tools they have tie every payment to a card or to a public chain, and deals between strangers rely on a human "guarantor" in a chat or on a custodial bot ([Habr](https://habr.com/ru/articles/1001526/), [Crypto Bot guide](https://dev.to/ton-adoption/crypto-bot-2026-a-guide-to-telegram-payments-3he5)).

**The demand around it.** Telegram had about 12.5 million monthly users in Kazakhstan in October 2024 ([Astana Times](https://astanatimes.com/2024/10/telegram-to-open-office-in-kazakhstan/)). The paid-channel tools take a cut or hold the money: Tribute keeps 10% of each payment ([fees](https://wiki.tribute.tg/for-content-creators/fees-limits-currencies)) and asks creators to pass verification ([setup](https://wiki.tribute.tg/for-content-creators/how-to-connect-the-bot)). Telegram's own Stars subscriptions have a fixed 30-day period ([API](https://core.telegram.org/api/subscriptions)); Star rewards are held for 21 days and paid out through Fragment at a value Telegram sets ([creator terms](https://telegram.org/tos/content-creator-rewards?setln=en)). Kazakh cards made 2.31 trillion ₸ of internet and mobile payments abroad in January to September 2026 ([Zakon.kz, citing National Bank data](https://www.zakon.kz/finansy/6538024-kazakhstantsy-sovershili-rekordnoe-chislo-platezhey-za-granitsey-oborot-prevysil-4-trln-tenge.html)), but a card payment can be refused for reasons the bank lists, such as online payments switched off, recurring charges blocked or a Visa country block ([Kaspi Guide](https://guide.kaspi.kz/client/ru/gold/shopping/Internet/q95)).

**What a creator keeps.** Inside a bot, Telegram lets digital goods be paid only in Stars ([Bot Payments](https://core.telegram.org/bots/payments-stars)), and in November 2026 it said in-app card payments for digital services would be barred ([Meduza](https://meduza.io/en/news/2026/11/18/telegram-to-bar-in-app-card-payments-for-digital-services-exempting-vpn-bots-in-authoritarian-countries)). Telegram credits a creator $0.013 per Star, after a hold of up to 21 days ([bot developer terms](https://telegram.org/tos/bot-developers), §6.2.4). Telegram publishes no buyer price; in the mobile apps a Star costs about $0.02 (secondary sources, the same value Telegram gives a Star spent on ads). On those figures:

| Route | Buyer pays | Creator gets | Arrives |
| --- | --- | --- | --- |
| Telegram Stars bought in the app | $10.00 (500 Stars) | $6.50, about 65% | after up to 21 days, through Fragment |
| Tribute | $10.00 | $9.00 (10% fee) | per Tribute's terms |
| Qaqpa pass | $10.00 in ZEC, plus a 0.0001 ZEC network fee | $10.00, straight to the creator's own wallet | on confirmation, about 75 seconds a block |

A Kepil deal costs 1% of the price. The Stars rule is also Qaqpa's main risk inside Telegram: see [Project Limitations](#7-project-limitations).

**Who it is for.** Telegram channel creators and their paying members, people who buy and sell channels or services, and anyone who received ZEC and has to report it in tenge.

> **An illustrative persona, not a real user.** We wrote this person to sum up who we built for; the name and the quote are made up.
> Arman, 26, a backend developer in Almaty, runs a free channel of Go and system-design tips with about 3,000 readers. He wants a paid private channel for interview prep at 2,000 ₸ a month. "I want my readers to pay me without my card or my name on every receipt, without a bot keeping 10%, and I want the tax in tenge worked out for me at the end of the month."
> In Qaqpa: he adds the bot to the private channel and sets 2,000 ₸ monthly (passes); readers pay from a shielded wallet and the bot lets them in; the money goes to his own wallet; Esep turns the month into tenge and a tax draft. When he sells a code review to another developer, Kepil holds the payment until he delivers.

**How it works.** One server per creator, five parts.

1. **Passes.** A subscriber opens the creator's join link and taps "Request to join". The bot sends the price in tenge with two buttons. "Pay for access" opens the pass page (`/p/<token>`) with a ZIP-321 QR code. "Pay right here" shows the exact ZEC amount, held for 30 minutes, and the pass's own shielded address in the chat. At 0 confirmations the bot says it has seen the payment; at 1 it approves the join request. The money goes straight to the creator's own wallet; Qaqpa takes no cut of passes. **Renewals:** a shielded wallet cannot be charged automatically, so a pass never renews by itself. The pass page lets the subscriber prepay several periods in one payment (up to the plan's limit, set between 1 and 36), and by default the bot sends reminders 3 days and 1 day before expiry. After expiry comes a grace period, then the bot removes the member, who can rejoin by paying.
2. **Kepil deals.** One side describes the deal to the bot in plain words (`/deal`). The AI turns the text into a terms card, which the person confirms; the code keeps a price or a channel only if the user typed it. When the AI cannot be reached, the bot reads the price, deadline and @channel from the text itself and says so (`localTerms` in [packages/core/src/terms.ts](packages/core/src/terms.ts)). The other side joins through a single-use invite and the buyer pays the deal's own escrow address. For a channel sale the bot reads the channel's owner and admins in Telegram, and when the buyer owns it and no other account is an admin (the seller included), Kepil pays the seller the price minus a 1% fee (at least 10,000 zat). For a service the buyer confirms delivery; if the buyer neither confirms nor disputes within 48 hours of the seller marking it delivered, Kepil releases the money. If the deadline passes before the channel moves or the work is delivered, the buyer is refunded; unclear cases go to the operator as a dispute. Each deal pays out once. Kepil holds other people's money, so it is testnet only: the server refuses `ESCROW_ENABLED=1` with `NETWORK=mainnet`.
3. **Esep, for the creator.** On `/dashboard/esep` the creator picks a month and a tax regime. The server values each payment in tenge at that day's rates (CoinGecko ZEC/USD times the National Bank's USD/KZT) and computes the totals and the tax in code. The page shows "What the AI sees", the exact JSON, before anything is sent. An AI model, called through Overpay, only writes the explanation, in Kazakh, Russian or English. The server rejects an answer whose tax base or tax differs from the code's, and every tenge amount in every text of the answer must be a number from the data (rounded to whole tenge or to the scale written, as in "1,3 млн ₸"). A list item with a wrong amount is dropped; a sentence with one is dropped only if a second request brings no clean answer; if nothing usable comes back, the page shows a labelled report built from the code's numbers (`checkEsepNumbers` and `repairEsep` in [packages/core/src/esep.ts](packages/core/src/esep.ts)). A wallet check compares the month's received outputs in the watch-only wallet with the ledger, output by output, and an auditor CSV gives each payment's txid, block height and pool.
4. **Esep for hire, for anyone** (`/esep` on the web, or `/esep` in the bot). Upload a CSV of ZEC payments you received (date and amount, up to 500 rows within 31 days), pay 0.001 TAZ to the order's own shielded address, and get the tenge report and tax draft at a private link (`/esep/r/<token>`), with the same "What the AI sees" view and number check. The rows, the payload and the report are deleted 7 days after the report; an order nobody pays closes after 2 hours and its rows are deleted.
5. **Telegram Mini App** (`/tg`, opened from the bot). A newcomer can start with "Get started" (`/tg?open=start`, or the bot's "Get a wallet" button): the same three steps as `/start` (a testnet wallet, test coins from the faucet, a practice payment) without leaving Telegram. Qaqpa never creates or holds the wallet; the keys stay in a wallet app. A Telegram account sees its own passes and its side of each Kepil deal, and can do the deal steps that move no money there (mark delivered, confirm receipt, report a problem, decline). The creator also sees the month: income in ZEC and tenge, members, renewals, Kepil fees and the last payments. The server checks Telegram's signature on the launch data before it answers. Following Telegram's rule that digital goods in bots are paid in Stars, the Mini App takes no payment: "Pay on the web" opens the pass or deal page in the browser ([docs/miniapp.md](docs/miniapp.md)).

**Why this is new.** Shielded ZEC checkouts exist: [CipherPay](https://www.cipherpay.app/en/docs/subscriptions) gives each invoice its own address from a viewing key and has subscriptions, but no tenge and no Telegram; [Sotto](https://github.com/ABCharlieEth/sotto) has payment links but no subscriptions. Qaqpa uses the same address-per-payment idea where these creators already sell. The subscriber needs no Qaqpa account, the bot lets them in by itself, and the creator sees which pass was paid but not the paying wallet. Escrow for deals between two people and a tenge tax draft come on top; none of the paid-channel tools we reviewed has a tax view.

**Overpay challenge: can it pay for its own AI?** Esep for hire is the paid AI product. A report costs 0.001 ZEC (`DEFAULT_REPORT_PRICE_ZAT` in [packages/core/src/reports.ts](packages/core/src/reports.ts)). The AI call for our live order cost 0.77 ¢, and the 14 recorded Esep calls cost 0 to 1.34 ¢ each (evidence below); each call's spend is capped, at 5 ¢ by default (`OVERPAY_MAX_CENTS_PER_CALL`). At $680.67 per ZEC on 19 Dec ([CoinGecko API](https://api.coingecko.com/api/v3/simple/price?ids=zcash&vs_currencies=kzt,usd)), 0.001 ZEC is about 68 ¢, so if Esep for hire ran on mainnet, one report would pay for its AI call many times over. Two caveats: our customer payment was testnet TAZ, which has no value, and no job tops up Overpay credits from that income yet (`reloadIfLow` in `packages/core/src/credits.ts` is written and tested, not called). The dashboard's credits tile shows AI spend by kind against Kepil fee revenue.

### What works now

"Live" means a transaction on Zcash testnet or a recorded live call, linked here. Times are Astana time (UTC+5); the timestamps in the evidence files are UTC.

| Feature | Status | Evidence |
| --- | --- | --- |
| Pass: quote, payment, activation | **Live**, 19 Dec 17:32 | 0.00641309 TAZ (2,000 ₸) to pass 1001, tx [`67a41354…79ae30`](https://testnet.zcashexplorer.app/transactions/67a413540168fa384dc09073f2b585045855fbeb20a7bce9c5d2e5e36c79ae30); the pass went active about 12 s after the send (note 1) |
| Kepil service deal: funding and payout | **Live**, 19 Dec | Deal №1: 0.02 TAZ in, tx [`60c1e1c2…2a3ae3`](https://testnet.zcashexplorer.app/transactions/60c1e1c2c226057c02635c5e43636c84f2346cb2e0205b3de652f4a3952a3ae3); after 10 confirmations 0.0198 TAZ to the seller, tx [`e06a17d9…481483`](https://testnet.zcashexplorer.app/transactions/e06a17d994250c6aed7d88694ef6a1628a8dd0cba65078877002fa1bb0481483); the 1% fee stayed in escrow (note 2) |
| Kepil in Telegram with two real accounts: invite, payment, delivery, dispute, refund | **Live**, 20 Dec 16:17–16:38 | Deal №2, a code review for 0.01 TAZ. Tair opened it with `/deal` (the AI was down, so the bot read the terms itself); Amina joined from her own account through the one-time invite and gave a refund address; 0.01 TAZ in, tx [`1698c6d4…9abc06`](https://testnet.zcashexplorer.app/transactions/1698c6d448008e20f8463acbed0aec2403b5127810699f53486743946f9abc06); Tair sent `/delivered`, Amina tapped «Есть проблема», the operator chose refund in `/api/admin/deals/2/resolve`; after 10 confirmations 0.0099 TAZ back to her, tx [`a5b5bb6c…39fc8c`](https://testnet.zcashexplorer.app/transactions/a5b5bb6cbdd8d1455759cb8d7c5ef78a10af800fea5c30e9b9e71a761439fc8c). Screens: [docs/media/demo/](docs/media/demo/) |
| Live transactions fully shielded, in the Ironwood pool | **Live**, checked on two explorers | Ten transactions: seven in our two wallet listings from 19 Dec; the Esep-for-hire payment and deal №2's funding and refund in the explorer JSON; `pnpm verify` re-checks all ten ([explorer JSON and listings](docs/api-examples/ironwood/README.md); how to check them: [docs/verify.md](docs/verify.md), section 3) |
| Esep and deal terms through Overpay | **Live**: 16 model calls, 11.82 ¢ in all | 14 Esep reports and 2 deal-terms drafts ([overpay-live-runs.json](docs/api-examples/overpay-live-runs.json); note 3) |
| Esep for hire | **Live**: order №1, 19 Dec 23:22 | Five made-up payments, 0.001 TAZ paid in tx [`4a96510e…297869`](https://testnet.zcashexplorer.app/transactions/4a96510e937c34f32d46255fd6edea3ee3a0671ee6db12577f62099598297869) (block 4,763,223, Ironwood, checked by `pnpm verify`), report through Overpay for 0.77 ¢ in one attempt, totals checked by hand ([esep-for-hire-live.json](docs/api-examples/esep-for-hire-live.json); note 4) |
| Wallet reconciliation | **Live**: December, 19 Dec 23:27 | 3 received outputs and 2,721,309 zat in both the watch-only wallet and the ledger: the pass, deal №1's payout (it went to the creator's wallet) and the Esep-for-hire order ([reconcile-live.json](docs/api-examples/reconcile-live.json)) |
| Creator setup in the bot (add the bot, price, period, join link) | Run by hand by the team on testnet, 19 Dec; also covered by tests and demo mode | We kept no log or screenshot of the hand run, so treat it as unrecorded; the wording is in `packages/core/src/texts.ts` (`setup.*`), and [/creators](https://qaqpa.vercel.app/creators#setup) walks through the same steps with those texts |
| Renewals, reminders, grace, expiry, partial payments, prepaying several periods | Demo mode and tests | Not run live: it takes days of clock time |
| Deal terms when the AI is down | **Live**, 20 Dec 16:21 | Overpay rejected every model that afternoon ("upstream_unavailable", nothing charged). The bot read the price and deadline from the text itself, said so, and opened deal №2 (0.01 TAZ). Code: `localTerms` in [packages/core/src/terms.ts](packages/core/src/terms.ts) |
| Form 910.00 draft (Kazakhstan's half-year simplified declaration) | Tests and sample data | Built by code from the ledger, no AI: lines 001 to 004, the months and the due dates; lines 005 to 010 are left for the person. Web: `/dashboard/esep/form910`; code: [packages/core/src/tax-form.ts](packages/core/src/tax-form.ts) |
| AI assistant in the bot (plain words: "what deals do I have?", "I want to sell a logo") | Live on the testnet bot since 20 Dec (OpenAI `gpt-4.1-mini`) | It asks before the first message goes out. A seed phrase, a private key or a token stops the message before any AI call. Its tools only read the asker's own passes and deals or open a screen; every money step still needs a tap. Capped at 20 messages per person per hour. Code: [apps/server/src/bot/assistant.ts](apps/server/src/bot/assistant.ts) |
| Kepil channel sale with the owner check | Demo mode (`pnpm demo:deal`) and tests | Not run live: it needs a second account that owns a channel |
| Warning for a payer who paid from a transparent address, wrong-network refusal, data retention, health liveness | Tests | No transparent payment was made live |
| Telegram Mini App: passes, deals, the creator's month, signed sign-in | Tests and sample data | Tests cover the signature check, each route and other accounts' data; the bot's menu button opens https://qaqpa.vercel.app/tg ([docs/miniapp.md](docs/miniapp.md)) |
| Kepil sale of a personal @username | Demo mode (`pnpm demo:deal username`) and tests | Not run live; how soon Telegram's `getChat` shows a changed username is not verified |
| AI dispute summary, "Ask the channel" | Not built | Section 7 |
| Mainnet | Passes only, tried on one Mac on 20 Dec: zecd on mainnet, a pass got a real `u1…` quote; no payment made | [docs/production.md](docs/production.md), section 10 |

Notes on the live runs:

1. The watch-only wallet saw the payment at index 1001 (one run; testnet blocks came about every 26 s). The repo holds no record of the bot approving a live Telegram join request; that step is covered by `apps/server/test/e2e.test.ts` and demo mode.
2. Seller side in the bot; buyer side over the HTTP API with a second wallet, before the single-use invite existed. The run found two bugs, both fixed: Telegram refuses button links to localhost, and escrow confirmations stopped counting at 4.
3. The first two Esep runs failed and stored the labelled fallback report; the last ten, on the live December ledger in Russian and English, passed the number check on the first attempt. One deal draft used up its token cap on hidden reasoning; the next passed, and the cap was raised.
4. Paid from the team's test payer wallet. The file has the order's token and address removed; its payment carries the txid, which `pnpm verify` and the Ironwood evidence now cover. It is not in the two wallet listings, which were taken earlier.

## 3. Zcash Integration

**What Zcash does here.** Zcash is the whole payment layer: every pass, deal and Esep-for-hire payment goes to a shielded address on Zcash testnet. No card, no stablecoin, no second chain.

**Orchard address, Ironwood pool, checked on 19 Dec.** Qaqpa asks zecd only for addresses with an Orchard receiver. Since the NU6.3 upgrade, money sent to an Orchard receiver lands in the Ironwood shielded pool, while the address format stays the same ([zecd documentation](https://zecd.org/)). We checked the seven transactions in Qaqpa's two wallets on 19 Dec, up to our wallet listings at blocks 4,762,986 and 4,762,987, on [testnet.zcashexplorer.app](https://testnet.zcashexplorer.app) and [CipherScan](https://testnet.cipherscan.app): each is a version 6 transaction with an Ironwood bundle of 2 actions, no transparent inputs or outputs and a 10,000 zat fee. Our zecd wallets list every receive and send with `pool: "ironwood"`. The explorer JSON and the redacted zecd listings are in [docs/api-examples/ironwood](docs/api-examples/ironwood/README.md); `pnpm verify` checks the transactions again, and [docs/verify.md](docs/verify.md) explains every check and its limits.

- **Per-pass addresses from a viewing key.** The creator's unified full viewing key (UFVK, [ZIP-316](https://zips.z.cash/zip-0316)) is loaded into a watch-only zecd. For each pass the server calls `z_getaddressforaccount` with only the Orchard receiver and a fixed index, starting at 1001. A payment is matched to its pass by the address it arrived at, not by a memo. Esep-for-hire orders use the same wallet from index 2,001,001; deals use the escrow wallet.
- **Payment requests.** Every pass and deal payment has a [ZIP-321](https://zips.z.cash/zip-0321) link with a base64url memo (`Pass 1001`, `Kepil 1`). "Pay right here" in the bot gives the address and amount on their own, for wallets that drop the memo.
- **Watch-only plus escrow.** The pass wallet is watch-only and cannot spend. A second zecd holds the Kepil escrow wallet. Payouts use `z_sendmany` with the `FullPrivacy` policy, and a payout or refund address must be a unified address with an Orchard receiver.
- **Confirmations.** 0 confirmations shows "seen". 1 activates a pass or funds a service deal. A channel sale waits for 3 before the seller is told to hand the channel over. Escrow spends only after 10 ([ZIP-315](https://zips.z.cash/zip-0315); zecd itself refused to spend earlier on testnet). A counted payment that is reorged out leaves every sum and is logged; access already granted is not taken back.
- **Pool and transparent inputs.** Each receipt stores the pool zecd reports and how many transparent inputs funded it. A subscriber whose pass was paid from a transparent address gets one bot message: the sender and amount are public on the chain, so pay from a shielded balance next time.
- **Network guard and health.** The server refuses to start against a zecd on the other network. `/api/health` reports the wallet's scan lag and whether the bot and the jobs are alive, and answers 503 when one is stale.
- **Libraries and protocols:** zecd (`ghcr.io/zecrocks/zecd:0.11.0-rc1`, JSON-RPC), lightwalletd on testnet (`testnet.zec.rocks`), ZIP-316, ZIP-321, ZIP-302 memos, ZIP-317 fees, ZIP-315. Details and the reasoning: [docs/zcash.md](docs/zcash.md).

**What stays private.** The chain shows that a shielded transaction happened, and its fee. It does not show the receiver or the memo, nor the sender and the amount when the payer pays from a shielded balance (a payment from a transparent address shows that address and the amount). The AI sees only per-payment rows (date, plan, ZEC, tenge) and totals, never addresses, transaction ids, Telegram ids or memos. An accountant gets the income export or the viewing key, which shows amounts and memos but not who paid, unless a payment came from a transparent address; the auditor export adds each payment's transaction id so it can be checked on the chain ([docs/verify.md](docs/verify.md), section 6).

| Party | Sees | Does not see |
| --- | --- | --- |
| Anyone on the chain | A shielded transaction and its fee; for a payment from a transparent address, also that address and the amount | Receiver and memo; sender and amount too, when paid from a shielded balance |
| The creator's Qaqpa server | Pass number, amount and time. The subscriber's Telegram ID until the pass expires (a never-paid or partly paid pass: until 30 days after its last activity). Payment memos, delivery notes and dispute text until 30 days after the pass or deal closes; amounts, dates and txids stay for the books, and zecd keeps its own copy of every memo | The payer's wallet, address or other transactions |
| The escrow operator (the Qaqpa server), for Kepil deals | Both sides' Telegram IDs, the payout and refund addresses, the terms, the delivery note and dispute text, the txids; its escrow wallet holds the buyer's money until release or refund. IDs, notes and dispute text are cleared 30 days after the deal ends, and the addresses too once the payout is settled (an expired or cancelled deal keeps the refund address for late payments) | Either side's balance, other transactions or wallet history |
| The Qaqpa server, for Esep for hire | The uploaded dates and ZEC amounts, the AI payload and the report, until 7 days after the report | Who sent those payments, or the customer's wallet |
| Telegram | Channel membership and the bot's messages: exact ZEC and tenge amounts, the pass or deal address, when a payment was seen, deal prices and payout txids, and any address a user types into the chat | Which wallet sent a payment |
| The AI model (through Overpay) | Payment rows and totals for the period; the text a user types to describe a deal | Addresses, transaction ids, Telegram ids, memos |

Known limits (the operator sees Telegram IDs, Kepil is custodial, rate APIs see the server's IP, Tailscale Funnel sees visitors' IPs) are in [docs/privacy.md](docs/privacy.md); threats and defences in [docs/security.md](docs/security.md).

## 4. Installation

- **Prerequisites:** Node.js 22.13 or newer (the server uses the built-in `node:sqlite`) and corepack (ships with Node). We run it on macOS; CI runs it on Ubuntu. For the real testnet setup also Docker, a Telegram bot token, a Zcash testnet UFVK, an escrow wallet and an Overpay token. The demo needs none of these.
- **Dependencies** (installed by pnpm): hono, `@hono/node-server`, grammY, zod, `@overpay/sdk` 0.0.2, tsx, vitest, TypeScript 5.9; for the web app Next.js 16, React 19, Tailwind CSS 4, shadcn/ui (Radix), motion, three.js and qrcode. Versions and licences: [docs/licenses.md](docs/licenses.md).
- **Steps:**

```bash
corepack enable
pnpm install
cp .env.example .env   # read by pnpm demo and pnpm start; pnpm demo:all ignores it
```

## 5. Running the Project

**Configuration.** `.env.example` lists the main settings with their defaults. An empty service setting means "use the in-memory fake", so the same build runs the demo and the real testnet setup. For testnet you set `DEMO_MODE=0`, `ADMIN_TOKEN` (24 or more random characters, `openssl rand -hex 24`), `ZECD_URL`, `ESCROW_ZECD_URL`, both zecd RPC passwords, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHANNEL_ID` and `OVERPAY_TOKEN`. The server never reads the viewing key: it goes into the watch-only zecd once, at `init`. Both zecd wallets are light clients of the public testnet lightwalletd, so no full node is needed. Never put a seed phrase, spending key or bot token in the repo.

```bash
pnpm demo:all                       # demo API and web app together (Quick start); WEB_PORT and API_PORT change the ports
pnpm demo:deal [username|service] [--open]   # walk a Kepil deal to "released" (a channel sale, a username sale or a service deal); --open stops at payment for the pages' Demo controls
pnpm demo                           # the API alone in demo mode on 127.0.0.1:3101
pnpm --filter web dev               # the web app alone on http://127.0.0.1:3100, on sample data (pages show a banner)
pnpm start                          # the real testnet server, after the wallet setup in docs/deploy.md
```

The web app calls `/api` on its own address and Next forwards it to the server at `127.0.0.1:3101` (`API_HOST`, `API_PORT`). `next dev` uses the sample data in `apps/web/mocks` unless `NEXT_PUBLIC_USE_MOCKS=0`; a production build (`pnpm --filter web build`, then `pnpm --filter web start`) uses the API unless `NEXT_PUBLIC_USE_MOCKS=1`. Outside demo mode the server will not start without a strong `ADMIN_TOKEN`. The bot links to pages at `PUBLIC_BASE_URL`; Telegram refuses button links that are not https on a public host, so on localhost the bot sends the link as text. The whole stack (Caddy as the only published entry point, web, server and both wallets) is `compose.yaml` at the repo root; TLS ends in front of Caddy: [docs/deploy.md](docs/deploy.md) (pnpm and Docker), [docs/production.md](docs/production.md) (where the judges' copy runs).

| Page | What it shows |
| --- | --- |
| `/p/<token>` | The pass: price in tenge and ZEC, ZIP-321 QR code, copy buttons, "Open in wallet", how many periods to prepay, live status, "Delete my data" |
| `/join/<slug>` | A plan's public page: price in tenge and ZEC, "Get a pass" |
| `/d/<token>` | One side of a deal: the terms, the buyer's payment QR with its memo, the vault, the status timeline with payout txids |
| `/d/sample` | Live deal №1 as its seller saw it (real amounts and transactions), for anyone without Telegram |
| `/tg` | The Telegram Mini App; `?mock=subscriber`, `?mock=creator` or `?mock=empty` for sample data in a plain browser; add `&open=start` for the wallet walkthrough |
| `/esep`, `/esep/r/<token>` | Esep for hire: upload, pay, the report with "What the AI sees" |
| `/dashboard` | After signing in with `ADMIN_TOKEN`: overview with health and Overpay credits, `/ledger` (CSV and auditor CSV), `/plans` (join links), `/deals`, `/esep` (What the AI sees, wallet check, report, print view). `/dashboard?sample=1`, or "Look around with sample data" on the sign-in card, shows the same pages on sample data with no token and no call to the admin API |
| `/start` | A first testnet payment step by step. It needs a plan with the slug `practice`: the live server and demo mode both have one |
| `/`, `/how-it-works`, `/privacy`, `/creators`, `/terms`, `/status`, `/styleguide` | Landing; content pages; live server status; the design style guide |

## 6. Testing

```bash
pnpm test:core    # packages/core and apps/server: in-memory wallets, a fake Telegram, a scripted AI, no network
pnpm test:web     # the web app's tests (pnpm test runs both)
pnpm typecheck    # core, server and web
pnpm lint:web     # ESLint on the web app
pnpm verify       # re-check the live testnet transactions on two explorers (needs internet)
```

**Expected results:** all tests pass, the type checks report no errors, and `pnpm verify` ends with "10 of 10 transactions pass". The counts at the submitted commit are under "Status and evidence" above. The acceptance tests (`packages/core/test/passes.acceptance.test.ts`, `deals.acceptance.test.ts`) run a whole pass and a whole deal against in-memory wallets, a fake Telegram and a settable clock. CI (`.github/workflows/ci.yml`) runs on every push to `main` and every pull request, in two jobs: the core type check and tests, and for the web app the type check, tests, ESLint and a production build on sample data. The CI result for the submitted commit is in the same place.

**On testnet by hand.** Get TAZ from the [faucet](https://faucet.testnet.valargroup.dev) into a testnet wallet such as Zingo, set up the two wallets and the bot ([docs/deploy.md](docs/deploy.md)), then pay a pass from its join link or from `/start`. Every live run so far is listed in [What works now](#what-works-now).

## 7. Project Limitations

**Incomplete features:**

- **Not run live:** a channel sale, a username sale, renewals and expiry, and a payment from a transparent address. (A refund after a dispute, with both sides in Telegram, ran live on 20 Dec: deal №2.) No live run through the web pages and no live Telegram join approval are recorded.
- **Not built:** the AI summary of a dispute (the operator resolves disputes by hand), "Ask the channel" and a switch that turns off the bot's in-chat payment message. Topping up Overpay credits from a capped wallet runs as a scheduled job when `OVERPAY_RELOAD_ENABLED=1`; it is off by default and has not sent a live top-up.

**Known issues:**

- **Kepil is custodial.** The escrow wallet holds the buyer's money until release. Holding other people's crypto for a fee is likely to need a licence (we have not checked the custody rules), so deals are testnet only, and a real service would need a licence or a non-custodial design (a 2-of-3 FROST multisig is future work).
- **Escrow waits for 10 confirmations.** A payout leaves at the first poll after its funding has 10 confirmations, which we estimate at about 4 minutes after a 1-confirmation funding (blocks came about every 26 s on 19 Dec). zecd itself refused to spend earlier. Demo mode shortens it to 3.
- **Testnet coins have no value.** Tenge figures use the mainnet price for illustration. One creator runs one server, with their own bot token and viewing key.
- **Telegram sees payment details.** The bot's messages carry amounts, the pass or deal address and payout txids, and bot chats are not end-to-end encrypted. The SQLite file is not encrypted either, and backups keep what retention later clears ([docs/security.md](docs/security.md)).
- **No outside review; links are keys.** There has been no audit, fuzzing or outside review. Our own adversarial review on 20 Dec found 34 problems in the bot, the money paths, the HTTP API and the handling of personal data; all are fixed with tests ([docs/security.md](docs/security.md), section 4). Pass and deal links are bearer keys: anyone with one sees that pass or that side of the deal, and the tokens are stored as they are, not hashed. For a service deal, silence counts as yes: the money is released to the seller 48 hours after "Delivered" if the buyer does not answer.
- **Esep checks only tenge amounts.** A number in the AI's text without a tenge marker is not checked, and a sentence or list item with a wrong amount is removed, not corrected.
- **Zcash tooling is young.** zecd 0.11.0-rc1 is a release candidate. We checked its RPC calls against a live testnet daemon on 19 Dec, but not over a long run.
- **Telegram's payment rule.** Telegram says payments for digital goods and services in bots "must be carried out exclusively in Telegram Stars", and that bots cannot take crypto for them ([Bot Payments](https://core.telegram.org/bots/payments-stars)). The bot's "Pay right here" message shows a ZEC amount and address inside Telegram, so Telegram could hide or block the bot. What is built: the same payment works on the web pass page, where the bot only approves the join request; `/start` makes a pass and takes the payment on the web; and a pass paid on the web is claimed in the bot with `/start <token>`, which sends a one-time invite. There is no setting yet that turns the in-chat payment message off, and we found no Telegram guidance on a bot that only admits members who paid on the web.
- **Who can use this lawfully today.** This is not legal advice.
  - **Anyone, on testnet**, where nothing has value. That is what this repository runs.
  - **A creator in a country where taking crypto for digital goods is legal** can run their own copy with passes on mainnet. Passes are non-custodial: the subscriber pays the creator's own wallet, and the server holds only a viewing key, so Qaqpa never holds or moves anyone's money. Kepil stays off: the server refuses to start escrow on mainnet.
  - **In Kazakhstan, not yet.** Unbacked digital assets such as ZEC are not recognised as a means of payment (Law No. 193-VII "On digital assets", Art. 12-1(2), [text with the 2026 amendments](https://zakon.uchet.kz/rus/docs/Z2300000193)), so a Kazakh creator taking real ZEC for access would be outside the law, and whether a Kazakh resident may pay a creator abroad is unclear. The paths we see are settlement in tenge through a licensed provider, or a pilot in the National Bank's [regulatory sandbox](https://nationalbank.kz/ru/page/Regulatory-Sandbox). Neither is open to ZEC today: no licensed venue we checked lists it (the AIFC's approved list and Bybit Kazakhstan do not), and the AIFC rules ban regulated activity involving privacy tokens ([Rule 2.15.1](https://aifc.kz/wp-content/uploads/2024/06/daa_v5_01.01.2026.pdf)). Kepil would also need a licence, or a non-custodial design.

## What existed before the weekend

None of this code. The repository was created on Saturday 19 December 2026, the first day of the event. The team discussed ideas and wrote a spec that day; it is in [docs/spec](docs/spec/README.md). Parallel AI coding agents then wrote most of the code from that spec, under the team's direction (the first commits are at 16:41 and 16:48 Astana time, about 9,500 lines). The team reviewed it, ran it on testnet and kept fixing it until the deadline. The spec was written before the build, so where it differs from the code, the code and this README win.

**Reused:**

- Open-source libraries: hono, @hono/node-server, grammy, zod, @overpay/sdk, tsx, vitest, TypeScript; in the web app Next.js, React, Tailwind CSS, shadcn/ui and Radix, motion, three.js, qrcode, lucide-react, sonner and next-themes. Fonts (Geist, Instrument Serif) and Lucide icon paths in the brand files. Each one's licence: [docs/licenses.md](docs/licenses.md).
- zecd (`ghcr.io/zecrocks/zecd:0.11.0-rc1`) as an external wallet service, and Caddy as the proxy in `compose.yaml`, both unmodified.
- External data: the National Bank of Kazakhstan USD/KZT rate, the CoinGecko ZEC/USD price, Zcash testnet lightwalletd.

## How AI tools were used

The authors are the three people listed under Team. AI tools are named here as tools.

- **Claude Code (Anthropic)** coded most of the product: parallel agents wrote the server, bot, web app, tests and docs drafts from the team's spec, and also did code review, design exploration (SVG logo sketches, a Blender render script) and research. The team set the direction, wrote the spec, reviewed the output, tested it and ran it live.
- **Overpay, model `openai/gpt-5-mini`,** runs inside the product: Esep writes the income explanation, and the deal terms card turns free text into structured terms. Numbers are computed in code; the server checks the model's tax figures and tenge amounts, and the deal's price, channel and deadline, before using them.
- **OpenAI, model `gpt-4.1-mini`,** answers in the bot's assistant when the operator sets `OPENAI_API_KEY` (on in the live testnet bot since 20 Dec): it picks a tool or writes a short reply. The bot names the recipient and asks before the first message is sent. What the model receives, and what the filter misses, is in [docs/privacy.md](docs/privacy.md).

## Layout

| Path | What |
| --- | --- |
| `packages/core` | Money rules, passes, deals, receipts, rates, the zecd client, Overpay, Esep and Esep for hire, reconciliation, retention, the SQLite schema, in-memory fakes and the tests |
| `apps/server` | One process: HTTP API (Hono), Telegram bot (grammY), jobs |
| `apps/web` | Next.js web app: pass and deal pages, Esep for hire, the creator dashboard and the public pages (section 5) |
| `scripts` | `demo-all.sh` and `demo-deal.sh` (the judge demo), `verify.ts` (re-checks the live transactions) |
| `compose.yaml` | The whole stack: Caddy as the only published entry point, web, server and both zecd wallets |
| `infra` | Dockerfiles for the server and the web app, `docker-compose.yml` (the server alone), `docker-compose.chain.yml` (the two wallets), `compose.demo.yaml`, `backup.sh`, `smoke.sh`, `production.env.example`, the Caddyfile |
| `docs` | Index in [docs/README.md](docs/README.md): user guide, research, how it works, Zcash, privacy, security, deploy, production, verify, licences, the demo script, the planning spec in `docs/spec`, and `docs/media` (screenshots) |
| `docs/api-examples` | Real API responses from the demo (`pnpm --filter @qaqpa/server examples`) and the live evidence: Ironwood explorer JSON, Overpay runs, the Esep-for-hire order, the wallet reconciliation |
| `brand` | The mark, explorations, the coin model, renders, motion studies and static design pages |
