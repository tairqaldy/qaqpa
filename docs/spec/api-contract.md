# API contract: the types web, worker and core share

> Planning document written on 19 Dec 2026 before the build; where it differs from the code, the code and README win.

Owner: Tair. **Change only through an issue labelled `contract`, reviewed by Tair**, because Amina's screens, the bot and Tair's core all build against it at the same time. Notes marked *As built* say where the code differs. Real responses from the demo are in [../api-examples](../api-examples).

This is the content of `packages/core/src/dto.ts` in the code repo, plus example responses. Amina builds every screen against these fixtures first (mock first, [plan.md §3](plan.md)), and swaps in the real API when it lands. Endpoints are listed in [architecture.md §7](architecture.md) and [deals.md §9](deals.md).

## 1. Conventions

- **Money travels as strings**, never JS numbers: `zat` and `tiyn` are integer strings (bigint-safe), and `zec` and `kzt` are exact decimal strings (`"0.00632766"`, `"2000.00"`); the UI rounds for display. Format for people with `Intl.NumberFormat('ru-KZ')` in the UI (`2 000 ₸`, `0,00633 ZEC`).
- **Times** are ISO 8601 strings in UTC (`"2026-12-19T11:30:00Z"`). The UI shows Asia/Almaty time.
- **Tokens** go in the URL path only (`/p/<token>`, `/d/<token>`), never in a query string.
- Every response carries `testnet: boolean` and `demo: boolean`, so the UI can show the testnet and demo labels (F-DEMO-1).
- Errors: HTTP status plus `{ "error": { "code": "not_found" | "rate_limited" | "invalid" | "conflict" | "unavailable" | "unauthorized" | "too_large", "message": string } }`. *As built,* the status for each code: `not_found` 404, `rate_limited` 429, `invalid` 400, `conflict` 409, `unavailable` 503, `unauthorized` 401, `too_large` 413 (body over 16 KB). An unexpected error returns 500 with code `unavailable`.

## 2. Types (`packages/core/src/dto.ts`)

