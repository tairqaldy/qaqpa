# Demo video script (3:00 maximum, under 15 MB)

Goal: in three minutes the judges see a real payment open a private channel, a real deal move money, and the AI explain income, each with Zcash visibly doing the work. Order follows the scoring: functionality first (30), use of Zcash (25), usefulness (20), privacy (15).

**Before recording.** Run on testnet for the parts verified live (README, section 6); record anything else in demo mode and say "demo mode" on screen (never present a simulated payment as a real transaction). Prepare: a private test channel with the bot as admin, two Telegram accounts (the buyer must open the deal invite in Telegram), two Zingo testnet wallets with test coins, the Kepil terms already typed in a notes file. This commit has no web pages (`apps/web` is a separate pull request): show the bot's "Pay right here" message for the pass, the deal's `payTo` address and amount from `GET /api/deals/<token>` for the buyer, and the admin API (`/api/admin/esep/payload`, `/api/admin/esep/report`, `/api/admin/export.csv`) for Esep. If `apps/web` is merged first, show its pages instead. Record at 1080p, export with a low bitrate to stay under 15 MB. Voice in English, subtitles in Russian are optional.

| Time | Shot | Voice over | Proves |
| --- | --- | --- | --- |
| 0:00 to 0:15 | Title card, then a phone showing a "Request to join" on a private channel | "Creators in Kazakhstan sell channel access and channels themselves, but cards exclude buyers and public chains expose income. Qaqpa takes shielded ZEC for both." | Problem and usefulness |
| 0:15 to 0:50 | Subscriber taps Request to join. Bot DM with the price in tenge; tap "Pay right here": the exact ZEC amount and the pass address with copy buttons. Pay from Zingo. The bot says "payment seen", then approves the join, and the channel opens | "Every pass has its own shielded address from the creator's viewing key. The bot sees the payment at zero confirmations and lets the member in at one." | Functionality, use of Zcash (per-pass addresses from a viewing key) |
| 0:50 to 1:00 | Split screen: the admin ledger row "Pass 1001, 0.0063 ZEC" next to a block explorer showing only a shielded transaction | "The creator sees the amount. The chain shows only that a shielded transaction happened." | Privacy |
| 1:00 to 1:45 | Kepil: the seller writes the deal in plain words to the bot. Terms card appears; the seller confirms and adds a payout address. The buyer opens the single-use invite on the second phone, accepts with a refund address and pays the deal address. "Kepil holds the money". The seller transfers the channel in Telegram. The bot posts "new owner confirmed". After 10 confirmations (cut the wait, label "+4 min") the payout arrives in the seller's wallet | "Two strangers, one channel. The buyer pays into escrow. Kepil holds the money until the bot sees the channel's owner change, then pays the seller minus a one percent fee. No human guarantor." | Functionality (the hero), use of Zcash (escrow wallet, z_sendmany), usefulness |
| 1:45 to 2:00 | Quick cut: a second deal where the seller never delivers; the refund lands at the buyer's address. Show the payout in the deal's timeline (one row) | "If the seller misses the deadline, the buyer is refunded. A deal pays out once." | Security |
| 2:00 to 2:35 | Esep: pick the month and tax regime, show "What the AI sees" JSON (no addresses, no Telegram ids). Generate. The report appears with the total in tenge at the National Bank rate. Show the CSV export | "Esep totals the month in tenge in code. Overpay's model only writes the explanation, and the server rejects an answer whose tax figures differ, or that marks as tenge a number it was not given. The model never sees addresses or Telegram ids." | Overpay challenge, privacy, usefulness |
| 2:35 to 2:50 | Architecture still: watch-only zecd for passes, escrow zecd for deals, ZIP-316, ZIP-321, ZIP-315. Then `pnpm test` showing 333 passing | "Passes are watch-only, so the server cannot spend the creator's funds. Kepil is custodial and testnet only. 333 tests, run by CI on every push to main." | Code quality, honesty about limits |
| 2:50 to 3:00 | End card: repo URL, team names, "Zcash Build Weekend 2026, Category I and Overpay" | "Qaqpa: private channels, safe deals and a tax helper, paid in shielded ZEC." | Close |

## Recording notes

- Pre-pay one payment so the live one only needs one confirmation; testnet blocks come about every 26 seconds (84 blocks in 2,206 s, measured on 19 Dec), so one confirmation usually fits the shot; if a block is slow, cut the wait with a visible "x2 speed" label rather than hiding it.
- A channel sale and a refund have not run live yet (README, section 6). If they still have not when you record, record those shots in demo mode with the "simulated" labels visible.
- If the live Overpay call is slow, show a report generated earlier and say so on screen.
- Do not show seed phrases, spending keys, the bot token, `ADMIN_TOKEN` or the `.env` file. Blur the address of the escrow wallet.
- Say "testnet" out loud at the first payment and put "TESTNET" in a corner of the screen.

## Fallback cut (if the real testnet run fails)

Record everything in demo mode with the labels "simulated payment" visible, keep the order above, and drop the block explorer shot. State in the README which parts were verified on the live network.
