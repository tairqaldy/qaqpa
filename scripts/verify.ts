// Check Qaqpa's on-chain claims from public data, and reconcile Esep's ledger with the watch-only wallet.
//
//   node --import tsx scripts/verify.ts                      # every txid in the docs (see DOCS below), from two explorers
//   node --import tsx scripts/verify.ts <txid> [<txid> ...]  # only these
//   node --import tsx scripts/verify.ts --files              # the explorer JSON committed in docs/api-examples/ironwood
//   node --env-file=.env --import tsx scripts/verify.ts --month 2026-12 --ledger-zat <revenue.zat>
//
// For each transaction it checks: version 6, no transparent inputs or outputs, not coinbase, and an Ironwood bundle
// with at least one action (--any-pool accepts any shielded bundle). With ZECD_URL (and ESCROW_ZECD_URL) and their RPC
// passwords in the environment it also asks each zecd `gettransaction` for the pool it recorded. With --month it rebuilds
// that month's received total from the watch-only wallet (`listsinceblock`) and compares it with the ledger total you
// pass in. Exit code: 0 all checks pass, 1 a check failed, 2 bad usage. How to read the output: docs/verify.md.
//
// Read-only. Explorer GETs; zecd only `gettransaction` and `listsinceblock`. It never spends and never prints an
// address, a memo or a viewing key. No dependencies beyond Node 22 and tsx.

import { existsSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { almatyDate, rpcAmountToZat, zatToZec, zecToZat } from "../packages/core/src/money.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const EVIDENCE_DIR = join(ROOT, "docs", "api-examples", "ironwood");
const UA = "Mozilla/5.0 (compatible; zcash-tx-verify/1.0)"; // testnet.zcashexplorer.app answers curl's default agent with 403
const TXID = /^[0-9a-f]{64}$/;
/** Where the default run looks for transaction ids. The evidence README lists all seven; the others name six. */
export const DOCS = ["README.md", join("docs", "zcash.md"), join("docs", "api-examples", "ironwood", "README.md")];

export type Pool = "ironwood" | "orchard" | "sapling" | "sprout";
const POOLS: Pool[] = ["ironwood", "orchard", "sapling", "sprout"];

/** What one explorer says about one transaction, in a shape common to both explorers. */
export interface TxFacts {
  source: string;
  txid: string | null;
  version: number | null;
  coinbase: boolean;
  transparentIn: number | null; // null: the explorer did not say
  transparentOut: number | null;
  /** Ironwood and Orchard actions, Sapling spends plus outputs, Sprout joinsplits. */
  parts: Record<Pool, number>;
  feeZat: number | null;
  height: number | null;
}

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const len = (v: unknown): number | null => (Array.isArray(v) ? v.length : null);
const num = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && /^-?\d+$/.test(v)) return Number(v);
  return null;
};
/** The larger of two counts, null only when both are missing, so a short list cannot hide a count. */
const maxCount = (a: number | null, b: number | null): number | null => (a === null ? b : b === null ? a : Math.max(a, b));

/** testnet.zcashexplorer.app `/transactions/<txid>/raw`: zcashd/zebrad `getrawtransaction <txid> 1`. */
export function parseZcashExplorer(j: unknown, source = "zcashexplorer"): TxFacts {
  const t = obj(j);
  const vin = Array.isArray(t.vin) ? t.vin : null;
  const vout = len(t.vout);
  const ironwood = obj(t.ironwood), orchard = obj(t.orchard);
  const parts: Record<Pool, number> = {
    ironwood: len(ironwood.actions) ?? 0,
    orchard: len(orchard.actions) ?? 0,
    sapling: (len(t.vShieldedSpend) ?? 0) + (len(t.vShieldedOutput) ?? 0),
    sprout: len(t.vjoinsplit) ?? 0,
  };
  // With no transparent parts and no Sprout, the fee is the sum of the shielded value balances.
  let feeZat: number | null = null;
  if (vin?.length === 0 && vout === 0 && parts.sprout === 0) {
    const vb = [num(t.valueBalanceZat), num(orchard.valueBalanceZat) ?? 0, num(ironwood.valueBalanceZat) ?? 0];
    if (vb.every((x) => x !== null)) feeZat = (vb as number[]).reduce((a, b) => a + b, 0);
  }
  return {
    source,
    txid: typeof t.txid === "string" ? t.txid : null,
    version: num(t.version),
    coinbase: !!vin?.some((v) => "coinbase" in obj(v)),
    transparentIn: vin ? vin.length : null,
    transparentOut: vout,
    parts,
    feeZat,
    height: num(t.height),
  };
}

