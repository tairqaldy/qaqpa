# Demo video script (3:00 maximum, under 15 MB)

> **What we submitted (20 Dec).** The demo video on the form is the 58-second launch film (music, motion design, the product screens), made to be watched first; it also plays on the landing ([qaqpa.vercel.app/#film](https://qaqpa.vercel.app/#film)). The evidence is the full demo, 1:58 with no sound and sped up 2.5×, recorded from the live site and the bot: [apps/web/public/media/qaqpa-demo.mp4](../apps/web/public/media/qaqpa-demo.mp4), also on the landing ([#demo](https://qaqpa.vercel.app/#demo)). The shot list below is the plan we recorded from.

Goal: in under three minutes the judges watch a shielded testnet payment open a private channel, see what the creator and the AI see, see Kepil move money, and see Esep for hire. Every shot is marked **live testnet** or **demo mode**. Never present a simulated payment as a real one.

## Before recording

- **Live server.** Record the live shots on the testnet server (`DEMO_MODE=0`) with the web app on real data (`NEXT_PUBLIC_USE_MOCKS=0`, or a production build). Pages on sample data show a banner: never record them as live. Sign in to `/dashboard` with `ADMIN_TOKEN` off camera.
- **Demo-mode terminal** for the Kepil shot, on other ports so it does not touch the live server: `WEB_PORT=3200 API_PORT=3201 pnpm demo:all`, and when the shot starts, `API_PORT=3201 pnpm demo:deal`. If the live web app runs as `next dev` from the same checkout, run the demo from a second clone: `demo:all` can fail when another `next dev` already runs in `apps/web`.
- **Phone:** a Telegram account that is not yet in the test channel. **Wallet:** Zingo (testnet) with TAZ from the [faucet](https://faucet.testnet.valargroup.dev), enough for a pass and one Esep-for-hire order (0.001 TAZ).
- **Files:** a CSV of five payments dated within the last 31 days (date and ZEC amount per line) for Esep for hire.
- **Tabs ready:** `/dashboard/plans` (the join link), `/dashboard/ledger`, `/dashboard/esep`, `/esep`, and the explorer pages of the live transactions linked in the README (What works now).
- Put "TESTNET" in a corner for the whole video and say "testnet" out loud at the first payment. Demo-mode shots carry a visible "demo mode: simulated payment" label.
- Record at 1280×720. Two-pass H.264 at about 560 kbit/s video and 64 kbit/s audio keeps three minutes under 15 MB. Voice in English.

## Shots

| # | Time | Mode | On screen | Voice |
| --- | --- | --- | --- | --- |
| 1 | 0:00–0:12 | live testnet | The landing page `/` of the live server, with its testnet banner | "Creators in Kazakhstan sell access to private Telegram channels. Card tools take a cut, and public chains show everyone their income. Qaqpa takes shielded ZEC, on Zcash testnet." |
| 2 | 0:12–0:27 | live testnet | `/dashboard/plans` with the plan's join link. On the phone: open the link, tap "Request to join". The bot's message arrives: the price in tenge, "Pay for access" and "Pay right here" | "The creator posts one join link. A subscriber asks to join, and the bot answers with the price in tenge." |
| 3 | 0:27–0:50 | live testnet | Tap "Pay for access": the pass page `/p/<token>` with tenge and ZEC, the 30-minute countdown, the QR code and the period picker. Scan the QR with Zingo and send. The page turns to "seen" | "Every pass has its own shielded address, made from the creator's viewing key. The amount is held for thirty minutes. A shielded wallet can't be charged automatically, so the subscriber can prepay several months here, and the bot reminds them before the pass ends." |
| 4 | 0:50–1:05 | live testnet, wait cut | Cut the wait with a visible "+1 block" label. The page says active, the bot approves the join request, and the channel opens on the phone | "At one confirmation the bot approves the join request. No card, no account, no one checking by hand." |
| 5 | 1:05–1:20 | live testnet | Split screen: the payment on testnet.zcashexplorer.app (version 6, Ironwood actions, no transparent inputs or outputs) next to its row in `/dashboard/ledger` | "The chain shows a shielded transaction and its fee. The creator sees the pass number and the amount, never the paying wallet." |
| 6 | 1:20–1:47 | live testnet, live Overpay call | `/dashboard/esep`: pick December and the simplified 910 regime. Open "What the AI sees" (dates, plans, ZEC, tenge; no addresses or ids). Show the wallet check badge. Generate; the report appears with the total in tenge and the tax line | "Esep values each payment in tenge at that day's official rates and computes the tax in code. You see exactly what the AI sees. Overpay's model only writes the explanation, and the server checks its tax figures and tenge amounts against the code's numbers. The wallet check matches the ledger to the viewing-key wallet, payment by payment." |
| 7 | 1:47–2:15 | demo mode, then live testnet | The demo-mode terminal: `pnpm demo:deal` walks a channel sale to "released" (cut the wait). Open the buyer's `/d/<token>`: the terms and the timeline with the payout. Last 5 s: the explorer pages of live deal №1's funding and payout, labelled "live testnet, 19 Dec" | "Kepil holds the buyer's money in escrow. For a channel sale the bot checks in Telegram that the buyer now owns the channel, then pays the seller minus one percent. This sale is demo mode; our live testnet deal, a service deal, was paid out on the nineteenth. Kepil is custodial, so it runs on testnet only." |
| 8 | 2:15–2:40 | live testnet, wait cut | `/esep`: upload the CSV. The order page (`/esep/r/<token>`) shows 0.001 TAZ, the order's address and QR, and the "What the AI sees" panel, still empty. Pay from Zingo and cut the wait with a label. After 1 confirmation the panel shows the exact payload, and the report appears on the same page. For the last 3 s an on-screen line: "Price 0.001 ZEC. AI cost of our recorded order: 0.77 ¢" | "Esep for hire is for anyone who received ZEC. Upload dates and amounts, pay a thousandth of a coin to a shielded address, and get the tenge report at a private link. The data is deleted seven days later. The AI call for our recorded order cost under a cent." |
| 8b | 2:40–2:48 | live testnet, only if the Mini App is registered (else skip it) | On the phone, the bot's menu button opens the Mini App: "My passes" shows the pass paid in shot 3 as active. Switch to the creator's account: "Your channel" shows this month's income in ZEC and tenge | "Inside Telegram, a Mini App shows each member their passes and deals, and the creator their month. Payments still happen on the web." |
| 9 | 2:48–2:58 | terminal, then end card | `pnpm verify` ending with "10 of 10 transactions pass". Then a silent end card for about 5 s: repo URL, the team's names, "Zcash Build Weekend 2026: Category I and Overpay Open for Business" | "Our recorded live transactions check out on two public explorers." |

Total: 2:58 with shot 8b, 2:50 without it. The Mini App is registered as the bot's menu button (https://qaqpa.vercel.app/tg); when showing sample data, say so (its sample-data mode, `/tg?mock=subscriber`, carries a "Sample data" tag).

## Recording notes

- Testnet blocks came about every 26 seconds on 19 Dec (84 blocks in 2,206 s). Cut a wait with a visible label rather than hiding it. Esep for hire starts its report once the payment has 1 confirmation, and the report job runs once a minute.
- If the live pass payment fails, show the recorded one instead: pass 1001's transaction on the explorer and its ledger row, labelled "recorded 19 Dec". The same goes for Esep for hire: its recorded order is `docs/api-examples/esep-for-hire-live.json`.
- If the live Overpay call is slow, show a report generated earlier and say so on screen.
- Shot 8's cost line uses the recorded order's figure (`docs/api-examples/esep-for-hire-live.json`, `costCents` 0.7654). If you show the new order's cost instead, read it from its report page and change the line.
- Do not claim more for the Esep check than it does: it compares the tax figures, and every tenge amount written anywhere in the answer, with the code's numbers. Numbers without a tenge marker are not checked, and a sentence or list item with a wrong amount is removed, not corrected (README, sections 2 and 7).
- A channel sale and a refund have not run live. Keep them in demo mode with the label visible.
- Never show seed phrases, spending keys, the bot token, `ADMIN_TOKEN`, the `.env` file, the escrow wallet's address or private host names.

## Fallback cut (if the live testnet run fails)

Record every shot in demo mode (`pnpm demo:all`) with the "demo mode: simulated payment" label visible and keep the order above. Replace shots 5 and 7's live parts with the explorer pages of the recorded 19 Dec transactions, labelled "recorded 19 Dec". The README lists what ran live.
