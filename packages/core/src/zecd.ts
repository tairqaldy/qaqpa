// Real zecd JSON-RPC client (watch-only or spending wallet). Owner: W-ZECD.
// Spec: research/zcash-payment-stack.md §3 and raw/ecosystem/zecd.txt in the context repo.
// The local docs only confirm: z_getaddressforaccount, listsinceblock, getblockcount, gettransaction,
// listtransactions, getbalance, z_sendmany + the operation trio, z_validateaddress exist. Everything
// marked `UNVERIFIED:` follows zcashd/Bitcoin Core conventions and must be checked on the first testnet run.
import { rpcAmountToZat, zatToZec } from "./money.ts";
import { looksLikeAddress } from "./mem-zecd.ts";
import type { ZecdClient, ZecdReceive, ZecdSendOutput } from "./ports.ts";

export interface ZecdOptions { url: string; user: string; password: string; account: number; network: "testnet" | "mainnet"; fetch?: typeof fetch; timeoutMs?: number }

interface ListEntry {
  category?: string; amount?: number; confirmations?: number; txid?: string; vout?: number; address?: string;
  diversifier_index?: number; memo?: string; memoStr?: string; blockheight?: number;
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

  let fromAddr: Promise<string> | null = null;
  // UNVERIFIED: z_sendmany's "from" argument. zecd has one account per wallet; we pass the account's
  // index-0 Orchard UA, which zcashd treats as "spend from that account".
  const sendFrom = () => (fromAddr ??= rpc<{ address: string }>("z_getaddressforaccount", [opts.account, ["orchard"], 0]).then((r) => r.address));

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
          vout: e.vout ?? 0, // UNVERIFIED: output-index field is `vout` (as in Bitcoin Core); default 0
          zat: rpcAmountToZat(e.amount),
          confirmations: e.confirmations ?? 0,
          addrIndex: typeof e.diversifier_index === "number" ? e.diversifier_index : null,
          memo: typeof e.memoStr === "string" ? e.memoStr : null,
          blockHeight: typeof e.blockheight === "number" ? e.blockheight : null,
        });
      }
      return { receipts, lastblock: r.lastblock };
    },

    async blockCount() { return rpc<number>("getblockcount"); },

    async validateAddress(address) {
      try {
        // UNVERIFIED: result shape { isvalid: boolean } (zcashd z_validateaddress)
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
        // UNVERIFIED: memo is hex of the UTF-8 text (zcashd convention); omitted when empty
        ...(o.memo ? { memo: Buffer.from(o.memo, "utf8").toString("hex") } : {}),
      }));
      // UNVERIFIED: positional [from, amounts, minconf, fee, privacyPolicy]. zecd rejects explicit fees (-8),
      // so fee is null; minconf 1 (the caller enforces ESCROW_SPEND_CONFS); "FullPrivacy" = shielded only.
      const opid = await rpc<string>("z_sendmany", [await sendFrom(), amounts, 1, null, "FullPrivacy"]);
      return { opid };
    },

    async operationResult(opid) {
      // UNVERIFIED: z_getoperationstatus [[opid]] -> [{ id, status, result?: { txid }, error?: { code, message } }]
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
        // UNVERIFIED: unknown txid -> error -5 (Bitcoin Core)
        if (e instanceof ZecdRpcError && e.code === RPC_INVALID_ADDRESS_OR_KEY) return null;
        throw e;
      }
    },

    async sentTxWithMemo(memo) {
      // UNVERIFIED: listsinceblock "send" entries carry memoStr for our own outgoing notes.
      const r = await rpc<{ transactions: ListEntry[] }>("listsinceblock", ["", 1]);
      return r.transactions.find((e) => e.category === "send" && e.memoStr === memo && typeof e.txid === "string")?.txid ?? null;
    },

    async spendableZat() {
      // UNVERIFIED: getbalance (no params) = spendable ZEC for the account under the [spend] confirmation rules
      return rpcAmountToZat(await rpc<number>("getbalance"));
    },
  };
}
