# Who sees what

Qaqpa takes payments in ZEC on testnet, to addresses with only a shielded (Orchard) receiver. The tables below assume the payer sends from a shielded balance; a payment from a transparent address shows the sender and the amount on the chain (Known limits). This page lists what each party can learn, what the code does to keep it that way, and where the limits are. It describes the code in this repo, not a promise about a future version.

Threats, the controls that enforce these rules and their limits are in [security.md](security.md).

## Passes (paid access to a private channel)

| Party | Sees | Does not see |
| --- | --- | --- |
| Anyone reading the chain | that a shielded transaction happened, and its fee; for a payment from a transparent address, also that address and the amount | the receiver and the memo; the sender and the amount too, when the payment comes from a shielded balance |
| Telegram | that a user asked to join and was let in or removed; the bot's messages to that user, which carry the tenge price, the exact ZEC amount and the pass address ("Pay right here"), when the payment was seen, and the expiry date (bot chats are not end-to-end encrypted) | which wallet sent the payment |
| The creator's Qaqpa server | each pass's number, amount and time; the subscriber's Telegram user and chat ID (how long: below); the creator's own incoming payments with their memos, read from the watch-only zecd (zecd holds the viewing key; the server process never reads it) | the payer's wallet, address, balance or other transactions |
| The creator's dashboard (admin API) | member count, payments by pass number, totals in ZEC and tenge | Telegram IDs, memos, payers' wallets |
| Overpay, and the AI model it passes the request to (`OVERPAY_MODEL`, `openai/gpt-5-mini` by default) | the Esep payload (`buildEsepPayload` in `packages/core/src/esep.ts`): the period, network, tax regime and rate; totals (income in tenge and ZEC, tax, number of payments, new passes, renewals, active members at the end, other income, Kepil fees); income by plan name and by week; and per-payment rows (date, plan name, ZEC, tenge) when the period has 200 rows or fewer | people's names, addresses, transaction IDs, memos, Telegram IDs, pass numbers |
| Rate sources (National Bank, CoinGecko) | the server's IP and the dates it asks about | anything about payments |

What the code does:
- Every pass gets its own address from the creator's watch-only wallet (`passes.addr_index`). The server can see payments to the creator; it has no spending key for the passes wallet.
- **Telegram IDs.** `createPass` (`packages/core/src/passes.ts`) stores the Telegram user and chat ID from the join request; a pass made through the API gets them when its owner opens the bot with `/start <token>` (`bindTelegram`). When a pass expires, both are set to NULL in the same transaction (`expire`). A pass that was never paid (awaiting, or a payment seen that never confirmed) loses them `DATA_RETENTION_DAYS` (30 by default) after its last activity: the newest quote, payment seen or status change (`runRetention` in `packages/core/src/retention.ts`, hourly). A partially paid pass loses them `RETENTION_PARTIAL_DAYS` (30 by default) after its last activity; a join request that reuses the pass counts as activity. Its credit, number and link stay, so paying the rest through the link still activates it; once it is active, the pass page's Telegram button links the account again (the button shows only on an active pass). The bot no longer knows the person: a new join request starts a new pass at the full price, and the credit is reachable only through the old pass link from the bot's earlier message. Active and grace passes keep them. The removal message keeps the IDs only until Telegram confirms it; then the outbox payload is replaced with `{}` (`apps/server/src/bot/notifier.ts`).
- **Memos.** zecd reports the memo of each received payment, and the server stores it with the receipt. It is not used to match payments and does not appear in the ledger, the CSV export, the dashboard or the AI payload. It is cleared `RETENTION_TEXT_DAYS` (30 by default) after the pass closes: once it is expired, unpaid or partly paid and has been quiet that long (active and grace passes, lifetime ones included, keep it). A payment to no pass loses its memo that long after it was seen, once it is valued. The receipt keeps txid, amount, dates and tenge value (`runRetention`). This clears Qaqpa's copy only: the watch-only zecd keeps each note with its memo, and anything with its RPC credentials can list it again (the escrow zecd likewise).
- The ledger, the CSV export and the AI payload are built without addresses, transaction IDs, memos or Telegram IDs; a test checks the payload (`packages/core/test/esep.test.ts`).
- **Logs.** Outbox delivery errors and bot update errors are scrubbed of strings shaped like a bot token, and outbox errors also of runs of 7 or more digits, before they are stored or logged (`scrub` in `notifier.ts`, `fail` in `bot.ts`). Other log lines carry pass or deal numbers and may carry raw error text from zecd or Telegram.

## Kepil deals (escrow)

