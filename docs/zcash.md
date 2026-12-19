# How Qaqpa uses Zcash

Qaqpa takes every payment as a shielded Orchard payment on Zcash testnet and never touches a transparent address. This page lists exactly what it asks of Zcash and why. The network is set by `NETWORK=testnet`; test coins have no value.

## 1. One address per pass, from a viewing key

The creator gives the server a unified full viewing key (UFVK, [ZIP-316](https://zips.z.cash/zip-0316)) from a wallet account used only for this channel. zecd is initialised with it in watch-only mode, so the server can see incoming payments and cannot spend them.

For each new pass the server calls zecd:

```
z_getaddressforaccount [0, ["orchard"], <index>]
```

The index is fixed per pass: the next free number above `ADDRESS_INDEX_OFFSET` (1000), so the first pass is 1001. That number is also the pass number the subscriber sees. The server never calls `getnewaddress`, because an unpredictable index would break the match between a payment and its pass. Deals use the same call on the separate escrow wallet, with their own index sequence.

## 2. Two zecd instances

| Instance | Holds | Used for |
| --- | --- | --- |
| `zecd-watch` | The creator's UFVK only | Passes: show incoming payments. Cannot spend |
| `zecd-escrow` | A spending wallet for testnet | Kepil: receive deal payments, pay out with `z_sendmany` |

Both run the image `ghcr.io/zecrocks/zecd:0.11.0-rc1` and speak Bitcoin Core style JSON-RPC on the compose network only (see `infra/docker-compose.yml`, profile `chain`). The pass side being watch-only is the privacy and safety point: the creator's funds never pass through Qaqpa, and a stolen server cannot move them. The escrow wallet is custodial by nature, which is why it is testnet only and capped per deal.

Payouts call `z_sendmany` with the `FullPrivacy` policy, so a payout is shielded to shielded. zecd rejects client-set fees, so the fee follows [ZIP-317](https://zips.z.cash/zip-0317) automatically; Qaqpa subtracts an estimate when it sizes a refund.

## 3. Payment links: ZIP-321 with a base64url memo

The pass page and the deal page show a [ZIP-321](https://zips.z.cash/zip-0321) link, built in `packages/core/src/zip321.ts`:

```
zcash:<address>?amount=0.00632762&memo=UGFzcyAxMDAx
```

The memo is the text `Pass 1001` (deals: `Kepil 7`), base64url encoded as ZIP-321 requires, and at most 512 bytes ([ZIP-302](https://zips.z.cash/zip-0302) memo field). A `zcash:` link does not always open from Telegram's in-app browser, so the page also shows the address and amount as copy fields next to the QR code.

## 4. Matching by diversifier index, not by memo

zecd reports each received output with the diversifier index of the address it arrived at. Qaqpa matches the payment to the pass or deal whose index equals it. A memo is shown to the payer but never used for matching. The reasons:

- Some wallets drop or truncate the memo when they open a payment link; the address always survives.
- A memo is chosen by the sender and can be wrong or forged. An address is chosen by the server, one per pass, so an output at index 1001 can only belong to pass 1001.
- Two payers can never be confused, and a payer cannot top up someone else's pass by typing their memo.

A payment to an index with no pass is kept as "other income" in the ledger. Its memo is not read unless the creator opts in.

## 5. Confirmations

| Confirmations | Pass | Deal |
| --- | --- | --- |
| 0 (mempool) | "Seen". Access is not granted | "Payment seen" |
| 1 | Active: the bot approves the join request | Funded: Kepil holds the money |
| 10 | n/a | Escrow may spend: payout or refund. This follows the wallet default in [ZIP-315](https://zips.z.cash/zip-0315) |

The 10-confirmation wait is `ESCROW_SPEND_CONFS`. On testnet demos it is lowered (1, or at most 3 in demo mode) and the page says "held, can be paid out in about N blocks" while it waits.

## 6. Reorgs and dropped transactions

The poller calls `listsinceblock` every 10 seconds and stores the confirmation count of every receipt. If zecd reports a negative count for a receipt, the transaction left the chain. Qaqpa then sets its confirmations to -1, which removes it from every sum, records a `receipt.reorged` event if it had already been applied, and keeps the row for the audit trail. A mempool transaction that expires is handled the same way. A deal or pass that was funded only by that receipt falls back to its earlier state. Because a pass activates at 1 confirmation, a reorg of a single block is the realistic risk, and the effect is limited to one period of access.

## 7. Testnet

The default network is testnet. Coins come from the Valar faucet (`https://faucet.testnet.valargroup.dev`), wallets are Zingo or Zodl on testnet, and zecd reads blocks from a testnet lightwalletd. Addresses start with `utest1`. Every tenge figure on testnet carries the note that it is valued at the mainnet price for illustration.

## 8. What we checked on the live testnet (19 Dec 2026)

Four zecd 0.11.0-rc1 wallets ran in Docker against `testnet.zec.rocks`: a creator wallet, a watch-only wallet made from the creator's UFVK, the Kepil escrow and a test payer. Checked against the live daemons:

- The watch-only wallet derives the same address at index 1001 as the creator's own wallet, so the UFVK import is right.
- Index 0 cannot be used for an Orchard-only address (error -4, the index already exists with other receiver types). Pass and deal addresses start at 1001, and the escrow sends from index 1.
- `z_sendmany [from, amounts, minconf, null, "FullPrivacy"]` returns an operation id; an explicit fee is refused (-8); a hex memo is accepted. `z_getoperationstatus` returns `result.txid` on success, `error.code/message` on failure and `[]` for an unknown id.
- A real payment: 0.00641309 TAZ to pass 1001 (tx `67a413540168fa384dc09073f2b585045855fbeb20a7bce9c5d2e5e36c79ae30`). `listsinceblock` on the watch-only wallet reported it with `diversifier_index: 1001`, `memoStr: "Pass 1001"`, `vout` and `pool: "ironwood"`, and Qaqpa activated the pass about 12 seconds after the send.
- `gettransaction` on an unknown txid fails with -5, which Qaqpa treats as "not ours".

- A payout from the escrow through Qaqpa's own client (`apps/server/scripts/escrow-smoke.ts`): 0.01 TAZ back to the test payer, tx `7224b5db94bb1da0b4ff1060d150689a4b2ec73b0197a25dbc2a3698c9577850`. Sending from the index-1 address spends the whole account; the operation finished in about 1 second; `listsinceblock` lists our own outgoing note with its memo, so the fallback that finds a payout by memo after a lost operation id works.
- Payouts spend notes from any address of the escrow account, not only from the send-from address: 0.01 TAZ was sent to the escrow's address at index 900 (tx `553a3862011205d1200b3151fe507df597b45b4c5a901686b8c044c3d9234c8c`), and a 0.045 TAZ payout, more than the other notes held, went through (tx `a7c20ebe8a43ace051fdf7c4438a34f0e1bc7f5429b00b86083920843847430f`). Deal addresses (index 1001 and up) are therefore spendable.
- zecd will not spend money received from another wallet before 10 confirmations, whatever `minconf` says: at 1 and 2 confirmations the send failed with "Insufficient funds: 0 zatoshis spendable", at 10 it went through. `getbalance` reports exactly this spendable amount. Qaqpa therefore keeps `ESCROW_SPEND_CONFS` at 10 and treats that error as "not yet" and retries, not as a failed payout.

## Specifications used

| ZIP | Used for |
| --- | --- |
| [ZIP-316](https://zips.z.cash/zip-0316) | Unified addresses and viewing keys: the UFVK and per-pass Orchard addresses |
| [ZIP-321](https://zips.z.cash/zip-0321) | Payment request links and QR codes |
| [ZIP-302](https://zips.z.cash/zip-0302) | Memo field format and the 512-byte limit |
| [ZIP-317](https://zips.z.cash/zip-0317) | Transaction fees, set by zecd on payouts |
| [ZIP-315](https://zips.z.cash/zip-0315) | Wallet confirmation policy behind the 10-confirmation spend rule |