```ts
export type Network = "testnet" | "mainnet";

export interface Flags { testnet: boolean; demo: boolean }

export interface ZecAmount { zat: string; zec: string }
export interface KztAmount { tiyn: string; kzt: string }

// ---------- plans and passes
export interface PlanDTO {
  slug: string;
  title: string;
  price: KztAmount;                 // per period
  periodDays: number | null;        // null = lifetime (F-PASS-9)
  graceDays: number;
  maxPeriods: number;               // checkout offers 1..maxPeriods, e.g. [1, 3, 12] (F-PASS-7)
  joinUrl: string | null;           // t.me join-request link made by the bot
}

export interface QuoteDTO extends ZecAmount {
  kzt: string;                      // total for `periods`
  periods: number;
  uri: string;                      // ZIP-321 URI for the QR
  expiresAt: string;                // quote valid 30 min
}

export type PassStatus = "awaiting" | "seen" | "partial" | "active" | "grace" | "expired";

export interface PaymentDTO {
  at: string;
  zec: string;
  kzt: string;
  confirmations: number;            // 0 = seen in mempool
  simulated: boolean;
}

export interface PassDTO extends Flags {
  number: number;                   // short pass number shown to people, e.g. 1042
  status: PassStatus;
  plan: PlanDTO;
  lifetime: boolean;
  expiresAt: string | null;
  address: string;                  // the pass's own shielded address (renewal pays the same one)
  quote: QuoteDTO;
  remaining: (ZecAmount & { uri: string }) | null;   // after an underpayment (F-PASS-5)
  payments: PaymentDTO[];
  telegramUrl: string | null;       // where "Open Telegram" goes once active
  heldByTelegram: boolean;          // as built: a Telegram account holds it, so "Delete my data" works only in the bot (/forget) or the Mini App; POST /api/passes/:token/forget answers 401
}

// ---------- deals (Kepil)
export type DealKind = "tg_channel" | "service" | "tg_username";
export type DealRole = "buyer" | "seller";
export type DealStatus =
  | "offered" | "cancelled" | "awaiting_payment" | "expired" | "funded"   // as built: "funded" is never set
  | "awaiting_transfer" | "in_progress" | "delivered" | "verified" | "disputed"
  | "releasing" | "released" | "refunding" | "refunded";

export interface DealTermsDTO {
  kind: DealKind;
  assetRef: string | null;          // "@demo_channel" for Telegram kinds
  what: string;                     // one line, from the AI terms card, confirmed by both
  deliverBy: string;
  acceptance: "bot_owner_check" | "buyer_confirms" | "bot_username_check";
  lang: "ru" | "en" | "kk";
}

export interface DealAssetDTO {     // pre-check snapshot (F-DEAL-7)
  ref: string;
  title: string;
  members: number | null;
  ownerIsSeller: boolean;
  botIsAdmin: boolean;
}

export type DealEventType =
  | "offered" | "accepted" | "payment_seen" | "funded" | "owner_checked"
  | "delivered" | "buyer_accepted" | "auto_accepted" | "disputed"
  | "release_sent" | "released" | "refund_sent" | "refunded" | "expired" | "cancelled";

export interface DealEventDTO { at: string; type: DealEventType; note?: string; txid?: string }

export interface DealDTO extends Flags {
  id: number;                       // shown as "Kepil #7"
  role: DealRole;                   // who is looking (each side has its own token)
  status: DealStatus;
  terms: DealTermsDTO;
  asset: DealAssetDTO | null;
  price: ZecAmount & { kztInfo: string };   // ₸ for information only
  fee: ZecAmount;
  sellerGets: ZecAmount;            // price − fee
  payTo: { address: string; uri: string; memo: string } | null;  // buyer only, while awaiting_payment
  funded: ZecAmount;
  payBy: string | null;
  acceptBy: string | null;          // service deals after "delivered"
  myAddress: string | null;         // the viewer's own payout (seller) or refund (buyer) address
  payout: { kind: "release" | "refund"; status: "pending" | "sent" | "confirmed" | "failed"; zec: string; txid: string | null } | null;
  timeline: DealEventDTO[];
  spendableInBlocks: number | null; // "held, can be paid out in ~N blocks" (deals.md §7.4)
}

// ---------- creator / operator (Authorization: Bearer ADMIN_TOKEN)
export interface SummaryDTO extends Flags {
  month: string;                    // "2026-12"
  activeMembers: number;
  revenue: ZecAmount & KztAmount;   // passes
  dealFees: ZecAmount & KztAmount;  // Kepil fees
  renewals: number;
  newMembers: number;
  aiSpendCents: number;             // sum of Overpay charged_cents
  aiShareOfRevenuePct: number;      // shown on the "AI spend vs revenue" tile
}

export interface LedgerRowDTO {
  at: string;
  source: "pass" | "deal_fee" | "other";
  plan: string | null;
  passNumber: number | null;
  dealId: number | null;
  zec: string;
  kzt: string;
  rate: { zecUsd: string; usdKzt: string; date: string; stale: boolean };
  confirmations: number;
  simulated: boolean;
  // As built: pass rows: true when the payment renewed a pass that was active or in grace (the "pass.renewed"
  // events SummaryDTO.renewals and Esep count), false for a first payment, a part payment or credit. null for deal
  // fees and other income. Stored per receipt when it is applied (receipts.renewal); rows applied before that are
  // estimated from the events, one row per event, so a pass never shows more renewals than it has events. A renewal
  // near midnight can fall on another day here (the payment's block time) than in SummaryDTO (the event's time).
  renewal: boolean | null;
}

// ---------- operator lists (as built, 20 Dec)
// GET /api/admin/plans: the plans that sell, each with its members now.
export interface AdminPlanDTO extends PlanDTO {
  activeMembers: number;            // passes of this plan active and not past expiry, or in grace (the SummaryDTO rule)
}
// POST /api/admin/plans answers the same shape, activeMembers 0. A paused plan is not listed.

// GET /api/admin/deals: every deal, newest first.
export type AdminPayoutStatus = "none" | "pending" | "sending" | "sent" | "confirmed" | "failed";
export interface AdminPayoutDTO {
  kind: "release" | "refund" | null; // null with "none"
  status: AdminPayoutStatus;
  txid: string | null;               // the payout tx, with "sent" and "confirmed" only
  abandonable: boolean;              // "sent" and unmined 3 h after sending: check the wallet, then abandon_payout
}
export interface AdminDealRowDTO {
  id: number; status: DealStatus; kind: DealKind;
  priceZec: string; feeZec: string; deliverBy: string | null; createdAt: string;
  lateZat: string;                   // money that came after the payout was decided, in zat
  payout: AdminPayoutDTO;
  // the route adds acceptedWithoutTelegram: boolean and the deal's AI cost (terms.ts)
}
// payout.status from deal_payouts (deals.ts runPayouts):
//   none       no payout decided yet: the deal is open, or ended without one (cancelled, expired)
//   pending    decided, not sent yet: deposits not deep enough, wallet notes not spendable, a retry delay,
//              or put back by retry_payout
//   sending    handed to the escrow wallet (claimed, or an operation id), no txid yet
//   sent       the tx is known, not mined yet (the deal is "releasing" or "refunding")
//   confirmed  mined; the deal is "released" or "refunded"
//   failed     stopped for the operator: the tx left the chain, expired or was abandoned, or zecd refused it.
//              txid is null (that tx paid nothing; deal_payouts.error says why). Check the wallet, then retry_payout.

export interface HealthDTO extends Flags {
  network: Network;
  zecd: { ok: boolean; height: number | null; lag: number | null };
  escrow: { ok: boolean; spendableZec: string; openDealsZec: string } | null;
  overpay: { ok: boolean; creditCents: number | null };
}
// As built: this full shape is GET /api/admin/health. The public GET /api/health returns
// { testnet, demo, network, zecd: { ok, height, lag }, escrow: { ok } | null, overpay: { ok },
//   bot: { ok, lastPollSecAgo } | null, jobs: { ok, stale: string[] } | null };
// 503 with the same body when bot.ok or jobs.ok is false (long poll or a job stale). lag: blocks the watch-only wallet's scan is behind the chain tip (null when zecd is down or in demo mode). Examples: docs/api-examples/health.json, admin-health.json.

// The Esep report shape is defined in ai-and-tax.md §5 (EsepReport, validated with zod).
```

