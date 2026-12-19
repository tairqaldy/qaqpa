# Who sees what

Qaqpa takes payments in shielded ZEC on testnet. This page lists what each party can learn, what the code does to keep it that way, and where the limits are. It describes the code in this repo, not a promise about a future version.

## Passes (paid access to a private channel)

| Party | Sees | Does not see |
| --- | --- | --- |
| Anyone reading the chain | that a shielded transaction happened, and its fee | sender, receiver, amount, memo |
| Telegram | that a user asked to join and was let in; the bot's messages to that user | anything about the payment |
| The creator's Qaqpa server | each pass's number, amount and time; the subscriber's Telegram ID while the pass is active or in grace; the creator's own incoming payments (it holds a viewing key) | the payer's wallet, address, balance or other transactions |
| The creator's dashboard | member count, payments by pass number, totals in ZEC and tenge | Telegram IDs, payers' wallets |
| The AI accountant (through Overpay) | per-payment rows (date, plan, ZEC, tenge) and totals for the chosen period | addresses, transaction IDs, memos, Telegram IDs, pass numbers |
| Rate sources (National Bank, CoinGecko) | the server's IP and the dates it asks about | anything about payments |

What the code does:
- Every pass gets its own address from the creator's watch-only wallet (`passes.addr_index`). The server can see payments to the creator; it has no spending key for the passes wallet.
- When a pass expires, its Telegram user ID and chat ID are set to NULL in the same transaction (`runPassLifecycle` in `packages/core/src/passes.ts`). The removal message keeps them only until Telegram confirms it; then the outbox payload is replaced with `{}` (`apps/server/src/bot/notifier.ts`).
- The ledger, the CSV export and the AI payload are built without addresses, transaction IDs, memos or Telegram IDs; a test checks the payload (`packages/core/test/esep.test.ts`).
- Logs carry no tokens, addresses or Telegram IDs; errors stored in the outbox are scrubbed of token-like strings.

## Kepil deals (escrow)

Kepil is custodial: while a deal is open, the operator's escrow wallet holds the buyer's money. That is the trade-off for a safe deal between strangers, and every page says so.

| Party | Sees | Does not see |
| --- | --- | --- |
| The chain | shielded transactions and their fees | who, how much, memos |
| The escrow operator (the Qaqpa server) | terms, amounts, both Telegram IDs while the deal is open, the payout and refund addresses, the transaction IDs | either side's balance, other transactions or wallet history |
| The buyer | the seller's Telegram account (they negotiate there) and the deal's payment address | the seller's payout address |
| The seller | the buyer's Telegram account | the buyer's wallet and refund address |
| Telegram | the chat with the bot, including the terms (bot chats are not end-to-end encrypted) | the payments |
| The AI (Overpay) | the free-text description of the deal | Telegram IDs, addresses, transaction IDs |

What the code does:
- Each side's page shows only that side's own address (`getDealDTO` in `packages/core/src/deals.ts`).
- Payouts go only to unified addresses, from a job, never from a web request. Each deal has at most one payout row, it is claimed before the send, and an unclear send is never repeated automatically.
- For a channel sale the bot checks the new owner itself (`getChatAdministrators`), so neither side has to prove anything by screenshot.
- Per-deal and total caps limit what the escrow can hold.

## Links are keys

A pass link (`/p/<token>`) and a deal link (`/d/<token>`) carry a random 128-bit token. Anyone with the link can see that pass or that side of the deal, so share it only with yourself. Tokens are stored as they are, not hashed, so the bot can send a link again; the database file stays on the server.

## Known limits

- **Testnet only.** Tenge values are computed with real rates but describe test coins.
- **A deal page is not tied to a Telegram account.** Whoever holds the buyer's link sees the payment request. Open deal links only from the bot.
- **Telegram knows who joined which channel.** Qaqpa hides the payment, not the membership.
- **The operator could see every deal.** Running Kepil means trusting the operator for the length of a deal; the caps limit the damage.