/** api.testnet.cipherscan.app `/api/tx/<txid>`. */
export function parseCipherScan(j: unknown, source = "cipherscan"): TxFacts {
  const t = obj(j);
  return {
    source,
    txid: typeof t.txid === "string" ? t.txid : null,
    version: num(t.version),
    coinbase: t.isCoinbase === true,
    transparentIn: maxCount(len(t.inputs), num(t.inputCount)),
    transparentOut: maxCount(len(t.outputs), num(t.outputCount)),
    parts: {
      ironwood: num(t.ironwoodActions) ?? 0,
      orchard: num(t.orchardActions) ?? 0,
      sapling: (num(t.saplingSpendCount) ?? 0) + (num(t.saplingOutputCount) ?? 0),
      sprout: t.hasSprout === true ? 1 : 0,
    },
    feeZat: num(t.feeZat),
    height: num(t.blockHeight),
  };
}

export interface CheckOptions { anyPool: boolean }

/** Problems with one explorer's view of a transaction; empty means it passes. */
export function checkFacts(f: TxFacts, txid: string, o: CheckOptions): string[] {
  const p: string[] = [];
  if (f.txid !== txid) p.push(`${f.source} returned txid ${f.txid ?? "none"}`);
  if (f.version !== 6) p.push(`version ${f.version ?? "?"}, not 6`);
  if (f.transparentIn === null || f.transparentIn > 0) p.push(`transparent inputs: ${f.transparentIn ?? "unknown"}`);
  if (f.transparentOut === null || f.transparentOut > 0) p.push(`transparent outputs: ${f.transparentOut ?? "unknown"}`);
  if (f.coinbase) p.push("coinbase");
  const shielded = POOLS.reduce((a, k) => a + f.parts[k], 0);
  if (shielded === 0) p.push("no shielded bundle");
  else if (!o.anyPool && f.parts.ironwood === 0) p.push("no Ironwood bundle");
  return p;
}

/** Fields two explorers disagree on. */
export function disagreements(a: TxFacts, b: TxFacts): string[] {
  const d: string[] = [];
  for (const k of ["version", "transparentIn", "transparentOut", "height", "feeZat"] as const) {
    if (a[k] !== null && b[k] !== null && a[k] !== b[k]) d.push(`${k} ${a[k]} vs ${b[k]}`);
  }
  for (const k of ["ironwood", "orchard"] as const) {
    if (a.parts[k] !== b.parts[k]) d.push(`${k} actions ${a.parts[k]} vs ${b.parts[k]}`);
  }
  return d;
}

export function poolsText(f: TxFacts): string {
  const s = POOLS.filter((k) => f.parts[k] > 0).map((k) => `${k} ${f.parts[k]}`).join(", ");
  return s || "none";
}

/** 64-hex transaction ids in the given texts, in order, without duplicates or image digests (`sha256:`). */
export function txidsFromDocs(texts: string[]): string[] {
  const out: string[] = [];
  for (const text of texts) {
    for (const m of text.matchAll(/(?<![0-9a-zA-Z:])[0-9a-f]{64}(?![0-9a-zA-Z])/g)) {
      const before = text.slice(Math.max(0, m.index - 7), m.index);
      if (before === "sha256:" || out.includes(m[0])) continue;
      out.push(m[0]);
    }
  }
  return out;
}

// ---------- explorers ----------

