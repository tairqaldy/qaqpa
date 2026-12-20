# How Qaqpa works

Qaqpa is one server with three jobs: sell passes to private Telegram channels, hold the money in deals between two people (Kepil), and explain a creator's income (Esep). Everything is paid in shielded ZEC. Each flow below has a diagram and a short walk-through. The money rules and the state machines follow. For the Zcash details see [zcash.md](zcash.md); for who sees what see [privacy.md](privacy.md).

The web app (`apps/web`) shows the same flows as pages: the pass page `/p/<token>`, a deal side's page `/d/<token>` and the creator's dashboard with Esep; the README (section 5) lists every page. The pages read and write through the API, so this page describes what the server, the bot and the API do.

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
  B->>T: DM: price in tenge, "Pay right here"
  S->>B: Pay right here
  B->>T: exact ZEC amount and pass address, copy buttons
  S->>S: pays from a shielded wallet
  loop every poll (10 s)
    B->>Z: listsinceblock
    Z-->>B: receipt at the pass index
  end
  B->>T: DM "payment seen" at 0 confirmations
  B->>T: approveChatJoinRequest at 1 confirmation
  B->>T: DM welcome with the expiry date
```

The subscriber taps "Request to join" on the channel's invite link. The bot creates a pass with its own shielded address and sends the price in tenge with two buttons: "Pay for access", which opens the pass page, and "Pay right here". "Pay right here" shows the exact ZEC amount, fixed for 30 minutes, and the pass's address, each with a copy button. The pass page shows the same as a ZIP-321 QR code (the link comes from `GET /api/passes/:token`), with copy buttons and the live status. The subscriber pays from any shielded wallet. The server polls zecd every 10 seconds. At 0 confirmations the bot says it has seen the payment. At 1 confirmation it approves the join request and sends the expiry date. The bot approves a join request only for the Telegram account that holds a pass giving access to that channel. If it cannot send the checkout message, it declines the request so the person can ask again. The payment is matched by the address it arrived at, so no memo has to survive the wallet. A pass made through the API can be paid first and claimed later: the owner opens the bot with `/start <token>` and gets a direct invite. It lets one person in, works for at most an hour and never past the pass's end, and a pass gets at most 3; after that the bot gives the channel's join-request link, which it approves only for that account. An account already in the channel gets no new link. Anyone else who joins through a pass's invite is removed. A paid plan works only on a private channel: the bot refuses to set one up on a public one.

## 2. Kepil: a deal through escrow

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
  S->>K: confirms the card, gives a payout address
  K->>E: deal address at its own index
  K-->>S: deal page link and a single-use invite for the buyer
  B->>K: opens the invite in Telegram, accepts, gives a refund address
  B->>E: shielded payment to the deal address
  E-->>K: receipt, deal funded at 3 confirmations
  S->>S: transfers the channel in Telegram, leaves the admins
  loop every poll (10 s)
    K->>K: reads the channel owner and admins
  end
  K->>E: z_sendmany price minus fee to the seller, after 10 confirmations
  K-->>S: released, with the txid
  K-->>B: released, with the txid
```

