# Kepil: safe private deals in Telegram (escrow)

> Planning document written on 19 Dec 2026 before the build; where it differs from the code, the code and README win.

**Kepil** (кепіл, "guarantee, pledge") is a working name. The team asked for a deal where the buyer sends ZEC into the deal, the seller hands over the goods or service, and the money is released to the seller once receipt is confirmed, privately; and for buying and selling Telegram channels, usernames and services in the same place, with real transactions in the demo. Notes marked *As built* say where the code differs.

This file is the whole spec for deals: requirements, flows, data, money rules, security, law and tests. Where it changes other files, they link here.

## 1. The product in one paragraph

Two people in Telegram agree a deal: a channel with its @username, a personal username or a piece of work. One of them writes the deal in plain words to the bot, and the AI turns it into a terms card that both accept. The buyer pays shielded ZEC to the deal's own address, and Kepil holds it. When the bot sees the channel's ownership move to the buyer, or the buyer confirms the work, Kepil sends the money to the seller. If the seller misses the deadline, the money goes back to the buyer. Neither side learns the other's wallet, and the chain shows only that a shielded transaction happened and its fee. Kepil keeps a 1% fee, which pays for the AI many times over.

**Why this is worth adding:**
- **The pain is real.** People on our team regularly get scam offers about usernames. Channels and usernames sell for thousands of dollars.
- **The usual fix is weak.** Today's safety net is a human "гарант" (a guarantor in a Telegram chat), or a custodial bot paid in USDT or TON.
- **Telegram assets can be checked by a bot.** For a channel sale the bot can *see* that delivery happened. Most escrows have to trust someone's word.

## 2. What exists (stress test, Dec 19)