type Fetch = typeof fetch;
interface Source { name: string; url: (txid: string) => string; file: (txid: string) => string; parse: (j: unknown, source: string) => TxFacts }

export const SOURCES: Source[] = [
  {
    name: "cipherscan",
    url: (t) => `https://api.testnet.cipherscan.app/api/tx/${t}`,
    file: (t) => join(EVIDENCE_DIR, `${t}.cipherscan.json`),
    parse: parseCipherScan,
  },
  {
    name: "zcashexplorer",
    url: (t) => `https://testnet.zcashexplorer.app/transactions/${t}/raw`,
    file: (t) => join(EVIDENCE_DIR, `${t}.json`),
    parse: parseZcashExplorer,
  },
];

async function getJson(doFetch: Fetch, url: string): Promise<{ json: unknown } | { error: string }> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await doFetch(url, { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
      if ((r.status === 429 || r.status >= 500) && attempt === 0) { await new Promise((ok) => setTimeout(ok, 2000)); continue; }
      if (!r.ok) return { error: `HTTP ${r.status}` };
      const text = await r.text();
      try { return { json: JSON.parse(text) }; } catch { return { error: "not JSON" }; }
    } catch (e) {
      if (attempt === 1) return { error: (e as Error).name === "TimeoutError" ? "timeout" : "unreachable" };
    }
  }
  return { error: "unreachable" };
}

export async function loadFacts(txid: string, src: Source, mode: "net" | "files", doFetch: Fetch): Promise<TxFacts | string> {
  if (mode === "files") {
    const path = src.file(txid);
    if (!existsSync(path)) return "no committed file";
    try { return src.parse(JSON.parse(readFileSync(path, "utf8")), `file:${src.name}`); } catch { return "file is not JSON"; }
  }
  const r = await getJson(doFetch, src.url(txid));
  return "json" in r ? src.parse(r.json, src.name) : r.error;
}

// ---------- zecd (optional, read-only) ----------

export interface Zecd { name: string; call: <T>(method: string, params: unknown[]) => Promise<T> }

class RpcError extends Error { constructor(readonly code: number, message: string) { super(message); } }

export function zecdFromEnv(env: NodeJS.ProcessEnv, doFetch: Fetch = fetch): Zecd[] {
  const out: Zecd[] = [];
  const add = (name: string, url?: string, user?: string, password?: string) => {
    if (!url || !password) return;
    const auth = "Basic " + Buffer.from(`${user}:${password}`).toString("base64");
    out.push({
      name,
      async call<T>(method: string, params: unknown[]): Promise<T> {
        const r = await doFetch(url, {
          method: "POST",
          headers: { authorization: auth, "content-type": "text/plain" },
          body: JSON.stringify({ jsonrpc: "1.0", id: "verify", method, params }),
          signal: AbortSignal.timeout(30_000),
        }).catch((e: Error) => { throw new Error(`${method}: ${e.name === "TimeoutError" ? "timeout" : "unreachable"}`); });
        const body = (await r.json().catch(() => null)) as { result?: T; error?: { code: number; message: string } | null } | null;
        if (body?.error) throw new RpcError(body.error.code, `${method}: ${body.error.code} ${body.error.message}`);
        if (!r.ok || !body) throw new Error(`${method}: HTTP ${r.status}`);
        return body.result as T;
      },
    });
  };
  add("watch", env.ZECD_URL, env.ZECD_RPC_USER || "qaqpa", env.ZECD_RPC_PASSWORD);
  add("escrow", env.ESCROW_ZECD_URL, env.ESCROW_ZECD_RPC_USER || "kepil", env.ESCROW_ZECD_RPC_PASSWORD);
  return out;
}

/** The pools zecd recorded for a wallet transaction, "not in wallet" for error -5, or an error text. */
export async function zecdPools(z: Zecd, txid: string): Promise<{ pools: string[]; confirmations: number | null } | string> {
  try {
    const r = obj(await z.call<unknown>("gettransaction", [txid]));
    const pools = new Set<string>();
    if (typeof r.pool === "string") pools.add(r.pool);
    for (const d of Array.isArray(r.details) ? r.details : []) { const p = obj(d).pool; if (typeof p === "string") pools.add(p); }
    return { pools: [...pools], confirmations: num(r.confirmations) };
  } catch (e) {
    if (e instanceof RpcError && e.code === -5) return "not in wallet";
    return (e as Error).message;
  }
}