Kepil is custodial: while a deal is open, the operator's escrow wallet holds the buyer's money. That is the trade-off for a safe deal between strangers, and every page says so.

| Party | Sees | Does not see |
| --- | --- | --- |
| The chain | shielded transactions and their fees; a deposit from a transparent address also shows that address and the amount | memos; who and how much too, when the buyer pays from a shielded balance |
| The escrow operator (the Qaqpa server) | terms, amounts, both Telegram IDs, the payout and refund addresses, the deposits' memos, the delivery note and the dispute text (how long: below), the transaction IDs | either side's balance, other transactions or wallet history |
| The buyer | the seller's Telegram account (they negotiate there) and the deal's payment address | the seller's payout address |
| The seller | the buyer's Telegram account | the buyer's wallet and refund address |
| Telegram | the chat with the bot (not end-to-end encrypted): the terms with price and fee, the invite link, the payout or refund address each side types, the deal's payment address and amount once the buyer taps "Pay right here", payment notices and the payout or refund txid | which wallet paid into the deal |
| Overpay, and the AI model it passes the request to | the free-text description of the deal (up to 1,000 characters, so whatever the person typed into it), the side (buyer or seller), today's date, the network and the report language (`draftDealTerms` in `packages/core/src/terms.ts`) | Telegram IDs, addresses, transaction IDs |

What the code does:
- The share link for the other side is a single-use invite. The first Telegram account other than the creator that opens it takes that side, and that side's own page link is sent only to that account, in its private chat (`claimInvite` in `packages/core/src/deals.ts`).
- Each side's page shows only that side's own address (`getDealDTO`).
- Payouts go only to unified addresses with an Orchard receiver, from a job, never from a web request. Each deal has at most one payout row, it is claimed before the send, and an unclear send is never repeated automatically.
- For a channel sale the bot checks the new owner itself (`getChatAdministrators`), so neither side has to prove anything by screenshot.
- Per-deal and total caps limit what the escrow can hold.
- **Retention** (`runRetention`, hourly). Both Telegram IDs are cleared `DATA_RETENTION_DAYS` after the deal ends (released, refunded, cancelled or expired) when no payout is unfinished. For a released or refunded deal, the payout and refund addresses are cleared at the same point once the payout is confirmed and every payment to the deal is accounted for; the payout row keeps amount, txid and memo but forgets the address. An expired or cancelled deal forgets the seller's payout address but keeps the buyer's refund address and the deal's address index, so a payment that arrives late, even months later, can still be refunded. `RETENTION_TEXT_DAYS` (30 by default) after the deal ends, on the same conditions, the free text goes: the deposits' memos, the seller's delivery note (the timeline keeps when it was delivered) and the dispute text (the record keeps its date and which side opened it). An escrow payment that matches no deal loses its memo that long after it was seen; the escrow zecd still holds it, so the operator can send the money back. The deal description stays with the terms, and in the AI draft records (`ai_runs`), drafts that never became a deal included.

## Links are keys

A pass link (`/p/<token>`) and a deal side's link (`/d/<token>`) carry a random 128-bit token. Anyone with the link can see that pass or that side of the deal, so keep it to yourself. The invite for the other side of a deal is different: it works only in Telegram, and only for one account. Tokens are stored as they are, not hashed, so the bot can send a link again; the database file stays on the server.

## Known limits

- **Testnet only.** Tenge values are computed with real rates but describe test coins.
- **A deal side's link is a bearer key.** Whoever holds it can read that side through the API and act for it (accept once the side is bound, decline, mark delivered, confirm, dispute). The invite protects the hand-over of the side, not a page link that leaks later. Open deal links only from the bot.
- **Telegram knows who joined which channel and sees the amounts.** When the payment comes from a shielded balance, Qaqpa hides which wallet paid; it does not hide the membership or the figures in the bot's messages.
- **A payment from a transparent address is not private.** Pass and deal addresses have only an Orchard receiver, but a wallet can still pay them from a transparent balance. The chain then shows the sending address and the amount, and anyone who knows the time and amount (Telegram, the creator, the operator) can link that address to the pass or deal.
- **Timing can link a payment to a member.** The bot approves the join request right after the payment's first confirmation (the server checks the wallet every 10 seconds, `POLL_INTERVAL_SEC`). Someone who sees both when members join (Telegram, the channel's admins) and the chain could match a join to the block that holds the payment. For a payment from a shielded balance this links a join to a shielded transaction, not to a sender or an amount.
- **The operator could see every deal.** Running Kepil means trusting the operator for the length of a deal; the caps limit the damage.
- **Retention does not reach copies.** Database backups keep whatever they held when they were made ([deploy.md](deploy.md), section 5).
