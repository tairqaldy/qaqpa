# How to check Qaqpa's claims

This page is for a judge who wants to check what the README says about Zcash, and for a creator's accountant who wants to check Esep's numbers. Each check says what it proves and what it does not.

## 1. What we claim

1. Every payment Qaqpa received or sent on the live testnet on 19 Dec 2026, up to the moment we took our wallet listings (block 4,762,986 for the watch-only wallet, 4,762,987 for the escrow), was fully shielded: a version 6 transaction with an Ironwood bundle, no transparent inputs or outputs. Anything on-chain after those blocks is not covered.
2. Pass 1001 was paid with 0.00641309 TAZ, and Kepil deal №1 was funded with 0.02 TAZ and paid the seller 0.0198 TAZ.
3. The money in the creator's Esep ledger for a month is the money the creator's watch-only wallet received that month.

## 2. The transactions

Ten transactions, all on Zcash testnet: seven on 19 Dec 2026, the Esep-for-hire payment (made on 19 Dec, listed on 20 Dec), and Kepil deal №2's funding and refund on 20 Dec. The table with what each one was, its block and both explorers' JSON is in [api-examples/ironwood/](api-examples/ironwood/README.md). The six named in [zcash.md](zcash.md), three of them also in the README:

| Tx | What | zcashexplorer | CipherScan |
| --- | --- | --- | --- |
| `67a41354…79ae30` | Pass 1001 paid | [page](https://testnet.zcashexplorer.app/transactions/67a413540168fa384dc09073f2b585045855fbeb20a7bce9c5d2e5e36c79ae30) | [page](https://testnet.cipherscan.app/tx/67a413540168fa384dc09073f2b585045855fbeb20a7bce9c5d2e5e36c79ae30) |
| `7224b5db…577850` | Escrow smoke payout | [page](https://testnet.zcashexplorer.app/transactions/7224b5db94bb1da0b4ff1060d150689a4b2ec73b0197a25dbc2a3698c9577850) | [page](https://testnet.cipherscan.app/tx/7224b5db94bb1da0b4ff1060d150689a4b2ec73b0197a25dbc2a3698c9577850) |
| `553a3862…234c8c` | 0.01 TAZ to escrow index 900 | [page](https://testnet.zcashexplorer.app/transactions/553a3862011205d1200b3151fe507df597b45b4c5a901686b8c044c3d9234c8c) | [page](https://testnet.cipherscan.app/tx/553a3862011205d1200b3151fe507df597b45b4c5a901686b8c044c3d9234c8c) |
| `a7c20ebe…47430f` | Escrow payout of 0.045 TAZ | [page](https://testnet.zcashexplorer.app/transactions/a7c20ebe8a43ace051fdf7c4438a34f0e1bc7f5429b00b86083920843847430f) | [page](https://testnet.cipherscan.app/tx/a7c20ebe8a43ace051fdf7c4438a34f0e1bc7f5429b00b86083920843847430f) |
| `60c1e1c2…2a3ae3` | Kepil deal №1 funded | [page](https://testnet.zcashexplorer.app/transactions/60c1e1c2c226057c02635c5e43636c84f2346cb2e0205b3de652f4a3952a3ae3) | [page](https://testnet.cipherscan.app/tx/60c1e1c2c226057c02635c5e43636c84f2346cb2e0205b3de652f4a3952a3ae3) |
| `e06a17d9…481483` | Kepil deal №1 paid out | [page](https://testnet.zcashexplorer.app/transactions/e06a17d994250c6aed7d88694ef6a1628a8dd0cba65078877002fa1bb0481483) | [page](https://testnet.cipherscan.app/tx/e06a17d994250c6aed7d88694ef6a1628a8dd0cba65078877002fa1bb0481483) |

The seventh, `3c2bb4ab…af8690`, funded the escrow wallet for the smoke tests. The eighth, `4a96510e…297869`, is the 0.001 TAZ payment for Esep-for-hire order №1 (block 4,763,223); it is in the evidence README and the explorer JSON, but not in our two wallet listings, which were taken earlier. The ninth and tenth are Kepil deal №2 on 20 Dec: `1698c6d4…9abc06` funded it with 0.01 TAZ (block 4,765,715) and `a5b5bb6c…39fc8c` refunded 0.0099 TAZ to the buyer after a dispute (block 4,765,728).

## 3. Check claim 1 without running our code

Open a committed file, for example [`67a41354…json`](api-examples/ironwood/67a413540168fa384dc09073f2b585045855fbeb20a7bce9c5d2e5e36c79ae30.json). It is the explorer's `getrawtransaction <txid> 1` as fetched on 19 Dec. Look for `"version": 6`, `"vin": []`, `"vout": []`, an `"ironwood"` object with 2 `actions` and `"valueBalanceZat": 10000` (the fee), and empty `orchard.actions`, `vShieldedSpend`, `vShieldedOutput` and `vjoinsplit`.

Or ask the explorers now:

```bash
T=67a413540168fa384dc09073f2b585045855fbeb20a7bce9c5d2e5e36c79ae30
curl -s -A 'Mozilla/5.0' https://testnet.zcashexplorer.app/transactions/$T/raw   # curl's own user agent gets 403
curl -s https://api.testnet.cipherscan.app/api/tx/$T                            # version, ironwoodActions, inputs, outputs, feeZat
```

## 4. Check claim 1 with the script

[`scripts/verify.ts`](../scripts/verify.ts) takes every txid in the README, `docs/zcash.md` and [`api-examples/ironwood/README.md`](api-examples/ironwood/README.md), which together name all ten (or the ones you give it), asks both explorers, and checks version 6, no transparent inputs or outputs, not coinbase, and an Ironwood bundle with at least one action. Every explorer that answers must pass, and when both answer they must agree; an explorer that does not answer is named under the table, and the transaction fails only if neither answers. It needs Node 22 and the repo's `tsx`, nothing else, and it only reads.

```bash
pnpm install                                   # once, for tsx
node --import tsx scripts/verify.ts            # all ten txids, named in README.md, docs/zcash.md and the evidence README
node --import tsx scripts/verify.ts <txid> ... # only these
node --import tsx scripts/verify.ts --files    # the committed JSON instead of the network
```

Output on 20 Dec 2026, 16:39 Astana (no zecd set, both explorers live):

```
Checking 10 transaction(s) on Zcash testnet from api.testnet.cipherscan.app and testnet.zcashexplorer.app, 2026-12-20T11:39:43.577Z
Rule: tx version 6, no transparent inputs or outputs, an Ironwood bundle; every source that answers must pass and agree.

txid                 source                    ver  t-in  t-out  shielded actions  fee zat  height   result
67a413540168…79ae30  cipherscan+zcashexplorer  6    0     0      ironwood 2        10000    4762404  ok
60c1e1c2c226…2a3ae3  cipherscan+zcashexplorer  6    0     0      ironwood 2        10000    4762462  ok
e06a17d99425…481483  cipherscan+zcashexplorer  6    0     0      ironwood 2        10000    4762522  ok
4a96510e937c…297869  cipherscan+zcashexplorer  6    0     0      ironwood 2        10000    4763223  ok
7224b5db94bb…577850  cipherscan+zcashexplorer  6    0     0      ironwood 2        10000    4762418  ok
553a38620112…234c8c  cipherscan+zcashexplorer  6    0     0      ironwood 2        10000    4762422  ok
a7c20ebe8a43…47430f  cipherscan+zcashexplorer  6    0     0      ironwood 2        10000    4762435  ok
3c2bb4ab6cba…af8690  cipherscan+zcashexplorer  6    0     0      ironwood 2        10000    4762406  ok
1698c6d44800…9abc06  cipherscan+zcashexplorer  6    0     0      ironwood 2        10000    4765715  ok
a5b5bb6cbdd8…39fc8c  cipherscan+zcashexplorer  6    0     0      ironwood 2        10000    4765728  ok

10 of 10 transactions pass.
```

Exit code 0 means every check passed, 1 that one failed (the reasons are printed under the table), 2 a usage error. `--any-pool` accepts an Orchard or Sapling bundle in place of Ironwood; `--source cipherscan` or `--source zcashexplorer` asks only one explorer.

## 5. Claims 2 and 3: you need a viewing key

A shielded transaction hides its amount, receiver and memo, so no explorer can show that `67a41354…` paid 0.00641309 TAZ to pass 1001. Two things can:

- **Our wallets' records.** [`zecd-watch-receive.json`](api-examples/ironwood/zecd-watch-receive.json) and [`zecd-escrow.json`](api-examples/ironwood/zecd-escrow.json) are `listsinceblock` from our two zecd wallets, with addresses shortened. They give each txid its amount and `"pool": "ironwood"`. They are our output, so a judge has to trust them.
- **The viewing key.** Whoever holds the creator's unified full viewing key (UFVK) sees the same records from the chain itself. That is how an accountant checks, below.

With the watch-only zecd running and its settings in the environment, the script also asks each zecd for the pool it recorded (`gettransaction`), and with `--month` rebuilds the month's received total from the watch-only wallet and compares it with the ledger:

```bash
curl -s -H "authorization: Bearer $ADMIN_TOKEN" 'http://127.0.0.1:3101/api/admin/summary?month=2026-12' > summary.json
node --env-file=.env --import tsx scripts/verify.ts --month 2026-12 --summary summary.json
# or: --month 2026-12 --ledger-zat <revenue.zat>   (or --ledger-zec <revenue.zec>)
```

`--month` works on the pnpm setup, where zecd's RPC is on 127.0.0.1 ([deploy.md](deploy.md), section 1). Under Docker Compose the RPC stays on the compose network and the server image has no `scripts/`, so run the script from a checkout on a machine that can reach a zecd RPC. If `--summary` and `--month` name different months, the script stops with a usage error.

It reads `ZECD_URL`, `ZECD_RPC_USER`, `ZECD_RPC_PASSWORD` and the `ESCROW_` versions, calls only `gettransaction` and `listsinceblock`, and prints no address, memo or key. The rebuilt total counts every `receive` with at least 1 confirmation whose block time falls in the month in Almaty time (UTC+5), the rule [`ledger.ts`](../packages/core/src/ledger.ts) uses for the ledger's `revenue`. Revenue is every receipt to the account, passes and other income such as a Kepil payout to the creator, so the wallet total includes those too: our recorded December listing has the 0.00641309 TAZ pass and the 0.0198 TAZ payout from Kepil deal №1, 2,621,309 zat in all. Kepil fees (`dealFees`) stay in the escrow wallet, so neither side counts them. A mismatch exits with 1. The known innocent reasons are printed with it: receipts from before the current database (the ledger leaves them out), a receipt still waiting for its tenge rate, a payment near midnight that the ledger dated by when the server saw it mined because zecd gave no block time (the script uses block time), or a payment the server has not polled yet.

## 6. Handing an accountant the viewing key

**What to give.** The UFVK (`uviewtest1…` on testnet, `uview1…` on mainnet) and its birthday height, of the wallet account the channel is paid into. It is the same key the creator loaded into Qaqpa's watch-only zecd ([deploy.md](deploy.md), section 3). Pass it the way you would pass a bank statement: in person or in an end-to-end encrypted message, never in a group chat or an email thread.

**What the accountant does.**

1. Starts a watch-only zecd from the key: the `init --ufvk "$ZECD_UFVK" --birthday "$ZECD_BIRTHDAY"` and `docker run` lines for `zecd-watch` in [deploy.md](deploy.md), section 3, on their own machine. It syncs from the public testnet lightwalletd and cannot spend.
2. Takes from the creator the month's Esep report and the ledger CSV (`/dashboard/ledger`, "Export CSV"): date, source, plan, ZEC and tenge per payment, and the summary JSON above.
3. Runs `node --import tsx scripts/verify.ts --month <YYYY-MM> --summary summary.json` from a checkout of this repo, with `ZECD_URL=http://127.0.0.1:18232/`, `ZECD_RPC_USER` and `ZECD_RPC_PASSWORD` set to their own zecd's RPC address, user and password. A match means the ledger's ZEC total is exactly what reached the creator's account that month. To check row by row, they match the CSV's ZEC amounts and dates against their wallet's `listsinceblock`; rows with source `deal_fee` are Kepil fees held in the escrow wallet and will not be there.

**What the key shows.** For that account, from its birthday on and for as long as the account is used: every incoming payment with its amount, time, memo and the diversified address it reached (so the pass number), every outgoing payment the account makes with recipient, amount and memo, and the balance. A UFVK from a normal wallet also carries the account's Sapling and transparent viewing keys, so it shows that activity too.

**What it does not show.** It cannot spend. It does not show who paid: an Orchard or Ironwood note does not carry the sender's address, so the accountant sees "1 pass, 0.00641309 TAZ, memo Pass 1001", not a person or a wallet. It shows nothing of Telegram, of which subscriber holds which pass (that link is only in the Qaqpa server's database), or of other accounts in the same wallet. It shows nothing of the Kepil escrow wallet, which has its own keys, except a payout the escrow sends to this account.

**Limits.**

- A viewing key cannot be taken back. The accountant keeps seeing that account's payments, future ones included. Give it only for an account used for this channel alone (deploy.md says the same). Ending that means moving the channel to a new wallet account; Qaqpa has no tested procedure for switching a running server to a new key.
- The script compares ZEC, not tenge. The tenge values come from the National Bank and price rates Qaqpa stored per payment; the accountant checks those rates separately.
- An incoming-only key (a unified incoming viewing key, ZIP-316) would hide the account's outgoing payments. We have not checked whether zecd or a testnet wallet can import one.

## 7. What these checks do not prove

- The explorers are third parties, and the script trusts their JSON: it does not check proofs or signatures. Two independent explorers agreeing lowers that trust; a full node's `getrawtransaction <txid> 1` removes it.
- The committed JSON is a snapshot fetched on 19 Dec 2026 at 17:07 UTC. Its `confirmations` were the count at that moment.
- That a transaction is shielded says nothing about who sent it or why; the wallet records and the viewing key link it to a pass or deal.
- The `--month` and `gettransaction` parts need a running zecd with its RPC password, so a judge without our keys cannot run them. [`verify-script.test.ts`](../apps/server/test/verify-script.test.ts) runs them against a fake zecd that replays our recorded watch-only listing; its `gettransaction` answer is shaped after zecd 0.11.0-rc1's source, which puts `pool` in each `details` entry. Neither part has been run against our live zecd yet. If a zecd leaves `pool` out, the column says "no pool field" and the check relies on the explorers.
- Testnet only: the script asks testnet explorers.