export interface MonthTotal { month: string; receives: number; zat: number; byPool: Record<string, number> }

/**
 * The month's received total as the ledger counts it: watch-wallet `receive` entries with at least 1 confirmation
 * whose block time falls in the month in Almaty time (UTC+5), the same rule as packages/core/src/ledger.ts.
 */
export function monthTotal(entries: unknown[], month: string): MonthTotal {
  const t: MonthTotal = { month, receives: 0, zat: 0, byPool: {} };
  for (const raw of entries) {
    const e = obj(raw);
    if (e.category !== "receive" || typeof e.txid !== "string" || typeof e.amount !== "number") continue;
    if ((num(e.confirmations) ?? 0) < 1) continue;
    const at = num(e.blocktime) ?? num(e.time);
    if (at === null || !almatyDate(at).startsWith(`${month}-`)) continue;
    const zat = rpcAmountToZat(e.amount);
    t.receives++;
    t.zat += zat;
    const pool = typeof e.pool === "string" ? e.pool : "unknown";
    t.byPool[pool] = (t.byPool[pool] ?? 0) + zat;
  }
  return t;
}

// ---------- command line ----------

interface Args {
  txids: string[]; files: boolean; anyPool: boolean; noZecd: boolean; sources: string[];
  month: string | null; ledgerZat: number | null; help: boolean;
}

export function parseArgs(argv: string[]): Args {
  const a: Args = { txids: [], files: false, anyPool: false, noZecd: false, sources: SOURCES.map((s) => s.name), month: null, ledgerZat: null, help: false };
  const value = (i: number, flag: string) => { const v = argv[i + 1]; if (v === undefined || v.startsWith("--")) throw new Error(`${flag} needs a value`); return v; };
  let summaryMonth: string | null = null;
  for (let i = 0; i < argv.length; i++) {
    const s = argv[i]!;
    if (s === "--") continue; // `pnpm verify -- --files` passes the separator through
    else if (s === "--help" || s === "-h") a.help = true;
    else if (s === "--files") a.files = true;
    else if (s === "--any-pool") a.anyPool = true;
    else if (s === "--no-zecd") a.noZecd = true;
    else if (s === "--source") {
      const v = value(i++, s);
      a.sources = v === "both" ? SOURCES.map((x) => x.name) : [v];
      if (!a.sources.every((n) => SOURCES.some((x) => x.name === n))) throw new Error(`--source is cipherscan, zcashexplorer or both`);
    } else if (s === "--month") {
      a.month = value(i++, s);
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(a.month)) throw new Error("--month must be YYYY-MM");
    } else if (s === "--ledger-zat") {
      const v = value(i++, s);
      if (!/^\d+$/.test(v)) throw new Error("--ledger-zat must be a whole number of zatoshi");
      a.ledgerZat = Number(v);
    } else if (s === "--ledger-zec") a.ledgerZat = zecToZat(value(i++, s));
    else if (s === "--summary") {
      // The JSON of GET /api/admin/summary?month=YYYY-MM (docs/api-examples/admin-summary.json): revenue.zat.
      const j = obj(JSON.parse(readFileSync(value(i++, s), "utf8")));
      const zat = num(obj(j.revenue).zat);
      if (zat === null) throw new Error("--summary file has no revenue.zat");
      a.ledgerZat = zat;
      if (typeof j.month === "string") summaryMonth = j.month;
    } else if (TXID.test(s)) { if (!a.txids.includes(s)) a.txids.push(s); }
    else throw new Error(`unknown argument: ${s}`);
  }
  if (summaryMonth !== null) {
    if (a.month && a.month !== summaryMonth) throw new Error(`--month ${a.month} does not match the summary's month ${summaryMonth}`);
    a.month = summaryMonth;
  }
  if (a.ledgerZat !== null && !a.month) throw new Error("--ledger-zat, --ledger-zec and --summary need --month");
  return a;
}