One side writes the deal to the bot. The model turns the text into a terms card (kind, asset, description, price in ZEC, deadline); the code keeps the price only if the user typed it, the channel only if it is in the text, and the deadline only if it is at least 4 hours and at most 14 days away, and the person confirms the card. A deal needs 3 hours (the 1-hour pay window plus 2 hours to hand over); the extra hour covers the minutes until the address comes, and a deadline that got too close by then is asked for again. The creator gets their own deal page link and a single-use invite for the other side: the first Telegram account that opens it takes that side, and the creator's own account is refused. The other side accepts in the bot and gives its address. An offer whose deadline no longer leaves 30 minutes to pay and 2 hours to hand over cannot be accepted: the bot shows no Accept button and cancels the offer, telling both sides why. Both addresses must be unified addresses; with a real zecd the server also checks that each has an Orchard receiver (demo mode with the in-memory wallet skips this), and it refuses an address it handed out itself for a deal, a pass or an Esep order. The buyer pays the deal's own address, and Kepil holds the money. The buyer gets that address and the exact amount from "Pay right here" in the bot, or as a QR code on the deal page (`payTo` in `GET /api/deals/:token`). For a channel sale the bot checks, before the deal goes live, that it is an admin and the seller is the owner. It tells the seller to hand the channel over only at 3 confirmations (`FUND_NOTIFY_CONFS`), because the handover cannot be undone. After that it reads the owner and the admins on every poll (`POLL_INTERVAL_SEC`, 10 seconds). When the owner is the buyer, the @username is unchanged and no admin is left but the buyer and the bot (the seller included), the deal is verified and Kepil pays the seller the price minus the fee; Qaqpa plans for that channel stop selling, and Qaqpa removes nobody from it any more. For a sale of a personal @username, the seller proves the name by writing to the bot from the account that holds it. After the payment the seller frees the name, the buyer sets it and writes to the bot, and the bot compares the sender's id and username with the deal. Someone else can take the name in between: the bot warns both sides and suggests moving it through a channel. If nobody the bot can see holds the name at the deadline, the operator decides. For a service the seller presses "Delivered" before the deadline and the buyer confirms; silence for the acceptance window counts as a yes. The buyer must pay at least 2 hours before the deadline. If the payment completes less than an hour before it, the deal is not funded: the buyer gets the money back and both sides are told. If the deadline passes first, the buyer gets the money back minus the network fee. For a channel sale the bot reads the owner once more before that refund leaves; if the seller no longer owns the channel, the deal goes to the operator as a dispute instead. The payout is a single row written before the send, so a restart cannot pay twice.

## 3. Esep: the income explained

```mermaid
sequenceDiagram
  autonumber
  actor C as Creator
  participant W as Server
  participant D as SQLite ledger
  participant O as Overpay model
  C->>W: period, tax regime, language
  W->>D: receipts with the rate of each day
  W->>W: totals and tax computed in code
  W-->>C: the exact JSON the AI will see
  C->>W: Generate
  W->>O: payload, capped cost per call
  O-->>W: explanation text
  W->>W: check the tax figures and the marked tenge amounts in the text
  W-->>C: report and CSV
```

The server collects the period's receipts. Each one was valued in tenge when it was settled: ZEC/USD from CoinGecko for that day times the National Bank's USD/KZT. The server computes totals and tax figures itself, can show the creator the exact payload the model will get (`GET /api/admin/esep/payload`), and only then calls Overpay. The model writes the explanation in Kazakh, Russian or English. The server rejects the answer if its tax base or tax differs from the computed one. It also reads every text of the answer (headline, summary, highlights, the tax explanation and regime label, flags, next steps and the disclaimer) for numbers that a tenge marker touches: ₸, KZT, tenge, тенге or теңге before or after the number, or тг or т. after it. A scale word multiplies the number ("5 млн ₸" is 5,000,000), and the other end of a range or list counts too ("2 000–6 000 ₸", "от 2 000 до 6 000 ₸", "9 999 и 6 000 ₸"); a marker written after the first number reaches the next one only across "to" or a dash with no spaces, so "500 ₸ до 25.01" stays a date. The answer is rejected if such a number is not plain digits or thousands split by commas or by spaces and apostrophes, with at most 2 decimals, or if its value is not a number in the payload, that number rounded or cut to whole tenge, or that number rounded at the scale written ("1,3 млн ₸"). Numbers without a marker and a bare 1- or 2-digit number at the end of a range are not checked ([spec/ai-and-tax.md](spec/ai-and-tax.md), section 5, has the full rule). A bad amount only in list items (highlights, flags, next steps) drops those items. Otherwise the server asks once more; if no answer passes whole, it drops the sentences with a bad amount and puts its own text in place of a bad headline, regime label or disclaimer. A wrong tax base or tax is never repaired: then, or when nothing usable is left, it stores a labelled report built from the code's numbers. Addresses, transaction ids, Telegram ids and memos are not in the payload. The cost of the call is stored next to the report.

## 4. Money rules

