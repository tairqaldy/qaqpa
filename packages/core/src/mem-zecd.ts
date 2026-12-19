// In-memory zecd for DEMO_MODE (no ZECD_URL) and tests. Simulated: every txid starts with "sim-".
import { createHash, randomBytes } from "node:crypto";
import type { ZecdChainInfo, ZecdClient, ZecdReceive, ZecdSendOutput, ZecdSentNote } from "./ports.ts";

const BECH = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";

export function looksLikeAddress(addr: string, network: "testnet" | "mainnet"): boolean {
  const prefixes = network === "testnet" ? ["utest1", "ztestsapling1"] : ["u1", "zs1"];
  const p = prefixes.find((x) => addr.startsWith(x));
  if (!p) return false;
  const body = addr.slice(p.length);
  return body.length >= 38 && [...body].every((c) => BECH.includes(c));
}

export class MemZecd implements ZecdClient {
  readonly simulated = true;
  height = 3_200_000;
  receipts: ZecdReceive[] = [];
  sent: { opid: string; txid: string; outputs: ZecdSendOutput[]; height: number }[] = [];
  balanceZat = 10 * 100_000_000;
  /** Set to make sendMany fail (tests). */
  failNextSend: string | null = null;
  /** The next send returns an opid whose operation then fails with this error and moves no money
   * (what zecd does when notes are not yet spendable: "Insufficient funds: 0 zatoshis spendable…"). */
  failNextOperation: string | null = null;
  private failedOps = new Map<string, string>();
  /** Blocks the chain tip is ahead of the scanned height (tests of the scan lag); null: no tip known, so no lag (the default:
   * the in-memory chain has no backend to lag behind, and /api/health keeps `lag: null` in demo mode). */
  lagBlocks: number | null = null;
  /** Transparent inputs per txid, for transparentInputs (tests); a receipt not listed here has none. */
  transparentIn = new Map<string, number>();

  constructor(private seed: string, private network: "testnet" | "mainnet" = "testnet") {}

  async addressAt(index: number): Promise<string> {
    const h = createHash("sha256").update(`${this.seed}:${index}`).digest();
    let s = "";
    for (let i = 0; s.length < 60; i++) s += BECH[h[i % h.length]! % 32]!;
    return (this.network === "testnet" ? "utest1" : "u1") + s;
  }

  async listSinceBlock(_cursor: string | null, _target: number) {
    return { receipts: this.receipts.map((r) => ({ ...r })), lastblock: String(this.height) };
  }

  async blockCount() { return this.height; }

  async validateAddress(address: string) { return looksLikeAddress(address, this.network); }

  async sendMany(outputs: ZecdSendOutput[]) {
    if (this.failNextSend) { const e = this.failNextSend; this.failNextSend = null; throw new Error(e); }
    if (this.failNextOperation) {
      const opid = `opid-${randomBytes(6).toString("hex")}`;
      this.failedOps.set(opid, this.failNextOperation); this.failNextOperation = null;
      return { opid };
    }
    const total = outputs.reduce((s, o) => s + o.zat, 0);
    if (total > this.balanceZat) throw new Error("insufficient funds");
    this.balanceZat -= total;
    const opid = `opid-${randomBytes(6).toString("hex")}`;
    const txid = `sim-${randomBytes(16).toString("hex")}`;
    this.sent.push({ opid, txid, outputs, height: this.height + 1 });
    return { opid };
  }

  async operationResult(opid: string) {
    const failed = this.failedOps.get(opid);
    if (failed) return { status: "failed" as const, txid: null, error: failed };
    const s = this.sent.find((x) => x.opid === opid);
    return s ? { status: "success" as const, txid: s.txid, error: null } : { status: "failed" as const, txid: null, error: "unknown opid" };
  }

  async txConfirmations(txid: string) {
    const s = this.sent.find((x) => x.txid === txid);
    if (s) return Math.max(0, this.height - s.height + 1);
    const r = this.receipts.find((x) => x.txid === txid);
    return r ? r.confirmations : null;
  }

  async sentTxWithMemo(memo: string) {
    return this.sent.find((s) => s.outputs.some((o) => o.memo === memo))?.txid ?? null;
  }

  async sentNotes(): Promise<ZecdSentNote[]> {
    return this.sent.flatMap((s) => s.outputs.map((o) => ({ txid: s.txid, memo: o.memo || null, address: o.address, zat: o.zat })));
  }

  async receiversOf(address: string) { return [address]; } // fake addresses have no receivers to split

  async spendableZat() { return this.balanceZat; }

  async chainInfo(): Promise<ZecdChainInfo> {
    return { scanned: this.height, tip: this.lagBlocks === null ? null : this.height + this.lagBlocks, chain: this.network === "testnet" ? "test" : "main" };
  }

  async transparentInputs(txid: string) {
    if (this.transparentIn.has(txid)) return this.transparentIn.get(txid)!;
    return this.receipts.some((r) => r.txid === txid) || this.sent.some((s) => s.txid === txid) ? 0 : null;
  }

  // ---- test and demo helpers
  /** A payment arrives in the mempool (confirmations 0). `opts.pool` as zecd would list it; `opts.transparentInputs` > 0 for a payment from a t-address. */
  receive(addrIndex: number, zat: number, memo: string | null = null, opts: { pool?: string; transparentInputs?: number } = {}): ZecdReceive {
    const r: ZecdReceive = { txid: `sim-${randomBytes(16).toString("hex")}`, vout: 0, zat, confirmations: 0, addrIndex, memo, blockHeight: null, ...(opts.pool ? { pool: opts.pool } : {}) };
    if (opts.transparentInputs !== undefined) this.transparentIn.set(r.txid, opts.transparentInputs);
    this.receipts.push(r);
    this.balanceZat += zat;
    return r;
  }
  /** Mine n blocks: mempool receipts get mined, mined ones gain confirmations. */
  mine(n = 1): void {
    for (let i = 0; i < n; i++) {
      this.height++;
      for (const r of this.receipts) {
        if (r.confirmations < 0) continue;
        if (r.confirmations === 0) { r.confirmations = 1; r.blockHeight = this.height; } else r.confirmations++;
      }
    }
  }
}