const short = (t: string) => `${t.slice(0, 12)}…${t.slice(-6)}`;

function table(rows: string[][]): string {
  const w = rows[0]!.map((_, c) => Math.max(...rows.map((r) => r[c]!.length)));
  return rows.map((r) => r.map((cell, c) => cell.padEnd(w[c]!)).join("  ").trimEnd()).join("\n");
}

const HELP = `Usage: node --import tsx scripts/verify.ts [txid ...] [options]

With no txid it checks every transaction id in README.md, docs/zcash.md and docs/api-examples/ironwood/README.md.

  --files               read docs/api-examples/ironwood/<txid>.json and .cipherscan.json instead of the network
  --source NAME         cipherscan, zcashexplorer or both (default both)
  --any-pool            accept any shielded bundle, not only Ironwood
  --no-zecd             skip zecd even when ZECD_URL is set
  --month YYYY-MM       rebuild that month's received total from the watch-only zecd (needs ZECD_URL)
  --ledger-zat N        the ledger's total for --month in zatoshi, to compare with
  --ledger-zec D        the same in ZEC
  --summary FILE        a saved GET /api/admin/summary?month=... response; uses revenue.zat and its month

zecd settings come from the environment: ZECD_URL, ZECD_RPC_USER, ZECD_RPC_PASSWORD and
ESCROW_ZECD_URL, ESCROW_ZECD_RPC_USER, ESCROW_ZECD_RPC_PASSWORD (node --env-file=.env loads them).
Exit code 0: all checks pass; 1: a check failed; 2: bad usage. See docs/verify.md.`;

