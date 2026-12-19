// Live testnet evidence, 19 Dec 2026: the landing's proof strip (section 02) and its two views (section 04).
// Keep in step with the README's "What works now" table (and docs/zcash.md): every number, amount and txid below
// is copied from there character for character. Nothing else goes in here: no block heights, plan names or fees,
// because that table does not state them. Amounts are TAZ (testnet coins), shown with <Money unit="TAZ">.

import { REPO_URL } from "@/components/content/links";

export const PROOF = {
  /** README "What works now": 0.00641309 TAZ (2,000 ₸) to pass 1001, 19 Dec 17:32; "the pass went active about 12 s
   *  after the send". */
  pass: {
    number: 1001,
    kzt: 2000,
    zec: "0.00641309",
    txid: "67a413540168fa384dc09073f2b585045855fbeb20a7bce9c5d2e5e36c79ae30",
    /** 19 Dec 17:32, Astana time (UTC+5). */
    at: "2026-12-19T17:32+05:00",
    /** Seconds from the send to the pass going active: README's "about 12 s". */
    activeAfterSec: 12,
  },
  /** README "What works now": Kepil service deal, Deal №1, "0.02 TAZ in", "after 10 confirmations 0.0198 TAZ to the
   *  seller, tx e06a17d9…481483". A service deal: the channel sale with the owner check ran in demo mode and tests only. */
  kepil: {
    id: 1,
    fundZec: "0.02",
    payoutZec: "0.0198",
    confs: 10,
    txid: "e06a17d994250c6aed7d88694ef6a1628a8dd0cba65078877002fa1bb0481483",
  },
  /** README "What works now" and §3: the seven transactions in our two wallets on 19 Dec, each version 6 with an
   *  Ironwood bundle of 2 actions and no transparent inputs or outputs, checked on two explorers; `pnpm verify` checks
   *  them again (docs/verify.md, "7 of 7 transactions pass"). */
  ironwood: {
    count: 7,
    actions: 2,
    verify: `${REPO_URL}/blob/main/docs/verify.md`,
  },
  /** README "What works now": 16 live Overpay calls (14 Esep reports and 2 deal-terms drafts), logged in
   *  overpay-live-runs.json. Section 07 links this log. */
  esep: {
    runLog: `${REPO_URL}/blob/main/docs/api-examples/overpay-live-runs.json`,
  },
  /** README "What works now": Esep for hire "order №1 … report through Overpay for 0.77 ¢ in one attempt", logged in
   *  esep-for-hire-live.json (its costCents 0.7654, rounded as README rounds it). The proof strip shows this one. */
  esepOrder: {
    number: 1,
    costCents: 0.77,
    log: `${REPO_URL}/blob/main/docs/api-examples/esep-for-hire-live.json`,
  },
} as const;

/** The submitted demo video (README "Submitted version and demo": "Link added at submission"). Null until then: the
 *  finale's "Demo video" link renders only when this is set, so no placeholder ships. */
export const DEMO_VIDEO_URL: string | null = null;

/** "67a4…ae30": the first and last 4 characters of a txid, for labels. */
export function shortTxid(txid: string): string {
  return `${txid.slice(0, 4)}…${txid.slice(-4)}`;
}
