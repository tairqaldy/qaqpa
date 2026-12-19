// Links from a txid to a public Zcash block explorer.
// Checked 19 Dec 2026: testnet.zcashexplorer.app showed our live testnet payout
// (e06a17d9…1483, "Shielded", 260 confirmations); mainnet.zcashexplorer.app is the same explorer for mainnet.
// A shielded transaction page shows only that it happened and its fee, never amounts or addresses.

import type { Network } from "./dto";

const BASE: Record<Network, string> = {
  testnet: "https://testnet.zcashexplorer.app/transactions/",
  mainnet: "https://mainnet.zcashexplorer.app/transactions/",
};

/** A real txid is 64 hex characters. Simulated ones (demo mode, mocks) are not, and get no link. */
export function isRealTxid(txid: string | null | undefined): txid is string {
  return typeof txid === "string" && /^[0-9a-f]{64}$/i.test(txid);
}

export function explorerTxUrl(txid: string | null | undefined, network: Network = "testnet"): string | null {
  return isRealTxid(txid) ? BASE[network] + txid.toLowerCase() : null;
}