export async function main(argv: string[], env: NodeJS.ProcessEnv, doFetch: Fetch = fetch, log: (s: string) => void = console.log): Promise<number> {
  let args: Args;
  try { args = parseArgs(argv); } catch (e) { log(`verify: ${(e as Error).message}\n\n${HELP}`); return 2; }
  if (args.help) { log(HELP); return 0; }

  const sources = SOURCES.filter((s) => args.sources.includes(s.name));
  const zecds = args.noZecd ? [] : zecdFromEnv(env, doFetch);
  const watch = zecds.find((z) => z.name === "watch");
  if (args.month && !watch) {
    log(`verify: --month needs the watch-only zecd: set ZECD_URL and ZECD_RPC_PASSWORD (node --env-file=.env does it).`);
    return 2;
  }

  // With --month alone it only reconciles; otherwise the txids given, or every txid in DOCS.
  let txids = args.txids;
  if (txids.length === 0 && !args.month) {
    const docs = DOCS.map((p) => join(ROOT, p)).filter(existsSync);
    txids = txidsFromDocs(docs.map((p) => readFileSync(p, "utf8")));
    if (txids.length === 0) { log(`verify: no transaction ids given or found in ${DOCS.join(", ")}`); return 2; }
  }
  const mode = args.files ? "files" : "net";
  let failed = false;

  if (txids.length > 0) {
    const where = args.files ? `committed files in docs/api-examples/ironwood` : sources.map((s) => new URL(s.url("x")).host).join(" and ");
    log(`Checking ${txids.length} transaction(s) on Zcash testnet from ${where}, ${new Date().toISOString()}`);
    log(`Rule: tx version 6, no transparent inputs or outputs, ${args.anyPool ? "a shielded bundle" : "an Ironwood bundle"}; every source that answers must pass and agree.\n`);
    const head = ["txid", "source", "ver", "t-in", "t-out", "shielded actions", "fee zat", "height"];
    if (zecds.length) head.push(...zecds.map((z) => `zecd ${z.name}`));
    head.push("result");
    const rows = [head];
    const notes: string[] = [];
    for (const txid of txids) {
      const facts: TxFacts[] = [];
      const problems: string[] = [];
      for (const src of sources) {
        const f = await loadFacts(txid, src, mode, doFetch);
        if (typeof f === "string") { notes.push(`${short(txid)} ${src.name}: ${f}`); continue; }
        facts.push(f);
        problems.push(...checkFacts(f, txid, { anyPool: args.anyPool }).map((p) => `${f.source}: ${p}`));
      }
      if (facts.length === 0) problems.push("no source answered");
      if (facts.length === 2) problems.push(...disagreements(facts[0]!, facts[1]!).map((d) => `sources disagree: ${d}`));
      const f = facts[0];
      const row = [
        short(txid),
        facts.map((x) => x.source).join("+") || "-",
        String(f?.version ?? "-"),
        String(f?.transparentIn ?? "-"),
        String(f?.transparentOut ?? "-"),
        f ? poolsText(f) : "-",
        String(f?.feeZat ?? "-"),
        String(f?.height ?? "-"),
      ];
      for (const z of zecds) {
        const r = await zecdPools(z, txid);
        if (typeof r === "string") { row.push(r); if (r !== "not in wallet") notes.push(`${short(txid)} zecd ${z.name}: ${r}`); continue; }
        row.push(`${r.pools.join("+") || "no pool field"}, ${r.confirmations ?? "?"} conf`);
        const wrong = r.pools.filter((p) => !(args.anyPool ? POOLS.includes(p as Pool) : p === "ironwood"));
        if (wrong.length) problems.push(`zecd ${z.name}: pool ${wrong.join("+")}`);
      }
      row.push(problems.length ? "FAIL" : "ok");
      rows.push(row);
      for (const p of problems) notes.push(`${short(txid)} ${p}`);
      if (problems.length) failed = true;
      if (mode === "net") await new Promise((ok) => setTimeout(ok, 300)); // be gentle with free explorers
    }
    log(table(rows));
    if (notes.length) log("\n" + notes.join("\n"));
    log(`\n${rows.length - 1 - rows.filter((r) => r.at(-1) === "FAIL").length} of ${rows.length - 1} transactions pass.`);
  }

  if (args.month && watch) {
    if (txids.length > 0) log("");
    let list: { transactions?: unknown[] };
    try { list = await watch.call<{ transactions?: unknown[] }>("listsinceblock", ["", 1]); } catch (e) { log(`zecd watch listsinceblock failed: ${(e as Error).message}`); return 1; }
    const t = monthTotal(list.transactions ?? [], args.month);
    const pools = Object.entries(t.byPool).map(([p, z]) => `${p} ${zatToZec(z)}`).join(", ") || "none";
    log(`Watch-only wallet, ${args.month} (Almaty dates, at least 1 confirmation): ${t.receives} received output(s), ${zatToZec(t.zat)} ZEC (${t.zat} zat). By pool: ${pools}.`);
    if (args.ledgerZat !== null) {
      const diff = t.zat - args.ledgerZat;
      if (diff === 0) log(`Ledger total ${args.ledgerZat} zat: match.`);
      else {
        failed = true;
        log(`Ledger total ${args.ledgerZat} zat: MISMATCH, wallet minus ledger = ${diff > 0 ? "+" : ""}${diff} zat.`);
        log("Known reasons: receipts from before this database (marked historical), receipts still waiting for a tenge rate, a payment near midnight the ledger dated by poll time because zecd gave no block time, or a payment the server has not polled yet.");
      }
    }
  }
  return failed ? 1 : 0;
}

/** True when Node runs this file, however it was named: with or without `.ts`, or through a symlink. */
function isEntry(): boolean {
  const arg = process.argv[1];
  if (!arg) return false;
  const self = realpathSync(fileURLToPath(import.meta.url));
  for (const p of [arg, `${arg}.ts`]) { try { if (realpathSync(resolve(p)) === self) return true; } catch { /* next */ } }
  return false;
}

if (isEntry()) {
  main(process.argv.slice(2), process.env).then((code) => process.exit(code), (e) => { console.error(e); process.exit(1); });
}
