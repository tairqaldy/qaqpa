// Real zecd JSON-RPC client (watch-only or spending wallet). Owner: W-ZECD.
// Spec: docs/zcash.md and the zecd README (github.com/zecrocks/zecd).
// Every call shape below was checked against zecd 0.11.0-rc1 on testnet on 19 Dec 2026 (receive, send from the
// escrow, operation status, memo lookup); see docs/zcash.md §8 for the transactions.
import { rpcAmountToZat, zatToZec } from "./money.ts";
import { looksLikeAddress } from "./mem-zecd.ts";
import type { Config } from "./config.ts";
import type { Logger, ZecdClient, ZecdReceive, ZecdSendOutput } from "./ports.ts";

export interface ZecdOptions { url: string; user: string; password: string; account: number; network: "testnet" | "mainnet"; fetch?: typeof fetch; timeoutMs?: number }

interface ListEntry {
  category?: string; amount?: number; confirmations?: number; txid?: string; vout?: number; address?: string;
  diversifier_index?: number; memo?: string; memoStr?: string; blockheight?: number; blocktime?: number; pool?: string;
}

const RPC_METHOD_NOT_FOUND = -32601;
const RPC_INVALID_ADDRESS_OR_KEY = -5; // Bitcoin Core: "Invalid or non-wallet transaction id"
const RPC_INVALID_PARAMETER = -8;
const RPC_TYPE_ERROR = -3;

/** fetch failure codes that mean no connection was made, so zecd never saw the request (undici and Node net codes). */
const CONNECT_FAILED: ReadonlySet<string> = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "EHOSTUNREACH", "ENETUNREACH", "UND_ERR_CONNECT_TIMEOUT"]);

/** zecd answered with a JSON-RPC error (as opposed to not answering at all). */
export class ZecdRpcError extends Error {
  constructor(readonly method: string, readonly code: number, message: string) { super(`zecd ${method} ${code}: ${message}`); }
}

/** zecd handed out an address of another network than NETWORK. Never caught by the money paths: nothing may use it. */
export class ZecdNetworkError extends Error {
  constructor(readonly found: string | null, readonly expected: string, readonly prefix: string) {
    super(`zecd hands out ${found ?? "unknown"} addresses ("${prefix}…") but NETWORK=${expected}; refusing to use it`);
  }
}

/** The address itself when it belongs to `network`, else a ZecdNetworkError naming only its prefix (G22). */
function onNetwork(address: string, network: "testnet" | "mainnet"): string {
  const found = addressNetwork(address);
  if (found !== network) throw new ZecdNetworkError(found, network, /^[a-z]+1/.exec(address)?.[0] ?? address.slice(0, 6));
  return address;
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
      // MONEY-4: "unreachable" means the request never got to zecd (no connection was made), which deals.ts reads as
      // "not sent" and retries. Any other failure (a socket reset after zecd took the request, a broken reply) is
      // "unknown": a z_sendmany may have started, so it is never resent on its own.
      const name = (e as { name?: string }).name;
      const cause = (e as { cause?: { code?: unknown; message?: unknown; errors?: { code?: unknown }[] } }).cause;
      const code = cause?.code ?? cause?.errors?.[0]?.code; // Node's happy-eyeballs connect puts the code on an AggregateError
      const notSent = (typeof code === "string" && CONNECT_FAILED.has(code)) || cause?.message === "bad port"; // fetch refuses blocked ports before connecting
      throw new Error(`zecd ${method} ${name === "TimeoutError" || name === "AbortError" ? "timeout" : notSent ? "unreachable" : "unknown"}`);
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
  // Checked against NETWORK like every address (G22). A failure is not kept: the next send asks zecd again.
  const sendFrom = () => (fromAddr ??= rpc<{ address: string }>("z_getaddressforaccount", [opts.account, ["orchard"], SEND_FROM_INDEX])
    .then((r) => onNetwork(r.address, opts.network))
    .catch((e: unknown) => { fromAddr = null; throw e; }));

  return {
    simulated: false,

    async addressAt(index) {
      const r = await rpc<{ address: string }>("z_getaddressforaccount", [opts.account, ["orchard"], index]);
      // G22: a wallet of the other network never hands an address to a payer, even when the startup check was skipped.
      return onNetwork(r.address, opts.network);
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
          // Checked on testnet: every 19 Dec receive carries `pool: "ironwood"` (docs/api-examples/ironwood).
          ...(typeof e.pool === "string" ? { pool: e.pool } : {}),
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

    async chainInfo() {
      // zecd 0.11.0-rc1 source (src/rpc/blockchain.rs getblockchaininfo): `chain` = "main" | "test" | "regtest"
      // (src/network.rs), `blocks` = the wallet's fully_scanned height (getblockcount returns the same), `headers` = the
      // backend's chain tip, or `blocks` while it knows no tip yet, and `initialblockdownload` = still scanning. Not yet
      // called on our live zecd: a field it leaves out reads as null, and the lag then stays null.
      const r = await rpc<{ chain?: unknown; blocks?: unknown; headers?: unknown; initialblockdownload?: unknown }>("getblockchaininfo");
      const n = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null);
      const scanned = n(r?.blocks);
      let tip = n(r?.headers);
      // Still scanning with headers = blocks: zecd may not know the tip yet (its fallback), so the lag is unknown, not 0.
      if (tip !== null && tip === scanned && r?.initialblockdownload === true) tip = null;
      return { scanned, tip, chain: typeof r?.chain === "string" ? r.chain : null };
    },

    async transparentInputs(txid) {
      // zecd's source (src/rpc/rawtx.rs, read 19 Dec 2026) and the 0.11.0-rc1 binary: getrawtransaction <txid> 1 decodes the
      // transaction from the wallet's stored copy, else from its chain backend, and lists the transparent inputs in `vin`
      // (prevout txid and vout only). A coinbase input has `coinbase` instead. Not yet called on our live zecd.
      try {
        const r = await rpc<{ vin?: unknown }>("getrawtransaction", [txid, 1]);
        if (!r || !Array.isArray(r.vin)) return null;
        return r.vin.filter((i) => i && typeof i === "object" && !("coinbase" in i)).length;
      } catch (e) {
        // Lasting answers mean "cannot tell": unknown transaction (-5), method missing (-32601), a txid or verbose flag
        // it refuses (-8, -3). Anything else is passing, e.g. -1 "transaction fetch from the upstream node failed" or
        // "not connected to upstream" (zecd src/wallet/actor.rs): thrown, so the receipt is asked again at the next poll.
        if (e instanceof ZecdRpcError && [RPC_INVALID_ADDRESS_OR_KEY, RPC_METHOD_NOT_FOUND, RPC_INVALID_PARAMETER, RPC_TYPE_ERROR].includes(e.code)) return null;
        throw e;
      }
    },
  };
}

