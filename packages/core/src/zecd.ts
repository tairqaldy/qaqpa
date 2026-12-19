// Real zecd JSON-RPC client (watch-only or spending wallet). Owner: W-ZECD.
// Spec: docs/zcash.md and the zecd README (github.com/zecrocks/zecd).
// Every call shape below was checked against zecd 0.11.0-rc1 on testnet on 19 Dec 2026 (receive, send from the
// escrow, operation status, memo lookup); see docs/zcash.md §8 for the transactions.
import { rpcAmountToZat, zatToZec } from "./money.ts";
import { looksLikeAddress } from "./mem-zecd.ts";
import type { ZecdClient, ZecdReceive, ZecdSendOutput } from "./ports.ts";

export interface ZecdOptions { url: string; user: string; password: string; account: number; network: "testnet" | "mainnet"; fetch?: typeof fetch; timeoutMs?: number }

interface ListEntry {
  category?: string; amount?: number; confirmations?: number; txid?: string; vout?: number; address?: string;
  diversifier_index?: number; memo?: string; memoStr?: string; blockheight?: number; blocktime?: number;
}

const RPC_METHOD_NOT_FOUND = -32601;
const RPC_INVALID_ADDRESS_OR_KEY = -5; // Bitcoin Core: "Invalid or non-wallet transaction id"

class ZecdRpcError extends Error {
  constructor(readonly method: string, readonly code: number, message: string) { super(`zecd ${method} ${code}: ${message}`); }
}