| Who | What it does | What it lacks for us |
| --- | --- | --- |
| Crypto Bot P2P | Escrow inside the bot: the seller's USDT is frozen, the seller confirms receipt, and disputes go to Crypto Bot's arbitration ([guide](https://dev.to/ton-adoption/crypto-bot-2026-a-guide-to-telegram-payments-3he5)) | Custodial and public-chain; the bot knows both accounts and balances; no ZEC; no automatic check that a Telegram asset changed hands |
| Generic escrow bots and human "гаранты" | Hold USDT or TON until both sides agree ([Habr: a multisig escrow on TRON](https://habr.com/ru/articles/1001526/)) | Trust in a person or a public multisig; scams are common; nothing private |
| Fragment | Telegram's official marketplace for **collectible** usernames, as NFTs on TON ([kod.ru, Jul 2026](https://kod.ru/buying-telegram-username-fragment)) | Out of scope for us: those trades settle on TON |
| Zcash attempts | ZSecretEscrow (repo gone), ZBounty (escrow mocked), CrowdStore (forum) (our prior-art report, §4.3, private) | None shipped a working shielded escrow |
| FROST 2-of-3 | Non-custodial multisig for shielded funds | No production shielded 2-of-3 escrow found. Asigna's shielded multisig is "coming soon" ([Asigna docs](https://asigna.gitbook.io/asigna/zcash-multisig)). The event's technical guide calls FROST experimental, unaudited and testnet-only ([guide](https://buildz.cash/guides/TECHNICAL-GUIDE.md)) |
| This hackathon | At 16:00 the Submit topic held four projects (Xiphos, Zeno, ZecGuard, Zcash Trust) and an organizer post; none is about Telegram, deals or escrow | Checked by reading the topic; General and Builders were not searched after the kickoff |

**Honest limits:**
- **Kepil is custodial by design.** Escrow means someone holds the money, and Zcash can't lock funds under conditions ([Applied Zcash](https://appliedzcash.com/basics/smart-contracts/)). The pass part of Qaqpa stays non-custodial.
- **Holding other people's crypto for a fee is a licensed activity** (custody) in most places, including Kazakhstan, and the AIFC bans regulated activity with privacy tokens (our Kazakhstan research notes, §1.3, private). So deals run on **testnet** for the hackathon, and the README says plainly that a real service needs a licence or a non-custodial design.
- **Telegram's rules on selling usernames:** a search of the Terms of Service found no rule either way (**UNVERIFIED**). Channel ownership transfer is a built-in Telegram feature. We support channels first, and personal usernames as P1.
- **Future work:** 2-of-3 FROST (buyer, seller, arbiter), so that no single party can move the money.

## 3. Deal kinds

| Kind | Example | How delivery is checked | Priority |
| --- | --- | --- | --- |
| `tg_channel` | Sale of a channel or group, including its @username | **The bot checks.** Before payment, the seller adds the bot as an admin of the channel, and the bot confirms that the seller is the owner. After payment, the seller transfers ownership to the buyer in Telegram, and the bot sees the owner change to the buyer's ID (`getChatAdministrators` → `ChatMemberOwner`) | **P0** |
| `service` | Design, a post, code, a consultation | **The buyer confirms.** The seller presses "Delivered"; the buyer presses "Received, all good". If the buyer stays silent for the acceptance window, the deal releases automatically | **P0** |
| `tg_username` | A personal @username | **The bot checks.** The seller proves they hold the name by messaging the bot (`from.username`). After payment the seller frees the name, the buyer sets it and messages the bot, and the bot checks `from.id` and `from.username`. Risk: someone else can grab the name in the gap. We warn about it and suggest moving the name through a channel instead | P1 |
| Fragment collectible usernames | NFTs on TON | Not ours | Out of scope |

## 4. Requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| F-DEAL-1 | `/deal` in a private chat with the bot starts a deal. The initiator says whether they are the buyer or the seller, then describes it in free text. The AI (Overpay) returns a **terms card**: kind, asset (`@username` for channels), what is delivered, price, deadline and how acceptance works. The initiator edits or confirms it | P0 |
| F-DEAL-2 | The bot gives a deep link `t.me/<bot>?start=d_<token>` for the other side. They see the same card and accept or decline. Price and deadline are frozen once both accept. *As built:* the link is a single-use invite, `t.me/<bot>?start=d_<invite_code>`, never a side's token. The first Telegram account other than the creator that opens it takes the other side and gets that side's token in its private chat; the creator and later accounts are refused. Accepting that side over HTTP returns 401 until it is bound | P0 |
| F-DEAL-3 | Addresses: the seller gives a **payout** address and the buyer gives a **refund** address, both shielded unified addresses on the current network. They are validated with `z_validateaddress` and must contain an Orchard receiver. *As built:* prefix `utest1` (testnet) or `u1`, 20 to 500 characters, `z_validateaddress`, and with a real zecd a ZIP-316 decode (Bech32m, F4Jumble, typecode 3) that requires the Orchard receiver; demo mode with the in-memory wallet skips the decode. The bot explains why the refund address is needed: shielded senders are invisible, so there is nowhere else to refund to | P0 |
| F-DEAL-4 | Price is in **ZEC**, fixed at acceptance; ₸ is shown for information at the National Bank rate. The fee (`ESCROW_FEE_BPS`, default 100 = 1%) is shown before acceptance | P0 |
| F-DEAL-5 | Deal page `/d/[token]`, one per side (*as built:* in `apps/web`, from `GET /api/deals/:token`, whose `payTo` gives the buyer the address, the memo and the ZIP-321 link with the amount; the bot's "Pay right here" also gives the buyer the address and amount): terms, the ZIP-321 QR with memo `Kepil <id>`, copy buttons, the live status timeline and the txids of the payout. The buyer's and the seller's tokens differ, and each sees only their own addresses | P0 |
| F-DEAL-6 | Funding: watch the escrow wallet. When `funded_zat ≥ price_zat`, counting receipts with ≥ 1 confirmation for a service and ≥ `FUND_NOTIFY_CONFS` (default 3, at most 3) for a channel sale, the deal is **funded**. Only then is a channel seller told to hand the channel over: that cannot be undone, and a 1-block payment can be reorged away. A partial payment shows the remainder; money already on chain is not asked for twice. The pay window (`ESCROW_PAY_WINDOW_SEC`, default 1 h) lapses only if nothing has arrived; a payment still short of its confirmations gets up to 2 h more | P0 |
| F-DEAL-7 | `tg_channel` check before payment: the bot is an admin of the channel; `getChat` matches the @username; the owner's ID equals the seller's; the member count is saved in the terms snapshot. If any check fails, the deal can't be funded | P0 |
| F-DEAL-8 | `tg_channel` check after payment: on every poll (`POLL_INTERVAL_SEC`, 10 s by default, 3 s in demo mode) the bot reads the owner, and the deal is **verified** when the owner is the buyer, the @username is unchanged, the bot is still an admin and the seller is no longer an admin (Telegram keeps the former owner as an admin with full rights). An admin list the bot cannot read, or one without the buyer, counts as not verified, and at `deliver_by` the deal becomes a dispute. The bot sends the seller the steps for Telegram's "Transfer ownership" (make the buyer an admin first, then leave the admins), and reminds them once if it sees the transfer while they are still an admin | P0 |
| F-DEAL-9 | `service`: the seller sends `/delivered` with a note or link. The buyer gets "Received, all good" and "Problem" buttons. Silence for `ESCROW_ACCEPT_WINDOW_SEC` (default 48 h; demo 2 min) counts as accepted. *As built:* the "Delivered" button marks it without a note; `/delivered <note>` adds one of up to 200 characters, which the buyer sees in quotes. With several open deals the number comes first (`/delivered #12 <note>`), and the bare command only explains itself | P0 |
| F-DEAL-10 | **Release:** once verified or accepted *and* the funds are spendable, send `price − fee` to the payout address with `z_sendmany` (memo `Kepil <id> release`), and any surplus to the refund address in the same transaction (memo `Kepil <id> surplus`); a refund carries `Kepil <id> refund`. *As built:* each payout memo ends with the database's tag, as in `Kepil 7 release #a1b2c3` ([security.md](../security.md), "One payout per deal"). Track the operation to a txid, and DM both sides | P0 |
| F-DEAL-11 | **Refund:** if `deliver_by` passes before verification or delivery, send everything received, minus the network fee, to the refund address. DM both sides | P0 |
| F-DEAL-12 | Exactly one payout per deal, ever: a unique row in `deal_payouts` is written **before** the send, and a restart resumes from it (§7) | P0 |
| F-DEAL-13 | Limits: `ESCROW_MAX_DEAL_ZAT` per deal and `ESCROW_MAX_OPEN_ZAT` across open deals; new deals are refused above them | P0 |
| F-DEAL-14 | DEMO_MODE: "Simulate payment", "Simulate ownership transfer" and a simulated payout. Every simulated item is labelled | P0 |
| F-DEAL-15 | Ledger: deal fees appear as the operator's income in Esep (₸ at the NBK rate on the release day). Sellers can export their own deal income from their deal page | P1 |
| F-DEAL-16 | `tg_username` kind (§3). *As built:* the seller's `from.username` is checked when they confirm the card, make the deal or accept it, and the seller is read again (`getChat`) when the buyer accepts. Once funded, any message or tap from the buyer's account with the name set verifies the deal (`confirmUsername`). At `deliver_by` the bot reads both accounts: the buyer has the name: verified; the seller has it and the buyer does not: refund; anything else: dispute, so a buyer who took the name in silence does not get the money back too. The seller is read once more before a refund leaves. Both sides are warned about the gap before they agree and again when the deal is funded. **UNVERIFIED** on live Telegram: how soon `getChat` shows a changed username | P1 |
| F-DEAL-17 | Disputes: "Problem" opens a dispute. Both sides write their version, and the AI writes a neutral summary from the deal timeline. The operator presses Release or Refund in the dashboard. **The AI never decides** | P1 |
| F-DEAL-18 | Retention: forget Telegram IDs and addresses `DATA_RETENTION_DAYS` after a deal closes; keep amounts, txids and the timeline. *As built:* released and refunded deals lose both addresses once the payout is confirmed; expired and cancelled deals lose the seller's payout address but keep the buyer's refund address and the address index for a late refund. `RETENTION_TEXT_DAYS` (30) after the deal ends, the deposits' memos, the seller's delivery note and the dispute text are cleared; the dispute record keeps its date and which side opened it | P1 |
| F-DEAL-19 | Non-custodial 2-of-3 FROST; Fragment usernames; seller reputation by completed deals (counts, not names) | P2 |

## 5. User stories (acceptance criteria)

**S6. A channel is sold, and the bot checks the transfer (P0, the hero of the video).**
- *Given* the seller owns a public test channel `@<demo>` with the bot as an admin, and both sides have Zingo testnet wallets.
- *When:*
  1. The seller sends `/deal` and writes "продаю канал @<demo> за 0.05 TAZ, передам сегодня до 20:00" (selling the channel @<demo> for 0.05 TAZ, handover today by 20:00).
  2. The AI shows a terms card in under 20 s, and the seller confirms it and adds a payout address.
  3. The buyer opens the link, accepts, adds a refund address and pays the QR.
- *Then:*
  - the deal page shows "payment seen" within 10 s of broadcast and "money held by Kepil" at 1 confirmation (a channel sale: at `FUND_NOTIFY_CONFS`, 3);
  - after the seller transfers ownership, the bot posts "new owner confirmed" within 60 s;
  - the release transaction reaches the seller's wallet as `price − 1%`, and both get a DM with the txid;
  - a block explorer shows only a shielded transaction.

**S7. A service deal, accepted by silence, and a refund on timeout (P0).**
- Deal A: the seller presses Delivered, and the buyer does nothing for the 2-minute demo window. *Then* it auto-releases.
- Deal B: the seller never delivers before `deliver_by` (demo: 5 min). *Then* the buyer's refund address receives the amount minus the network fee, and both get a DM.

**S8. A dispute (P1).** The buyer presses Problem, and both sides write a sentence. *Then* the dashboard shows the AI summary with the timeline, and the operator's Refund sends the money back.

## 6. Flows

```mermaid
sequenceDiagram
  autonumber
  participant S as Seller (Telegram)
  participant B as Buyer (Telegram + Zingo)
  participant Bot as Bot (server)
  participant AI as Overpay AI
  participant K as Kepil (web + DB)
  participant E as zecd escrow wallet
  S->>Bot: /deal "продаю канал @demo за 0.05 TAZ"
  Bot->>AI: free text → terms JSON
  AI-->>Bot: terms card
  Bot->>Bot: pre-check: bot is admin, owner == seller
  Bot-->>S: card + link for the buyer
  B->>Bot: /start d_TOKEN → accept, refund address
  K->>E: z_getaddressforaccount [0,["orchard"],idx]
  K-->>B: deal page: QR (ZIP-321, memo "Kepil N")
  B->>E: shielded payment
  E-->>K: listsinceblock: receipt at idx (3 conf for a channel) → funded
  Bot-->>S: "money is held, transfer ownership now"
  S->>S: Telegram: make buyer admin → Transfer ownership
  Bot->>Bot: every poll (10 s) getChatAdministrators → owner == buyer, seller not an admin → verified
  K->>E: z_sendmany(price − fee → seller payout, memo)
  E-->>K: opid → txid
  Bot-->>S: released, txid
  Bot-->>B: done, you own @demo
```

*As built,* the statuses `packages/core/src/deals.ts` sets (the type also lists `funded`, but no deal is set to it):

```mermaid
stateDiagram-v2
  [*] --> offered: /deal and terms card
  offered --> cancelled: declined, or the deadline passed first
  offered --> awaiting_payment: both accepted, addresses valid
  awaiting_payment --> expired: pay window passed, nothing paid
  awaiting_payment --> refunding: pay window passed, part paid
  awaiting_payment --> awaiting_transfer: tg_channel, paid in full at 1 conf
  awaiting_payment --> in_progress: service, paid in full at 1 conf
  awaiting_transfer --> verified: bot sees buyer as owner
  awaiting_transfer --> disputed: name changed, bot removed, or owner unclear at the deadline
  awaiting_transfer --> refunding: deliver_by passed, seller still owner
  in_progress --> delivered: seller marks delivered
  in_progress --> refunding: deliver_by passed
  delivered --> verified: buyer OK or acceptance window passed
  delivered --> disputed: buyer "Problem"
  disputed --> verified: operator Release
  disputed --> refunding: operator Refund
  verified --> releasing: payout row written
  releasing --> released: payout tx at 1 conf
  refunding --> refunded: refund tx at 1 conf
  expired --> refunding: late payment
  cancelled --> refunding: late payment
```

## 7. Money rules (escrow)

1. **ZEC-denominated.** `price_zat` is fixed at acceptance. ₸ is shown for information only, so rate moves never change what is owed.
2. **Fee:** `fee_zat = max(ceil(price_zat × ESCROW_FEE_BPS / 10 000), ESCROW_MIN_FEE_ZAT)`. Network fees (ZIP-317, set by zecd and not client-settable) are paid out of the fee on release, and out of the refund on refund.
3. **Funded:** the sum of receipts at the deal's index with ≥ 1 confirmation (≥ `FUND_NOTIFY_CONFS`, default 3, for a channel sale) is at least `price_zat`. A surplus goes back to the refund address together with the release.
4. **Spendable:** zecd follows ZIP-315 (by default 10 confirmations before third-party receipts can be spent). The UI says "held, can be paid out in ~N blocks". *As built:* `ESCROW_SPEND_CONFS` is 10 on any real zecd, testnet included, because zecd refused to spend earlier in our live test; only demo mode with the in-memory wallet uses 3. `listsinceblock` stops returning a transaction after 3 confirmations, so escrow receipts are counted on with `gettransaction` until they reach 10.
5. **One payout per deal.** In one DB transaction: check the status, insert `deal_payouts(deal_id, kind, to_ua, zat, status='pending')`, and set the deal to `releasing` or `refunding`. Then call `z_sendmany`, store the `opid`, and poll `z_getoperationstatus`/`z_getoperationresult` for the txid. On restart, a `pending` row with an `opid` is polled; one without an `opid` is sent again only if the wallet shows no transaction with that deal's memo. *As built:* a row is claimed (`pending` → `sending`) before the send; a claimed row with no `opid`, or an opid zecd no longer knows, is never sent again automatically. The server looks for a transaction with the payout memo that also pays the payout's address and amount (a note with the memo that pays someone else marks the payout `failed` as a "memo clash"); if none appears within 10 minutes, the payout is marked `failed` ("send outcome unknown") and the operator retries it with the resolve action `retry_payout`. A payout that was sent but is still unmined after 3 hours is logged as an alert; the resolve action `abandon_payout` marks it `failed` (only then, and only while zecd does not report it mined) and keeps its txid, so `retry_payout` sends a new one; if the abandoned transaction is mined before that, it counts as the payout, and if it is mined after, the deal is flagged as paid twice.
6. **Solvency check** before every payout: the wallet's spendable balance must be at least the payout. If it isn't, the payout waits and the dashboard shows an alert. Funds are pooled in one wallet; per-deal accounting lives in the DB.
7. **The fee stays in the escrow wallet** as operator income. The operator sweeps it manually. On mainnet (P1), part of it can top up Overpay credits automatically ([tz.md F-DASH-6](tz.md)).

## 8. Data (adds to [architecture.md §4](architecture.md))

*As built:* the schema is `packages/core/src/schema.sql`. Side tokens are stored as they are (`seller_token`, `buyer_token`), not hashed, and `invite_code` holds the single-use invite.

```sql
CREATE TABLE deals (
  id INTEGER PRIMARY KEY,
  seller_token_hash TEXT UNIQUE NOT NULL, buyer_token_hash TEXT UNIQUE NOT NULL,
  kind TEXT NOT NULL,                          -- tg_channel | service | tg_username
  terms_json TEXT NOT NULL,                    -- AI-structured, then confirmed by both
  asset_ref TEXT, asset_snapshot TEXT,         -- @username / chat id; pre-check result (title, members, owner ok)
  price_zat INTEGER NOT NULL, fee_zat INTEGER NOT NULL, price_tiyn_info INTEGER,
  seller_tg_id TEXT, buyer_tg_id TEXT,         -- forgotten after retention (F-DEAL-18)
  seller_payout_ua TEXT, buyer_refund_ua TEXT, -- forgotten after retention
  addr_index INTEGER UNIQUE NOT NULL, address TEXT NOT NULL,   -- in the escrow wallet
  status TEXT NOT NULL, funded_zat INTEGER NOT NULL DEFAULT 0,
  pay_by INTEGER, deliver_by INTEGER, accept_window_sec INTEGER, delivered_at INTEGER,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE TABLE deal_payouts (
  deal_id INTEGER PRIMARY KEY REFERENCES deals(id),   -- one payout per deal, enforced by the key
  kind TEXT NOT NULL,                                 -- release | refund
  to_ua TEXT NOT NULL, zat INTEGER NOT NULL, surplus_zat INTEGER NOT NULL DEFAULT 0,
  opid TEXT, txid TEXT, status TEXT NOT NULL,         -- pending | sent | confirmed | failed
  created_at INTEGER NOT NULL, confirmed_at INTEGER
);
-- receipts gains: wallet TEXT NOT NULL DEFAULT 'watch'  ('watch' | 'escrow'), deal_id INTEGER REFERENCES deals(id)
-- events gains:   deal_id INTEGER
```

## 9. Interfaces

**Bot**: `/deal`; `/start d_<token>`; inline buttons Accept, Decline, Delivered, "Received, all good", Problem; `/deals` lists your open deals. The bot needs `my_chat_member` updates, so it notices being made an admin of a channel for sale.

**HTTP** (Tair):

| Method and path | Who | Purpose |
| --- | --- | --- |
| `GET /api/deals/:token` | either side | terms, role, status, timeline, payment link (`payTo`, buyer only), payout txid |
| `POST /api/deals/:token/accept` · `/decline` | either side | accept terms (body has the payout or refund address) or decline |
| `POST /api/deals/:token/delivered` · `/confirm` · `/dispute` | seller · buyer · buyer | service flow |
| `GET /api/admin/deals` · `POST /api/admin/deals/:id/resolve` | operator | list, each deal with its `payout` (`kind`, `status` none · pending · sending · sent · confirmed · failed, `txid`, `abandonable`; [api-contract.md §2](api-contract.md)); Release or Refund a dispute, `retry_payout` for a failed payout, or `abandon_payout` for a sent payout unmined after 3 hours |
| `POST /api/demo/deals` | DEMO_MODE | opens a demo deal both sides have accepted: `{ kind?: "tg_channel" \| "tg_username" \| "service", price?, lang?: "en" \| "ru" \| "kk" }` → both tokens and links (`?lang=` when set). `pnpm demo:deal` walks it to the end; `pnpm demo:deal service --open` opens it and stops; `DEMO_LANG=ru` sets `lang` |
| `POST /api/demo/deals/:token/simulate` | DEMO_MODE | `{ step: "payment" \| "transfer" }`. *As built:* `transfer` checks the owner in the same request, so the answer is already `verified`; a deals job sends the release once the deposit has 3 confirmations (about 15 s after the simulated payment) |

**Pages** (Amina): `/d/[token]`: one page, two roles. `/dashboard/deals`: the operator's list, fees and disputes.

**Worker jobs:** *as built,* one deals job runs on every poll (10 s; 3 s in demo mode): escrow poll, settle, owner checks, deadlines and payouts. Retention runs hourly.

| Job | Every | Does |
| --- | --- | --- |
| `deal_poll` | 10 s | `listsinceblock` on the escrow wallet; receipts with `wallet='escrow'` |
| `deal_settle` | after each poll | funded, partial, surplus |
| `deal_verify` | 30 s | owner checks for `awaiting_transfer` deals |
| `deal_deadlines` | 30 s | expiry, auto-accept, refunds |
| `deal_payout` | 10 s | sends, opid → txid, confirmations, DMs |
| `retention` | daily | F-DEAL-18 |

## 10. Wallet setup

Two zecd containers keep the hot key away from the watcher:

- `zecd-watch`: the watch-only wallet from the creator's UFVK, for passes. It is unchanged ([architecture.md §8.1](architecture.md)).
- `zecd-escrow`: a **spending** wallet created by zecd itself (`zecd --datadir /data --testnet --server zecrocks init`). Its seed is written down offline by Tair and never stored in the repo, `.env` or chat. It has RPC on the compose network only, and a separate `ESCROW_ZECD_*` env.

zecd supports one spending wallet next to watch-only wallets in a single daemon, so one container would also work. We use two because the separation is easier to explain to judges.

**Smoke test, added to the first hour:**
1. Fund the escrow wallet's index 1001 from the faucet.
2. Wait until it is spendable.
3. `z_sendmany` 0.01 TAZ to the second Zingo wallet with a memo.
4. Get a txid from `z_getoperationresult`.
5. Check that Zingo shows the memo.

If this doesn't work by **Sat 20:00**, deals switch to DEMO_MODE payouts, clearly labelled. Funding stays real.

## 11. Security and privacy

| Party | Sees | Never sees |
| --- | --- | --- |
| The chain | a shielded transaction and its fee | who, how much, memo |
| Kepil server (the escrow operator) | terms, amounts, both Telegram IDs while the deal is open plus the retention period, the payout and refund addresses, the txids | either side's balance, other transactions or wallet history |
| The buyer | the seller's Telegram account (they negotiate there) and the deal address | the seller's payout address |
| The seller | the buyer's Telegram account | the buyer's wallet and refund address |
| Telegram | the chat with the bot (not end-to-end encrypted): the terms with price and fee, the payout and refund addresses each side types, and the payout or refund txid | which wallet paid into the deal |
| The AI (Overpay) | the free-text description and the terms; for disputes (P1), the two versions and the timeline | Telegram IDs, addresses, txids |

**Rules:**
- The escrow seed exists only in zecd's volume and on Tair's offline note.
- Payouts happen only through §7 rule 5, never from an HTTP handler.
- The payout address can't change after acceptance.
- Per-deal and total caps apply.
- Every state change goes to `events`.
- The operator's dispute buttons need `ADMIN_TOKEN`.
- Rate-limit `/deal` to 5 per user per hour.

## 12. AI in deals (Overpay; details in [ai-and-tax.md §9](ai-and-tax.md))

- **Terms card (P0).** Free text becomes `{kind, asset_ref, what, price_zec, deliver_by, acceptance, missing[]}`. The price must equal a number the user typed. If one is missing, the AI asks instead of guessing. Cost is about $0.002 a deal (*as built:* two live calls cost 0.45 ¢ and 0.34 ¢, [../api-examples/overpay-live-runs.json](../api-examples/overpay-live-runs.json)).
- **Dispute summary (P1).** A neutral summary of both versions against the timeline, with no verdict.
- **Economics for the Overpay judges.** A 100 000 ₸ channel is about 0.32 ZEC at 316 073 ₸/ZEC (CoinGecko, 15:03 Dec 19). Its 1% fee is about 1 000 ₸ (≈ $2.15). The AI costs about $0.004 a deal, under 0.2% of the fee.

## 13. Tests

- **Unit:**
  - fee and rounding;
  - the state machine, every transition in §6;
  - payout idempotency, including a crash between the insert and the send;
  - the solvency check;
  - owner-check logic against recorded `getChatAdministrators` JSON;
  - the AI terms validator (the price must appear in the input).
- **Integration:** fake zecd with `z_sendmany`, `z_getoperationstatus` and `z_getoperationresult`. Fund, then verify, then release; and fund, then deadline, then refund.
- **Manual on testnet:** S6 and S7 with two Telegram accounts and two Zingo wallets.
  - Check today which account can use Telegram's "Transfer ownership". Telegram asks for two-step verification and may impose a waiting period (**UNVERIFIED**). The demo seller should be an account that has had 2FA on for a long time.