// ---------------------------------------------------------------- network check at startup (G22)

/** Index used for the address fallback: the escrow's send-from address, never a pass or deal (they start at ADDRESS_INDEX_OFFSET + 1). */
const NETWORK_CHECK_INDEX = 1;

/** The network a unified address belongs to, from its ZIP-316 prefix; null when it is not a unified address. */
export function addressNetwork(address: string): "mainnet" | "testnet" | "regtest" | null {
  if (address.startsWith("utest1")) return "testnet";
  if (address.startsWith("uregtest1")) return "regtest";
  if (address.startsWith("u1")) return "mainnet";
  return null;
}

/** getblockchaininfo `chain` (zecd src/network.rs: "main" | "test" | "regtest") as a NETWORK value. */
function chainNetwork(chain: string): string {
  return chain === "main" ? "mainnet" : chain === "test" ? "testnet" : chain;
}

const short = (e: unknown) => String(e instanceof Error ? e.message : e).slice(0, 200);

/**
 * Refuses to start when a real zecd (watch, and escrow when on) serves another network than NETWORK: a testnet build
 * pointed at a mainnet wallet would quote real money as test coins, and the reverse would wait for payments that can
 * never come. Reads getblockchaininfo `chain` first (read-only); when zecd gives none, derives the address at index 1
 * and reads its prefix (`utest1…` on testnet, `u1…` on mainnet). Throws with a message naming the wallet and the
 * setting to fix; prints only the prefix, never an address. A zecd that does not answer, or answers with an error,
 * is only logged: the server already runs with a dead zecd and reports it in /api/health, and the client checks every
 * address it hands out against NETWORK anyway (addressAt, the send-from address), so a skipped check moves no money.
 */
export async function assertZecdNetworks(ctx: { cfg: Pick<Config, "NETWORK">; watch: ZecdClient; escrow: ZecdClient | null; log: Logger }): Promise<void> {
  const wallets: [string, string, ZecdClient | null][] = [["watch-only", "ZECD_URL", ctx.watch], ["escrow", "ESCROW_ZECD_URL", ctx.escrow]];
  const want = ctx.cfg.NETWORK;
  const refuse = (label: string, setting: string, what: string) =>
    new Error(`zecd ${label} wallet (${setting}) ${what} but NETWORK=${want}. Point ${setting} at a ${want} zecd or change NETWORK. Refusing to start.`);
  for (const [label, setting, z] of wallets) {
    if (!z || z.simulated) continue;
    let chain: string | null = null;
    let failed: unknown = null;
    if (z.chainInfo) {
      try { chain = (await z.chainInfo()).chain ?? null; } catch (e) { failed = e; }
    }
    if (chain !== null) {
      if (chainNetwork(chain) !== want) throw refuse(label, setting, `serves the ${chainNetwork(chain)} chain ("${chain.slice(0, 16)}")`);
      continue;
    }
    if (failed !== null && !(failed instanceof ZecdRpcError)) {
      ctx.log.warn("zecd network check skipped: the wallet did not answer", { wallet: label, error: short(failed) });
      continue;
    }
    try {
      await z.addressAt(NETWORK_CHECK_INDEX); // throws ZecdNetworkError on the wrong network
    } catch (e) {
      if (e instanceof ZecdNetworkError) throw refuse(label, setting, `hands out ${e.found ?? "unknown"} addresses ("${e.prefix}…")`);
      if (e instanceof ZecdRpcError) ctx.log.warn("zecd wallet network check failed", { wallet: label, error: short(e) });
      else ctx.log.warn("zecd network check skipped: the wallet did not answer", { wallet: label, error: short(e) });
    }
  }
}
