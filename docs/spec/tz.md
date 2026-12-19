# Technical assignment (ТЗ): Qaqpa + Kepil + Esep

> Planning document written on 19 Dec 2026 before the build; where it differs from the code, the code and README win.

Owner: Tair. Notes marked *As built* say where the code differs.

**Added during planning:**
- Safe private deals (escrow) were added as the module **Kepil**, with their own spec in [deals.md](deals.md).
- Plans can now be **lifetime**, and the subscriber picks how many periods to pay for (Amina's question; the creator decides which options to offer).

This document says *what* the product must do and how we check it. *How* it is built is in [architecture.md](architecture.md), the AI and tax rules are in [ai-and-tax.md](ai-and-tax.md), the look is in [design.md](design.md), and who does what by when is in [plan.md](plan.md).

## 1. Purpose

A creator sells time-limited access to a private Telegram channel. Subscribers pay in shielded ZEC at a price set in tenge, with no card, no account and no personal data. Payments go straight to the creator's own wallet. A server that holds only a viewing key detects them and manages membership. An AI accountant (Esep) turns the creator's shielded income into a tenge ledger, a plain-language report and a tax draft.

**Kepil** adds safe private deals between two people in Telegram: the sale of a channel with its @username, or a piece of work. The buyer pays shielded ZEC into the deal. Kepil holds it, and releases it to the seller when the bot sees that the channel changed owner or when the buyer confirms the work. If the seller misses the deadline, the money goes back to the buyer. This part is custodial by design and runs on testnet ([deals.md](deals.md)).

**Hackathon goal:** a 3-minute video showing the whole loop on testnet, and a repo the judges can run in `DEMO_MODE` without ZEC.

## 2. Glossary

| Term | Meaning |
| --- | --- |
| **Creator** | Owner of the channel and of the Qaqpa instance (self-hosted). One creator per instance. |
| **Subscriber** | Anyone who pays for access. Has no account. |
| **Plan** | What is sold: a channel, a price in KZT, a period in days (or **lifetime**: one payment, never expires), a grace period in days. The creator chooses which plans to offer. |
| **Pass** | One subscriber's access to one plan. It has a fixed **address index** `j`, its own shielded address, a secret token and an expiry. *The address is the subscription*: paying it again renews the pass. |
| **Quote** | A plan price converted to ZEC at a locked rate, valid for 30 minutes. |
| **Receipt** | One incoming shielded output, as zecd reports it: `(txid, vout)`, amount, confirmations, `diversifier_index`, optional memo. |
| **UFVK / UIVK** | Unified full or incoming viewing key ([ZIP 316](https://zips.z.cash/zip-0316)). The server needs the UFVK (zecd requires it); the accountant gets the UIVK. |
| **Esep** | The AI accountant module. It calls Overpay inference. |
| **Deal** | A Kepil escrow between a buyer and a seller: terms, a price in ZEC, a deal address in the **escrow wallet**, a deadline and exactly one payout (release or refund). See [deals.md](deals.md). |
| **Escrow wallet** | A separate zecd **spending** wallet that holds deal money until payout. It is the only place in the system with a spending key. |
| **DEMO_MODE** | Runs with no zecd and no Overpay key. Payments are simulated with a button, and AI answers come from `FakeOverpay`. Every simulated item is labelled. |

## 3. Users and their goals

| User | Goal | Must never have to |
| --- | --- | --- |
| Subscriber | Get into the channel quickly, pay privately, and renew easily | Give an email, phone, card or name; install anything except a Zcash wallet |
| Creator | Get paid without a bank or custodian; have members admitted and removed automatically; know what they earned in tenge and what to declare | Read blockchain data, or hand anyone their spending key |
| Creator's accountant | Check the income for a period | See the creator's spending or the payers' identities |
| Buyer in a deal | Pay for a channel or a piece of work without the risk of being scammed | Send money straight to a stranger, or reveal their wallet |
| Seller in a deal | Be sure the money exists before handing over the channel or the work | Hand over first and hope, or reveal their wallet |
| Judge | Run it and understand it in 10 minutes | Own ZEC (DEMO_MODE) |

## 4. Priorities

- **P0:** needed for the video and the submission. Finish by **Sun 13:00**.
- **P1:** add if P0 is done and stable. Feature freeze **Sun 17:00**.
- **P2:** future work, named in the README only.

| ID | Requirement | Priority |
| --- | --- | --- |
| **Passes and checkout** | | |
| F-PASS-1 | Create a pass for a plan. It gets the next free address index above 1000 (in practice 1000 + the pass id, so the first pass gets 1001), its address, a random token (128-bit) and a 30-minute quote. *As built:* the token is stored as it is, not hashed, so the bot can send the link again. If a new database finds history in the wallet (a database reset), the next index is 1,001 above the highest paid one, or 1,001 above `ADDRESS_INDEX_OFFSET` if none was paid ([deploy.md](../deploy.md), section 5) | P0 |
| F-PASS-2 | Checkout page shows the plan, price in ₸ and ZEC, a QR of the ZIP-321 URI, copy buttons for address and amount, an "Open in wallet" link and a live status | P0 |
| F-PASS-3 | Status updates without a reload: waiting → payment seen (mempool) → confirmed (1 conf) → you're in | P0 |
| F-PASS-4 | Pass page at a secret link: status, expiry, payments, and the renewal QR (same address, current price) | P0 |
| F-PASS-5 | Underpayment: show the remaining amount and a QR for it. Overpayment: the surplus counts toward the next period | P0 |
| F-PASS-6 | A late payment (after the quote expired) is valued at the rate on the day it arrives; nothing is ever lost | P0 |
| F-PASS-7 | The subscriber picks how many periods to pay for at checkout (1, 3 or 12, as the creator allows), and the quote is N × price. Follows from F-PASS-5 | P0 |
| F-PASS-9 | **Lifetime plan:** one payment and the pass never expires (no reminders, no removal). The creator decides whether to offer it | P0 |
| F-PASS-8 | "Delete my data" on the pass page: forgets the Telegram ID and the token; payments stay for accounting | P1 |
| **Payment watcher** | | |
| F-WATCH-1 | Poll zecd `listsinceblock` every 10 s with a stored cursor; process receipts idempotently by `(txid, vout)` | P0 |
| F-WATCH-2 | Match a receipt to a pass by `diversifier_index`. A receipt to an unknown index is stored as "other income" (Esep uses it) | P0 |
| F-WATCH-3 | 0 conf = seen; ≥ 1 conf = counts toward the pass. An unapplied transaction with negative confirmations is deleted (`receipt.dropped`). *As built:* there is no "final at 3" step; exports count every receipt with ≥ 1 confirmation, and an applied receipt that is reorged out gets −1, leaves every sum and is logged (`receipt.reorged`) | P0 |
| F-WATCH-4 | Health: zecd reachable, synced height and lag shown on the dashboard. *As built:* `GET /api/health` returns the height; `lag` is always null | P0 |
| **Telegram bot** | | |
| F-BOT-1 | The bot creates a join-request invite link for each plan (`createChatInviteLink`, `creates_join_request: true`) | P0 |
| F-BOT-2 | On `chat_join_request`: create a pass bound to that user ID and send them the checkout link in a DM. If the DM fails, the creator can share a public `/join/<plan>` page instead | P0 |
| F-BOT-3 | When the pass becomes active: `approveChatJoinRequest`, then a DM with the expiry date and the pass link | P0 |
| F-BOT-4 | Reminders 3 days and 1 day before expiry, with the renewal link | P1 (P0 if time) |
| F-BOT-5 | After expiry plus grace: remove the member (`banChatMember` then `unbanChatMember`, so they can rejoin by paying), send a DM, and forget the Telegram ID | P0 |
| F-BOT-6 | Fallback flow: after paying on the web, the subscriber opens `t.me/<bot>?start=<token>` and the bot sends a single-use invite link (`member_limit: 1`) | P1 (P0 if F-BOT-2 DMs fail) |
| F-BOT-7 | Creator commands in a private chat with the bot: `/stats`, `/link` | P1 |
| F-BOT-8 | "Ask the channel": in the linked discussion group, members ask `@bot …` and the AI answers from the channel's posts (Overpay) | P1 |
| **Creator dashboard** | | |
| F-DASH-1 | Sign-in with `ADMIN_TOKEN` (one creator per instance) | P0 |
| F-DASH-2 | Tiles: active members, revenue this month in ZEC and ₸, renewals, AI spend against revenue | P0 |
| F-DASH-3 | Ledger table: date, plan, amount ZEC, rate, amount ₸, confirmations, pass number. No Telegram IDs | P0 |
| F-DASH-4 | Plans: create and edit (title, price ₸, period, grace), and show each plan's join link | P0 (create); P1 (edit) |
| F-DASH-5 | "Top up AI from revenue": show the Overpay allowance address as a ZIP-321 QR (mainnet), plus the credit balance | P1 |
| F-DASH-6 | **Hands-off top-up** (the Overpay challenge gives bonus points for it): a small separate *spending* zecd wallet on mainnet. When credits fall under a threshold, the worker sends a fixed small amount to the allowance address (`reloadIfLow`, our Overpay research notes, §5, private). It has a hard cap per day, and the creator funds it by sweeping part of the revenue. Tair decides whether a hot wallet is acceptable | P1 |
| **Esep (AI accountant)** | | |
| F-ESEP-1 | Pick a month (or a quarter or half-year) and see **"What the AI sees"**, the exact JSON payload | P0 |
| F-ESEP-2 | Generate the report through Overpay: summary, income in ₸ per plan, new subscribers against renewals, flags, and a tax estimate for the chosen regime | P0 |
| F-ESEP-3 | Tax numbers are computed in code from [ai-and-tax.md](ai-and-tax.md). The AI explains them and never computes them | P0 |
| F-ESEP-4 | Language: Russian, Kazakh or English (the creator chooses) | P0 (RU and EN); P1 (KZ) |
| F-ESEP-5 | Export the period as CSV (₸ ledger) and as a print view (save as PDF from the browser) | P0 |
| F-ESEP-6 | "Share with your accountant" page: how to export a UIVK from Zingo, and what it shows and what it doesn't | P1 |
| F-ESEP-7 | Record each AI call: model, cost in cents, time; feeds F-DASH-2 | P0 |
| F-ESEP-8 | "Ask Esep" chat about your own ledger | P2 |
| **Deals (Kepil)**: full list in [deals.md §4](deals.md) | | |
| F-DEAL-1 … F-DEAL-14 | Create a deal in the bot from free text (AI terms card), accept by link, payout and refund addresses, a deal page with QR, funding watch, `tg_channel` owner checks before and after, `service` delivery and acceptance, release, refund, exactly one payout, caps, DEMO_MODE | P0 |
| F-DEAL-15 … F-DEAL-18 | Fee income in Esep, the `tg_username` kind, disputes with an AI summary, retention | P1 |
| F-DEAL-19 | Non-custodial 2-of-3 FROST, Fragment usernames, reputation | P2 |
| **Rates** | | |
| F-RATE-1 | Official USD/KZT from the National Bank feed for a date, cached per date | P0 |
| F-RATE-2 | ZEC/USD from CoinGecko: live for quotes, by date for receipts. Cached, with a fallback to the last known value marked "stale" | P0 |
| F-RATE-3 | Each receipt stores the rates used and their sources (audit trail) | P0 |
| **Demo and operations** | | |
| F-DEMO-1 | `DEMO_MODE=1`: a "Simulate payment" button on checkout, `FakeOverpay`, and seed data. A banner shows "Demo mode: simulated payments" | P0 |
| F-OPS-1 | `docker compose up` starts web, worker and zecd (zecd is optional in DEMO_MODE). *As built:* `infra/docker-compose.yml` runs the one server process; `infra/docker-compose.chain.yml` adds the two zecd wallets ([../deploy.md](../deploy.md)) | P0 |
| F-OPS-2 | `.env.example` with every variable, and no real secrets anywhere in the repo | P0 |
| F-OPS-3 | Mainnet switch (`NETWORK=mainnet`), tiny amounts only | P1 (Tair decides) |
| F-OPS-4 | Hosted multi-creator version; UIVK-only watcher; autopay; ZNS names for creators | P2 |

## 5. User stories and acceptance criteria (P0)

**S1. Subscriber joins.** *As a subscriber, I want to pay privately and be let in without an account.*

1. Given a private channel with Qaqpa's join-request link, when I tap it and "Request to join", then within 10 s the bot sends me a checkout link.
2. The checkout shows a price in ₸ and ZEC and a QR that Zingo (testnet) can scan. The amount in the wallet equals the quote.
3. After I send the payment, the page shows "payment seen" within 15 s (mempool). Within 60 s of the first confirmation it shows "you're in", and Telegram shows me as a member.
4. I gave no name, email or phone, and the creator's dashboard shows no Telegram ID or address of mine.

**S2. Subscriber renews or lapses.**

1. The pass page shows my expiry date and the same QR. Paying it extends the expiry by one period from the later of today or the current expiry.
2. If I don't pay, I'm removed after expiry plus grace and get a DM. Paying the same QR later lets me back in (through a new join request or F-BOT-6).
3. For the demo, a plan with `period = 10 min` and `grace = 2 min` shows the whole cycle on video.

**S3. Creator sees money in tenge.**

1. Every confirmed payment appears in the ledger with its ZEC amount, the rate pair (ZEC/USD and USD/KZT, with sources and dates) and the ₸ amount.
2. Monthly totals equal the sum of the rows (a unit test checks it).

**S4. Creator gets an AI report.**

1. Before sending, I see the exact payload. It contains no addresses, txids, Telegram IDs or memos.
2. The report comes back in under 30 s, in my language, with the tax estimate matching the code's numbers to the tenge.
3. The cost of the call is recorded and the dashboard's "AI spend" grows by it.

**S5. Judge runs it without ZEC.** `cp .env.example .env`, `DEMO_MODE=1`, `docker compose up`. Then: open the checkout → simulate a payment → the pass becomes active → the dashboard updates → generate an Esep report (fake AI). This works on a fresh clone in under 10 minutes.

**S6–S8 (deals):** a channel sale checked by the bot, a service deal with auto-accept and a timeout refund, and a dispute (P1). They are in [deals.md §5](deals.md). In DEMO_MODE, S5 also runs one simulated deal: simulate the payment, then the transfer, and see the labelled payout.

## 6. Non-functional requirements

| Area | Requirement |
| --- | --- |
| **Privacy** | No spending key in the pass part of Qaqpa. The only spending key is the escrow wallet's, in its own zecd container ([deals.md §10–11](deals.md)). The UFVK lives only in the creator's zecd volume, never in the DB, logs or front end (*as built:* the server does not read it at all). Telegram IDs are kept until a pass expires (*as built:* a never-paid pass loses them 30 days after its last activity; a partially paid pass keeps them). Memos are stored with each receipt but never shown in the dashboard or the CSV and never sent to the AI; there is no opt-in. Nothing personal goes in URL query strings (tokens go in the path). No analytics or third-party trackers. |
| **Security** | `ADMIN_TOKEN` is required for dashboard and API writes. Tokens are compared in constant time. Pass tokens are stored as SHA-256 (*as built:* stored as they are, not hashed). zecd RPC binds to loopback or the compose network only. Rate-limit pass creation (10 per IP per minute). Validate all input with zod. CSP header on the web app. |
| **Correctness** | Money is integers: zatoshis (`bigint`) and tiyn (1 ₸ = 100 tiyn) for tenge. Round ZEC quotes **up** to a whole zatoshi. Under/over tolerance is 1,000 zat (*as built:* a payment of at least 98% of the price counts as a full period). Receipts are idempotent by `(txid, vout)`. |
| **Reliability** | The worker resumes from the stored cursor after a restart. A rate-feed outage uses the last value, marked stale. An Overpay outage shows a clear error and the report can be retried. |
| **Performance** | Checkout's first load under 2 s on 4G. The 3D hero loads only on the landing page, never on checkout. |
| **Languages** | UI in Russian and English for P0, Kazakh for P1. Amounts use the `ru-KZ` format (`2 000 ₸`, `0,00633 ZEC`). |
| **Accessibility** | Contrast AA on text; the QR has a text alternative (copyable address and amount); `prefers-reduced-motion` turns animation off. |
| **Honesty** | Testnet amounts are labelled as valued at the mainnet price. Tax output is labelled "draft for your accountant, not tax advice". Simulated payments are labelled. |

## 7. Out of scope (said in the README)

Custody or sending funds outside Kepil's escrow wallet; refunds of *passes* through the app (done manually by the creator to an address the subscriber gives); Fragment collectible usernames; a non-custodial FROST escrow (P2); a licensed escrow service on mainnet; card or tenge settlement; multi-creator hosting; automatic recurring payments; selling inside Telegram (Stars rule); any claim that paying in ZEC is legal in Kazakhstan.

## 8. Definition of done (submission)

- [ ] S1–S5 here and S6–S7 in [deals.md §5](deals.md) pass on the **submitted commit**, from a fresh clone (S5) and on testnet (S1–S4, S6–S7).
- [ ] README follows the official buildz.cash template (see our submission checklist, private), including:
  - who sees what;
  - the legal note;
  - prior art (CipherPay, Sotto, Cadence, ZecLedger, Tribute, Crypto Bot P2P escrow, human "гаранты") and what we add;
  - the custody note: Kepil holds funds, so the demo is testnet-only and a real service needs a licence or FROST;
  - what existed before the weekend;
  - reused components and their licenses;
  - AI tools used, as tools.
- [ ] Unit tests pass in CI: ZIP-321 builder against the spec's vectors, quote rounding, pass state machine, NBK XML parsing, tax calculation, Esep output schema.
- [ ] The video is ≤ 3 min and < 15 MB, posted in the Submit topic.
- [ ] Two forms are sent (Category I, Overpay) with the same repo, 40-character commit hash and video link.