## 3. Example responses (copy into `apps/web/mocks/`)

Addresses, links and txids marked `PLACEHOLDER` are examples, not real values.

`GET /api/passes/:token`, waiting for payment:

```json
{
  "testnet": true, "demo": false,
  "number": 1042, "status": "awaiting", "lifetime": false, "expiresAt": null,
  "plan": { "slug": "insider", "title": "Insider KZ", "price": { "tiyn": "200000", "kzt": "2000.00" },
            "periodDays": 30, "graceDays": 2, "maxPeriods": 12, "joinUrl": "https://t.me/+PLACEHOLDER" },
  "address": "utest1PLACEHOLDERpassaddress",
  "quote": { "zat": "632766", "zec": "0.00632766", "kzt": "2000.00", "periods": 1,
             "uri": "zcash:utest1PLACEHOLDERpassaddress?amount=0.00632766&memo=UGFzcyAxMDQy",
             "expiresAt": "2026-12-19T12:00:00Z" },
  "remaining": null, "payments": [], "telegramUrl": null
}
```

The same pass once it is active: `"status": "active"`, `"expiresAt": "2027-01-18T11:31:00Z"`, `"payments": [{ "at": "2026-12-19T11:31:00Z", "zec": "0.00632766", "kzt": "2000.00", "confirmations": 3, "simulated": false }]`, `"telegramUrl": "https://t.me/+PLACEHOLDER"`.

`GET /api/deals/:token` for the **buyer**, waiting for payment:

```json
{
  "testnet": true, "demo": false,
  "id": 7, "role": "buyer", "status": "awaiting_payment",
  "terms": { "kind": "tg_channel", "assetRef": "@demo_channel", "what": "Channel @demo_channel with its username; ownership moves to the buyer",
             "deliverBy": "2026-12-20T15:00:00Z", "acceptance": "bot_owner_check", "lang": "ru" },
  "asset": { "ref": "@demo_channel", "title": "Demo Channel", "members": 1240, "ownerIsSeller": true, "botIsAdmin": true },
  "price": { "zat": "5000000", "zec": "0.05", "kztInfo": "15803.65" },
  "fee": { "zat": "50000", "zec": "0.0005" },
  "sellerGets": { "zat": "4950000", "zec": "0.0495" },
  "payTo": { "address": "utest1PLACEHOLDERdealaddress", "memo": "Kepil 7",
             "uri": "zcash:utest1PLACEHOLDERdealaddress?amount=0.05&memo=S2VwaWwgNw" },
  "funded": { "zat": "0", "zec": "0" },
  "payBy": "2026-12-19T12:30:00Z", "acceptBy": null,
  "myAddress": "utest1PLACEHOLDERbuyerrefund",
  "payout": null, "spendableInBlocks": null,
  "timeline": [
    { "at": "2026-12-19T11:20:00Z", "type": "offered" },
    { "at": "2026-12-19T11:24:00Z", "type": "accepted" }
  ]
}
```

The same deal for the **seller** after release: `"role": "seller"`, `"status": "released"`, `"payTo": null`, `"funded": { "zat": "5000000", "zec": "0.05" }`, `"myAddress": "utest1PLACEHOLDERsellerpayout"`, `"payout": { "kind": "release", "status": "confirmed", "zec": "0.0495", "txid": "PLACEHOLDERtxid" }`, and the timeline continues with `payment_seen`, `funded`, `owner_checked` (note: "new owner: buyer"), `release_sent` and `released` (with `txid`).

