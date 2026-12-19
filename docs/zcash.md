# How Qaqpa uses Zcash

Qaqpa takes every payment as a shielded payment to an Orchard receiver on Zcash testnet, which since NU6.3 lands in the Ironwood pool (section 8), and never touches a transparent address. This page lists exactly what it asks of Zcash and why. The network is set by `NETWORK=testnet`; test coins have no value.

## 1. One address per pass, from a viewing key

The creator gives a unified full viewing key (UFVK, [ZIP-316](https://zips.z.cash/zip-0316)) from a wallet account used only for this channel. zecd is initialised with it in watch-only mode, so the server can see incoming payments and cannot spend them. The Qaqpa server itself never reads the UFVK: it goes into zecd once, at `init` ([deploy.md](deploy.md), section 3).

For each new pass the server calls zecd:

```
z_getaddressforaccount [0, ["orchard"], <index>]
```

The index is fixed per pass: the next free number above `ADDRESS_INDEX_OFFSET` (1000), so the first pass is 1001. If a new database finds history in the wallet (a payment at any index, or a sent note), an earlier database used it: the next index is 1,001 above the highest paid one, or above `ADDRESS_INDEX_OFFSET` if none was paid there, and that floor is kept in `kv`. A wallet with no history starts at 1001 again, so after a reset on such a wallet raise `ADDRESS_INDEX_OFFSET` above the old database's last pass number ([deploy.md](deploy.md), section 5). That number is also the pass number the subscriber sees. The server never calls `getnewaddress`, because an unpredictable index would break the match between a payment and its pass. Deals use the same call on the separate escrow wallet, with their own index sequence.

## 2. Two zecd instances

| Instance | Holds | Used for |
| --- | --- | --- |
| `zecd-watch` | The creator's UFVK only | Passes: show incoming payments. Cannot spend |
| `zecd-escrow` | A spending wallet for testnet | Kepil: receive deal payments, pay out with `z_sendmany` |

Both run the image `ghcr.io/zecrocks/zecd:0.11.0-rc1` as light clients that read blocks from the public testnet lightwalletd (`testnet.zec.rocks`), so no full node is needed. They speak Bitcoin Core style JSON-RPC: on the compose network only in `infra/docker-compose.chain.yml`, or on `127.0.0.1` only in the pnpm setup we run live ([deploy.md](deploy.md)). The pass side being watch-only is the privacy and safety point: the creator's funds never pass through Qaqpa, and a stolen server cannot move them. The escrow wallet is custodial by nature, which is why it is testnet only and capped per deal: `loadConfig` refuses to start with `NETWORK=mainnet` and `ESCROW_ENABLED=1`.

Payouts call `z_sendmany` with the `FullPrivacy` policy, so a payout is shielded to shielded. zecd rejects client-set fees, so the fee follows [ZIP-317](https://zips.z.cash/zip-0317) automatically; Qaqpa subtracts an estimate when it sizes a refund. A payout or refund address must be a unified address with an Orchard receiver: with a real zecd the server decodes the address (ZIP-316) and checks its receiver list; demo mode with the in-memory wallet skips this.

## 3. Payment links: ZIP-321 with a base64url memo

The API returns a [ZIP-321](https://zips.z.cash/zip-0321) link for every pass quote (`quote.uri`, and `remaining.uri` after an underpayment) and for the buyer's side of a deal (`payTo.uri`), built in `packages/core/src/zip321.ts`:

```
zcash:<address>?amount=0.00632762&memo=UGFzcyAxMDAx
```

The memo is the text `Pass 1001` (deals: `Kepil 7`), base64url encoded as ZIP-321 requires, and at most 512 bytes ([ZIP-302](https://zips.z.cash/zip-0302) memo field). The web app shows this link as a QR code with an "Open in wallet" button, on the pass page (`/p/<token>`) and on the buyer's deal page (`/d/<token>`). The bot's "Pay right here" message shows the exact amount and the address with copy buttons, which also works when a `zcash:` link does not open from Telegram.

## 4. Matching by diversifier index, not by memo

zecd reports each received output with the diversifier index of the address it arrived at. Qaqpa matches the payment to the pass or deal whose index equals it. The memo in the payment link is a convenience for the payer and is never used for matching. The reasons:

- Some wallets drop or truncate the memo when they open a payment link; the address always survives.
- A memo is chosen by the sender and can be wrong or forged. An address is chosen by the server, one per pass, so an output at index 1001 can only belong to pass 1001.
- Two payers can never be confused, and a payer cannot top up someone else's pass by typing their memo.

The server stores the memo zecd reports with every receipt, but does not show it in the ledger, the CSV export or the dashboard, and does not send it to the AI. A payment to an index with no pass is kept as "other income" in the ledger. The one place Qaqpa reads a memo is its own outgoing payouts. A payout memo names the deal and ends with a tag, six hex characters made once per database (`Kepil 7 release #a1b2c3`, `Kepil 7 refund #a1b2c3`, a surplus `Kepil 7 surplus #a1b2c3`). Before and after a send the server looks for a sent note with the payout's memo, so a lost operation id cannot lead to a second send. The note counts only if it also pays the payout's address (or one of its receivers) and amount, where zecd lists them; a note with the memo that pays someone else marks the payout `failed` for the operator ([security.md](security.md), "One payout per deal").

## 5. Confirmations

| Confirmations | Pass | Deal |
| --- | --- | --- |
| 0 (mempool) | "Seen". Access is not granted | "Payment seen" |
| 1 | Active: the bot approves the join request | Funded: Kepil holds the money |
| 10 | n/a | Escrow may spend: payout or refund. This follows the wallet default in [ZIP-315](https://zips.z.cash/zip-0315) |

The 10-confirmation wait is `ESCROW_SPEND_CONFS`. It stays at 10 on any real zecd, testnet included, because zecd itself will not spend money received from another wallet earlier (section 8). Only demo mode with the in-memory wallet lowers it to 3, and the unit tests use 1. While a deal waits, its page data says how many blocks are left (`spendableInBlocks`).

`listsinceblock` is called with a target of 3 confirmations: it returns a transaction until it has 3, and then the cursor moves past it. Escrow receipts must reach 10, so after that the server asks `gettransaction` for the count of receipts whose deal still waits for its payout, up to 20 per poll, oldest first, until they get there (`refreshDeepConfirmations` in `packages/core/src/receipts.ts`). A receipt that `gettransaction` reports at 0, −1 or not at all is logged once and asked again when that answer is an hour old. We found this on the live testnet on 19 Dec, when a Kepil deposit stayed at 4 confirmations and its payout never left; after the fix the payout went out (section 8).

## 6. Reorgs and dropped transactions

The poller calls `listsinceblock` every `POLL_INTERVAL_SEC` (10 seconds; 3 in demo mode) and stores the confirmation count of every receipt. If zecd reports a negative count, the transaction left the chain:

- A receipt that had not been applied yet (still in the mempool, or mined but not settled) is deleted, and a `receipt.dropped` event is written.
- A receipt that had already been applied keeps its row for the record, gets confirmations −1, which removes it from every sum (the ledger, Esep, a deal's funded amount), and a `receipt.reorged` event is written for the operator.

There is no rollback: access already granted stays, and a pass or deal does not go back to an earlier status. Because a pass activates at 1 confirmation, a reorg of a single block is the realistic risk, and the loss is at most the periods that payment bought.

## 7. Testnet

The default network is testnet. Coins come from the Valar faucet (`https://faucet.testnet.valargroup.dev`), testnet wallets include Zingo, Zkool and Vizor's testnet build (Zodl, formerly Zashi, is a mainnet wallet), and zecd reads blocks from a testnet lightwalletd. Addresses start with `utest1`. Every tenge figure on testnet carries the note that it is valued at the mainnet price for illustration.

## 8. What we checked on the live testnet (19 Dec 2026)

Four zecd 0.11.0-rc1 wallets ran in Docker against `testnet.zec.rocks`: a creator wallet, a watch-only wallet made from the creator's UFVK, the Kepil escrow and a test payer. Checked against the live daemons:

- The watch-only wallet derives the same address at index 1001 as the creator's own wallet, so the UFVK import is right.
- Index 0 cannot be used for an Orchard-only address (error -4, the index already exists with other receiver types). Pass and deal addresses start at 1001, and the escrow sends from index 1.
- `z_sendmany [from, amounts, minconf, null, "FullPrivacy"]` returns an operation id; an explicit fee is refused (-8); a hex memo is accepted. `z_getoperationstatus` returns `result.txid` on success, `error.code/message` on failure and `[]` for an unknown id.
- A real payment: 0.00641309 TAZ to pass 1001 (tx `67a413540168fa384dc09073f2b585045855fbeb20a7bce9c5d2e5e36c79ae30`). `listsinceblock` on the watch-only wallet reported it with `diversifier_index: 1001`, `memoStr: "Pass 1001"` and `vout`, and Qaqpa activated the pass about 12 seconds after the send. That was one run with a quick block: we measured 84 testnet blocks in 2,206 s on 19 Dec, about 26 s each.
- `gettransaction` on an unknown txid fails with -5, which Qaqpa treats as "not ours".
- A payout from the escrow through Qaqpa's own client (`apps/server/scripts/escrow-smoke.ts`): 0.01 TAZ back to the test payer, tx `7224b5db94bb1da0b4ff1060d150689a4b2ec73b0197a25dbc2a3698c9577850`. Sending from the index-1 address spends the whole account; the operation finished in about 1 second; `listsinceblock` lists our own outgoing note with its memo, so the fallback that finds a payout by memo after a lost operation id works.
- Payouts spend notes from any address of the escrow account, not only from the send-from address: 0.01 TAZ was sent to the escrow's address at index 900 (tx `553a3862011205d1200b3151fe507df597b45b4c5a901686b8c044c3d9234c8c`), and a 0.045 TAZ payout, more than the other notes held, went through (tx `a7c20ebe8a43ace051fdf7c4438a34f0e1bc7f5429b00b86083920843847430f`). Deal addresses (index 1001 and up) are therefore spendable.
- zecd will not spend money received from another wallet before 10 confirmations, whatever `minconf` says: at 1 and 2 confirmations the send failed with "Insufficient funds: 0 zatoshis spendable", at 10 it went through. `getbalance` reports exactly this spendable amount. Qaqpa therefore keeps `ESCROW_SPEND_CONFS` at 10 and treats that error as "not yet" and retries, not as a failed payout.
- **Kepil deal №1**, a 0.02 TAZ service deal run through Qaqpa: the buyer funded the deal address (tx `60c1e1c2c226057c02635c5e43636c84f2346cb2e0205b3de652f4a3952a3ae3`); the deposit stopped counting at 4 confirmations because `listsinceblock` no longer returned it, which led to the `gettransaction` fix in section 5; then, after 10 confirmations, Kepil paid the seller 0.0198 TAZ (tx `e06a17d994250c6aed7d88694ef6a1628a8dd0cba65078877002fa1bb0481483`). The 1% fee stays in the escrow wallet. The seller side ran in the bot; the buyer side ran through the HTTP API with a second testnet wallet, before the single-use invite existed.
- **Ironwood pool, checked on 19 Dec.** The six transactions above and the 0.05 TAZ that funded the escrow for the smoke tests (`3c2bb4ab…af8690`) are version 6 transactions with an Ironwood bundle of 2 actions, no transparent inputs or outputs, no Orchard, Sapling or Sprout parts, and a 10,000 zat fee, on two explorers ([testnet.zcashexplorer.app](https://testnet.zcashexplorer.app) and [CipherScan](https://testnet.cipherscan.app)). zecd's `listsinceblock` on the watch-only and escrow wallets lists every receive and send with `pool: "ironwood"`. The explorer JSON and the zecd listings are in [api-examples/ironwood](api-examples/ironwood/README.md); [verify.md](verify.md) shows how to check them, and `node --import tsx scripts/verify.ts` does it in one command.

## Specifications used

| ZIP | Used for |
| --- | --- |
| [ZIP-316](https://zips.z.cash/zip-0316) | Unified addresses and viewing keys: the UFVK, per-pass Orchard addresses, and the Orchard-receiver check on payout addresses |
| [ZIP-321](https://zips.z.cash/zip-0321) | Payment request links |
| [ZIP-302](https://zips.z.cash/zip-0302) | Memo field format and the 512-byte limit |
| [ZIP-317](https://zips.z.cash/zip-0317) | Transaction fees, set by zecd on payouts |
| [ZIP-315](https://zips.z.cash/zip-0315) | Wallet confirmation policy behind the 10-confirmation spend rule |