| Rule | Value |
| --- | --- |
| Quote lock | 30 minutes (1800 s). The ZEC amount is fixed for that window; after it a new quote is made on the next read |
| Rate | ZEC/USD (CoinGecko) times USD/KZT (National Bank) |
| Tolerance | A payment counts as a full period if it is at least 98% of the price (`ceil(price x 0.98)`), which covers rounding and wallet fee quirks |
| Credit | Any amount above or below a period is kept as credit in tenge. A top-up of a partial payment completes the period |
| Prepay | A quote can cover 1 up to `maxPeriods` periods in one payment (lifetime plans: 1); the bot's join flow quotes 1 |
| Grace | After the expiry the pass stays usable for the plan's grace period (2 days in the demo plan), then the member is removed and can rejoin by paying |
| Locked-rate settle | A payment seen inside the quote window is valued at the quote's rate; later payments use the rate of their day |
| Deal fee | 1% of the price (100 basis points), at least 10,000 zat. The network fee comes out of the fee on release and out of the refund on refund |
| Deal price | In ZEC, fixed at acceptance. Tenge is shown for information only |
| Payout once | One payout row per deal, written before the send. Release, refund and surplus all go through it |
| Surplus | If the buyer paid more than the price, the surplus returns to the refund address with the release, less 5,000 zatoshis for that extra output. A surplus of 5,000 zatoshis or less stays as fee |
| Limits | A maximum per deal and across open deals; larger deals are refused, and a payment that would take the escrow past the open cap before its deal is funded is refunded. Money sent after funding is not refused; it goes back with the payout, and the operator is alerted when the escrow holds more than the cap |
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
  awaiting --> active: mined, credit at least the price
  partial --> active: top-up
  active --> active: renewal extends the pass
  active --> grace: expiry date passed
  grace --> active: payment
  grace --> expired: grace passed, member removed
  expired --> active: late payment, member rejoins
```

### Deal

These are the statuses `packages/core/src/deals.ts` sets.

```mermaid
stateDiagram-v2
  [*] --> offered: /deal and terms card
  offered --> cancelled: declined, or the deadline too close to pay and hand over
  offered --> awaiting_payment: both sides accepted
  awaiting_payment --> expired: pay window passed, nothing paid or less than the network fee
  awaiting_payment --> refunding: pay window passed, part paid; or paid in full under 1 hour before the deadline, or far above the price
  awaiting_payment --> awaiting_transfer: channel sale, paid in full at 3 confirmations
  awaiting_payment --> in_progress: service, paid in full at 1 confirmation
  awaiting_transfer --> verified: buyer is the owner, no other admin left
  awaiting_transfer --> disputed: name changed, bot removed, or owner or admins unclear at the deadline
  awaiting_transfer --> refunding: deadline passed, seller still owns it
  in_progress --> delivered: seller marks delivered
  in_progress --> refunding: deadline passed
  delivered --> verified: buyer confirms or window passes
  delivered --> disputed: buyer reports a problem
  disputed --> verified: operator releases
  disputed --> refunding: operator refunds
  verified --> releasing: payout row written
  releasing --> released: payout at 1 confirmation
  refunding --> refunded: refund at 1 confirmation
  refunding --> disputed: channel sale, seller no longer the owner before the refund leaves
  expired --> refunding: late payment
  cancelled --> refunding: late payment
```

A payout waits in `releasing` or `refunding` until the funding receipts with 10 confirmations add up to what the deal held. Money too small to cover the network fee is not sent: a deal awaiting payment that got less than the fee becomes `expired` and keeps it, and on a closed deal it waits. A later payment that lifts the total above the fee is refunded in full, minus the network fee. A payout that zecd reports as gone from the chain or expired is marked failed for the operator, never sent again on its own. The type `DealStatus` in `dto.ts` also lists `funded`, but no deal is ever set to it. A buyer can open a dispute on a delivered service, and the bot opens one when a channel's ownership is unclear; the operator then releases or refunds by hand. A payout that is sent but never mined is flagged after 3 hours; the operator can abandon it (`abandon_payout`) and send it again (`retry_payout`), and if the old transaction is mined after all it counts as the payout. The AI summary of a dispute is planned, not built.