export function createZecdClient(opts: ZecdOptions): ZecdClient {
  const doFetch = opts.fetch ?? fetch;
  const auth = "Basic " + Buffer.from(`${opts.user}:${opts.password}`).toString("base64");
  const timeoutMs = opts.timeoutMs ?? 15000;

  async function rpc<T>(method: string, params: unknown[] = []): Promise<T> {
    let res: Response;
    try {
      res = await doFetch(opts.url, {
        method: "POST",
        headers: { authorization: auth, "content-type": "text/plain" },
        body: JSON.stringify({ jsonrpc: "1.0", id: method, method, params }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e) {
      const name = (e as { name?: string }).name;
      throw new Error(`zecd ${method} ${name === "TimeoutError" || name === "AbortError" ? "timeout" : "unreachable"}`);
    }
    // Bitcoin-style servers answer errors with HTTP 4xx/5xx and a JSON body; read the body first.
    type Body = { result?: T; error?: { code: number; message: string } | null };
    const body: Body | null = await res.json().then((j) => j as Body, () => null);
    if (body?.error) throw new ZecdRpcError(method, body.error.code, body.error.message);
    if (!res.ok || !body) throw new Error(`zecd ${method} http ${res.status}`);
    return body.result as T;
  }

  const SEND_FROM_INDEX = 1;
  let fromAddr: Promise<string> | null = null;
  // Checked on testnet (zecd 0.11.0-rc1, 2026-12-19): index 0 already exists with other receiver types
  // (error -4), so the send-from address is the Orchard-only UA at index 1. Pass and deal addresses start
  // at ADDRESS_INDEX_OFFSET + 1 (1001), so index 1 never collides. A UA "from" spends from the whole
  // account (checked: a 0.045 payout spent a note received at index 900 together with change; docs/zcash.md §8).
  const sendFrom = () => (fromAddr ??= rpc<{ address: string }>("z_getaddressforaccount", [opts.account, ["orchard"], SEND_FROM_INDEX]).then((r) => r.address));

  return {
    simulated: false,

    async addressAt(index) {
      const r = await rpc<{ address: string }>("z_getaddressforaccount", [opts.account, ["orchard"], index]);
      return r.address;
    },

    async listSinceBlock(cursor, target) {
      const r = await rpc<{ transactions: ListEntry[]; lastblock: string }>("listsinceblock", [cursor ?? "", target]);
      const receipts: ZecdReceive[] = [];
      for (const e of r.transactions) {
        if (e.category !== "receive" || typeof e.txid !== "string" || typeof e.amount !== "number") continue;
        receipts.push({
          txid: e.txid,
          vout: e.vout ?? 0, // checked on testnet: receive entries carry `vout`, `diversifier_index`, `memoStr`, `pool`
          zat: rpcAmountToZat(e.amount),
          confirmations: e.confirmations ?? 0,
          addrIndex: typeof e.diversifier_index === "number" ? e.diversifier_index : null,
          memo: typeof e.memoStr === "string" ? e.memoStr : null,
          blockHeight: typeof e.blockheight === "number" ? e.blockheight : null,
          // Bitcoin Core's field for the block's time; zecd 0.11.0-rc1 adds it to mined entries when it knows the block's
          // time (push_wallet_tx_fields in zecd's src/rpc/wallet_methods.rs), and our 19 Dec listings carry it.
          ...(typeof e.blocktime === "number" ? { blockTime: e.blocktime } : {}),
        });
      }
      return { receipts, lastblock: r.lastblock };
    },

    async blockCount() { return rpc<number>("getblockcount"); },

    async validateAddress(address) {
      try {
        // Checked on testnet: { isvalid, address, address_type, ismine, receivers }; garbage -> { isvalid: false }
        const r = await rpc<{ isvalid?: boolean }>("z_validateaddress", [address]);
        return r.isvalid === true;
      } catch (e) {
        if (e instanceof ZecdRpcError && e.code === RPC_METHOD_NOT_FOUND) return looksLikeAddress(address, opts.network);
        throw e;
      }
    },

    async sendMany(outputs: ZecdSendOutput[]) {
      const amounts = outputs.map((o) => ({
        address: o.address,
        amount: Number(zatToZec(o.zat)),
        // Checked on testnet: memo is hex of the UTF-8 text; the receiver sees it as memoStr. Omitted when empty
        ...(o.memo ? { memo: Buffer.from(o.memo, "utf8").toString("hex") } : {}),
      }));
      // Checked on testnet: positional [from, amounts, minconf, fee, privacyPolicy] returns an opid; zecd rejects explicit fees (-8),
      // so fee is null; minconf 1 (the caller enforces ESCROW_SPEND_CONFS); "FullPrivacy" = shielded only.
      const opid = await rpc<string>("z_sendmany", [await sendFrom(), amounts, 1, null, "FullPrivacy"]);
      return { opid };
    },

    async operationResult(opid) {
      // Checked on testnet: unknown opid -> []; failed -> { status: "failed", error: { code, message } }; success -> { status: "success", result: { txid } }
      const r = await rpc<{ status?: string; result?: { txid?: string }; error?: { message?: string } }[]>("z_getoperationstatus", [[opid]]);
      const op = r[0];
      if (!op) return { status: "failed" as const, txid: null, error: "unknown operation" };
      switch (op.status) {
        case "queued": return { status: "queued" as const, txid: null, error: null };
        case "executing": return { status: "executing" as const, txid: null, error: null };
        case "success": return { status: "success" as const, txid: op.result?.txid ?? null, error: null };
        default: return { status: "failed" as const, txid: null, error: op.error?.message ?? op.status ?? "failed" }; // failed, cancelled
      }
    },

    async txConfirmations(txid) {
      try {
        const r = await rpc<{ confirmations?: number }>("gettransaction", [txid]);
        return typeof r.confirmations === "number" ? r.confirmations : null;
      } catch (e) {
        // Checked on testnet: unknown txid -> error -5 "Invalid or non-wallet transaction id"
        if (e instanceof ZecdRpcError && e.code === RPC_INVALID_ADDRESS_OR_KEY) return null;
        throw e;
      }
    },

    async sentTxWithMemo(memo) {
      // Checked on testnet: listsinceblock "send" entries carry memoStr for our own outgoing notes.
      const r = await rpc<{ transactions: ListEntry[] }>("listsinceblock", ["", 1]);
      return r.transactions.find((e) => e.category === "send" && e.memoStr === memo && typeof e.txid === "string")?.txid ?? null;
    },

    async sentNotes() {
      // Same listing as sentTxWithMemo (txid and memoStr checked on testnet). zecd's RPC docs (wallet-history): a send
      // entry has `address`, "the single receiver actually paid, not the full Unified Address the caller typed" (an
      // Orchard-only UA for Orchard), and `amount`, negative, the output's value with the fee apart in `fee`. Not yet
      // seen on our testnet wallet: null when missing, so callers check what is there.
      const r = await rpc<{ transactions: ListEntry[] }>("listsinceblock", ["", 1]);
      return r.transactions.filter((e) => e.category === "send" && typeof e.txid === "string").map((e) => ({
        txid: e.txid!,
        memo: typeof e.memoStr === "string" ? e.memoStr : null,
        address: typeof e.address === "string" ? e.address : null,
        zat: typeof e.amount === "number" ? rpcAmountToZat(Math.abs(e.amount)) : null,
      }));
    },

    async receiversOf(address) {
      // zecd RPC docs (util-control, since 0.8.0): z_listunifiedreceivers -> { p2pkh?, sapling?, orchard? }, each receiver
      // encoded alone (Orchard as a one-receiver UA). A bare address, or one zecd will not split, is only itself.
      if (!/^u[a-z]*1/.test(address)) return [address];
      try {
        const r = await rpc<Record<string, unknown>>("z_listunifiedreceivers", [address]);
        return [address, ...Object.values(r ?? {}).filter((v): v is string => typeof v === "string" && v !== address)];
      } catch (e) {
        if (e instanceof ZecdRpcError) return [address];
        throw e;
      }
    },

    async spendableZat() {
      // Checked on testnet: getbalance = spendable ZEC under zecd's own rule (10 confirmations for money from other wallets)
      return rpcAmountToZat(await rpc<number>("getbalance"));
    },
  };
}
