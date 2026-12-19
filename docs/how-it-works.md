# How Qaqpa works

Qaqpa is one server with three jobs: sell passes to private Telegram channels, hold money for safe deals (Kepil), and explain a creator's income (Esep). Everything is paid in shielded ZEC. Each flow below has a diagram and a short walk-through. The money rules and the state machines follow. For the Zcash details see [zcash.md](zcash.md); for who sees what see [privacy.md](privacy.md).

## 1. Pass: join a private channel

```mermaid
sequenceDiagram
  autonumber
  actor S as Subscriber
  participant T as Telegram
  participant B as Bot and server
  participant Z as zecd watch-only
  S->>T: Request to join
  T->>B: chat_join_request
  B->>Z: z_getaddressforaccount at the pass index
  B->>T: DM with the pass page link
  S->>S: pays the ZIP-321 link from a shielded wallet
  loop every 10 s
    B->>Z: listsinceblock
    Z-->>B: receipt at the pass index
  end
  B->>T: approveChatJoinRequest at 1 confirmation
  B->>T: DM welcome with the expiry date
```

The subscriber taps "Request to join" on the channel's invite link. The bot creates a pass with its own shielded address and sends a link to the pass page. The page shows the price in tenge, the amount in ZEC locked for 30 minutes, a ZIP-321 link and a QR code. The subscriber pays from any shielded wallet. The server polls zecd every 10 seconds. At 0 confirmations the pass shows "seen". At 1 confirmation the bot approves the join request and sends the expiry date. The payment is matched by the address it arrived at, so no memo has to survive the wallet. A pass can also be paid first and claimed later with a one-time invite link.

## 2. Kepil: a safe deal

```mermaid
sequenceDiagram
  autonumber
  participant S as Seller
  participant B as Buyer
  participant K as Kepil bot and server
  participant AI as Overpay model
  participant E as zecd escrow wallet
  S->>K: /deal with the terms in plain words
  K->>AI: free text to terms
  AI-->>K: terms card
  K-->>S: card and a link for the buyer
  B->>K: accepts, gives a refund address
  K->>E: deal address at its own index
  B->>E: shielded payment
  E-->>K: receipt, deal funded at 1 confirmation
  S->>S: transfers the channel in Telegram
  loop every 30 s
    K->>K: reads the channel owner
  end
  K->>E: z_sendmany price minus fee to the seller
  K-->>S: released, with the txid
  K-->>B: done, you own the channel
```

One side writes the deal to the bot. The model turns the text into a terms card (kind, asset, price in ZEC, deadline). The other side opens a link, accepts and gives a refund address. Both addresses must be shielded unified addresses with an Orchard receiver. The buyer pays the deal's own address, and Kepil holds the money. For a channel sale the bot checks, before payment, that it is an admin and the seller is the owner. After payment it reads the owner every 30 seconds. When the owner is the buyer, the deal is verified and Kepil pays the seller the price minus the fee. For a service the seller presses "Delivered" and the buyer confirms; silence for the acceptance window counts as a yes. If the deadline passes first, the buyer gets the money back minus the network fee. The payout is a single row written before the send, so a restart cannot pay twice.

## 3. Esep: the income explained

```mermaid
sequenceDiagram
  autonumber
  actor C as Creator
  participant W as Server
  participant D as SQLite ledger
  participant O as Overpay model
  C->>W: month, tax regime, language
  W->>D: receipts with the rate of each day
  W->>W: totals and tax computed in code
  W-->>C: the exact JSON the AI will see
  C->>W: Generate
  W->>O: payload, capped cost per call
  O-->>W: explanation text
  W->>W: reject if any number differs from the computed ones
  W-->>C: report, CSV, print view
```

The server collects the month's receipts. Each one was valued in tenge when it arrived: ZEC/USD from CoinGecko for that day times the National Bank's USD/KZT. The server computes totals and tax figures itself, shows the creator the exact payload the model will get, and only then calls Overpay. The model writes the explanation in Kazakh, Russian or English. The server parses the answer and discards it if any number differs from the computed ones. Addresses, transaction ids, Telegram ids and memos are not in the payload. The cost of the call is stored next to the report.

## 4. Money rules

| Rule | Value |
| --- | --- |
| Quote lock | 30 minutes (1800 s). The ZEC amount is fixed for that window; after it the page refreshes the quote |
| Rate | ZEC/USD (CoinGecko) times USD/KZT (National Bank) |
| Tolerance | A payment counts as a full period if it is at least 98% of the price (`ceil(price x 0.98)`), which covers rounding and wallet fee quirks |
| Credit | Any amount above or below a period is kept as credit in tenge. A top-up of a partial payment completes the period |
| Prepay | The pass page offers 1 up to `maxPeriods` periods in one payment (lifetime plans: 1) |
| Grace | After the expiry the pass stays usable for the plan's grace period (2 days in the demo plan), then the member is removed and can rejoin by paying |
| Locked-rate settle | A payment seen inside the quote window is valued at the quote's rate; later payments use the rate of their day |
| Deal fee | 1% of the price (100 basis points), at least 10,000 zat. The network fee comes out of the fee on release and out of the refund on refund |
| Deal price | In ZEC, fixed at acceptance. Tenge is shown for information only |
| Payout once | One payout row per deal, written before the send. Release, refund and surplus all go through it |
| Surplus | If the buyer paid more than the price, the surplus returns to the refund address with the release |
| Limits | A maximum per deal and across open deals; larger deals are refused |
| Accounting value | Every receipt also stores its tenge value at the official rates of its day, for Esep and the CSV export |

All money is integers: zat for ZEC (1 ZEC = 100,000,000 zat) and tiyn for tenge (1 tenge = 100 tiyn).

## 5. State machines

### Pass

```mermaid
stateDiagram-v2
  [*] --> awaiting: pass created
  awaiting --> seen: payment in mempool
  seen --> partial: mined, credit below price
  awaiting --> partial: mined, credit below price
  seen --> active: mined, credit at least the price
  partial --> active: top-up
  active --> active: renewal extends the pass
  active --> grace: expiry date passed
  grace --> active: payment
  grace --> expired: grace passed, member removed
  expired --> active: late payment, member rejoins
```

### Deal

```mermaid
stateDiagram-v2
  [*] --> offered: /deal and terms card
  offered --> cancelled: declined or pre-check failed
  offered --> awaiting_payment: both accepted
  awaiting_payment --> expired: pay window passed
  awaiting_payment --> funded: paid in full at 1 confirmation
  funded --> awaiting_transfer: channel sale
  funded --> in_progress: service
  awaiting_transfer --> verified: bot sees the buyer as owner
  in_progress --> delivered: seller marks delivered
  delivered --> verified: buyer confirms or window passes
  awaiting_transfer --> refunding: deadline passed
  in_progress --> refunding: deadline passed
  delivered --> disputed: buyer reports a problem
  disputed --> releasing: operator releases
  disputed --> refunding: operator refunds
  verified --> releasing: funds spendable
  releasing --> released: payout confirmed
  refunding --> refunded: refund confirmed
```

A buyer can open a dispute on a delivered service; the operator then releases or refunds by hand. The AI summary of a dispute is planned, not built.