Fixtures to cover in `apps/web/mocks/`: every `PassStatus`, a lifetime pass, an underpaid pass, and deals in `awaiting_payment`, `funded` + `awaiting_transfer`, `delivered` (service, with `acceptBy`), `released`, `refunded`, `disputed`. Plus a `SummaryDTO`, ten `LedgerRowDTO` rows (passes and deal fees) and a `HealthDTO`.

## 4. Live updates

The checkout and deal pages poll `GET` every 3 s while the status can still change (`awaiting`, `seen`, `partial`, `awaiting_payment`, `funded`, `awaiting_transfer`, `releasing`, `refunding`), and stop otherwise. No websockets for the hackathon.

## 5. Esep for hire (*as built*, gap G9b)

Logic in `packages/core/src/reports.ts`, pages `/esep` and `/esep/r/<token>`, bot `/esep`. Anyone uploads a list of received payments (date and ZEC amount only), pays one report (`ESEP_REPORT_PRICE_ZAT`, default 100000 zat = 0.001 TAZ on testnet) and gets an Esep draft for an accountant.

| Route | Body / answer |
| --- | --- |
| `GET /api/esep/info` | price, `maxRows` 500, `maxDays` 31, `keepDays` 7, `unpaidHours` 2, `maxCsvChars` 15500, `maxZec` 100000 |
| `POST /api/esep/orders` | `{ csv, regime: "self_employed" \| "simplified" \| "general", lang, from?, to? }` → `{ token, number, url }`. `csv` is `YYYY-MM-DD,amount` lines; refused per line (formula cells, bad, future or > 365-day-old dates, negative or zero amounts, > 500 rows, > 31 days). 10 per minute per IP, its own bucket. 503 `unavailable` when 1000 orders made in the last hour still wait for payment. |
| `GET /api/esep/orders/:token` | `ReportOrderDTO` (reports.ts): status `awaiting \| seen \| partial \| paid \| running \| done \| failed \| expired`, `pay` (ZIP-321 URI, memo `Esep report N`), `payload` (exactly what the AI sees), `report`, `problem: "queued" \| "retrying" \| "failed" \| null`, `deleteAt`, `keepDays`, `unpaidHours`. Polled every 3 s while `awaiting`, `seen`, `partial`, `paid` or `running`. |
| `POST /api/demo/esep/:token/pay` | DEMO_MODE with the in-memory wallet only: a simulated payment of what is left. |
| `GET /api/admin/esep/reports` | Admin: order counts, revenue at report addresses (zat, USD cents) against the Overpay spend of report runs, last 20 orders. No tokens, addresses or rows. |
| `POST /api/admin/esep/reports/:number/retry` | Admin: a `failed` order whose rows are not deleted yet runs again (409 otherwise). |

Address indexes: report orders use the watch wallet at `ADDRESS_INDEX_OFFSET + 2,000,000 + n`, above the 1,000,000-wide span that passes and `db.ts nextAddressIndex` look at, so pass numbers never move; a payment there is the operator's "other income" in the ledger. Retention: the rows, the payload and the report are deleted 7 days after the report (or the failure); an unpaid order closes after 2 hours and one whose payment never confirms after 6 hours, losing its rows; the `ai_runs` row of a report run (kind `esep_report`) keeps the cost and no payload hash or output. Report runs start only while the last hour's AI spend is under half of `AI_MAX_CENTS_PER_HOUR`.

## 6. Demo mode (*as built*, 20 Dec)

- **Seeded plans.** An empty demo database gets `insider`, `forever` and `demo10`. Every demo start also adds `practice` when no plan has that slug: "Practice pass", 100 ₸ for one day, no grace, one period. It is the plan behind `/join/practice` and the landing's test payment, as on the live server.
- **`POST /api/demo/deals/:token/simulate` with `{ "step": "transfer" }`** (a channel sale in `awaiting_transfer`) checks the new owner in the same request: the answer's `status` is `verified`, the timeline has `owner_checked` (note "simulated"), and a deals job sends the release once the deposit has 3 confirmations (about 15 s after the simulated payment; demo deposits gain one every 5 s). 409 `conflict` in any other status.
- **Block height.** With the in-memory wallets the demo chain grows one block per deals job run (about every 3 s; without Kepil's escrow wallet, one per passes job run), and `zecd.height` in `/api/health` (cached 15 s there) follows it. Payments made with the demo controls count their confirmations by time, not by these blocks. A demo on a real zecd shows the real height.
