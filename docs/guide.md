# User guide

Three short walkthroughs. Everything runs on Zcash testnet: the coins (TAZ) have no value. Get test coins from the [faucet](https://faucet.testnet.valargroup.dev) into a testnet wallet such as Zingo.

The live demo bot, [@atd_zcash_bot](https://t.me/atd_zcash_bot), already has its creator: one server serves one creator. To sell access to your own channel, run your own copy ([deploy.md](deploy.md)). To try everything without a wallet or a bot, run `pnpm demo:all` ([README](../README.md#quick-start-local-demo)).

## 1. Creator: sell access to a private channel

Setup takes three steps in the bot.

1. **Connect the channel.** Send `/start` to your bot. Tap the button, pick your channel, and add the bot as an admin. The rights it needs, "Invite Users via Link" and "Ban Users", are already ticked. The channel must be private; the bot refuses a public one.
2. **Set the price.** Type a whole number of tenge from 100 to 1 000 000, for example `3500`.
3. **Choose the period.** Monthly, or one payment forever.

The bot replies with a join link and a preview of the message a subscriber gets. Post the link in your channel or anywhere else. Its exact wording is in `packages/core/src/texts.ts`, keys `setup.*`, in English, Russian and Kazakh.

Then watch the income. The Mini App's "Your channel" screen shows members and the month's income. Open it from the bot's menu button ("Qaqpa"), or try it on sample data at `/tg?mock=creator` ([miniapp.md](miniapp.md)). The web dashboard at `/dashboard` shows the ledger, plans, deals and Esep. See it first on sample data: open `/dashboard` and choose "Look around with sample data".

New to it? [/creators](https://qaqpa.vercel.app/creators#setup) walks through the setup in five steps with the bot's real messages, and a new creator's Mini App home shows a "Set up your channel" checklist (sample: `/tg?mock=newcreator&screen=home`).

## 2. Subscriber: pay and get in

1. Open the creator's join link in Telegram and tap "Request to join". The bot answers with the price in tenge.
2. Tap "Pay for access". The pass page shows the ZEC amount and a QR code. Scan it from a shielded wallet, or tap "Open in wallet". "Pay right here" in the bot gives the exact amount and address in the chat instead.
3. The bot says it has seen the payment at 0 confirmations and lets you in at 1, about 12 seconds in our live run.

You need no Qaqpa account. A pass does not renew by itself, because a shielded wallet cannot be charged automatically; the bot reminds you 3 days and 1 day before it ends. To practise without the bot, open `/start` on the site.

## 3. Kepil deal and Esep

**Kepil, a deal between two people.** The seller describes the deal to the bot with `/deal`, in plain words. The bot shows a terms card; confirm it. The buyer joins through a single-use invite and pays the deal's own address. The money is held until the seller delivers and the buyer confirms (or 48 hours pass without an answer, or the buyer reports a problem and the operator decides). For a channel sale the bot checks that the buyer now owns the channel. See a finished deal at `/d/sample`. Kepil is custodial, so it is testnet only.

**Esep, income in tenge.** In the dashboard, open Esep, pick a month and a tax regime. The page shows "What the AI sees" before anything is sent, then a report with totals computed in code. Without a server of your own, use Esep for hire at `/esep`: upload a CSV of received payments (date and amount), pay 0.001 TAZ, and open your private report link. The report is not tax advice ([research.md](research.md)).
