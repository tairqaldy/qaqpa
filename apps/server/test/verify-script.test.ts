// scripts/verify.ts: the explorer parsers and checks on the committed evidence, the month reconcile on the recorded
// watch-only listing, the argument rules, and main() against a fake zecd and fake explorers. No network.
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  DOCS, EVIDENCE_DIR, checkFacts, main, monthTotal, parseArgs, parseCipherScan, parseZcashExplorer, txidsFromDocs,
} from "../../../scripts/verify.ts";

const ROOT = join(EVIDENCE_DIR, "..", "..", "..");
const read = (name: string): unknown => JSON.parse(readFileSync(join(EVIDENCE_DIR, name), "utf8"));
const EVIDENCE_TXIDS = readdirSync(EVIDENCE_DIR).filter((f) => /^[0-9a-f]{64}\.json$/.test(f)).map((f) => f.slice(0, 64)).sort();
const WATCH = read("zecd-watch-receive.json") as { transactions: unknown[] };
const PASS_TX = "67a413540168fa384dc09073f2b585045855fbeb20a7bce9c5d2e5e36c79ae30";
const OK = { anyPool: false };

describe("explorer evidence", () => {
  it("has the eight transactions, each with both explorers' JSON", () => {
    expect(EVIDENCE_TXIDS).toHaveLength(8);
    for (const t of EVIDENCE_TXIDS) expect(readdirSync(EVIDENCE_DIR)).toContain(`${t}.cipherscan.json`);
  });

  it("every committed file passes: v6, no transparent parts, an Ironwood bundle, fee 10,000 zat", () => {
    for (const t of EVIDENCE_TXIDS) {
      for (const f of [parseZcashExplorer(read(`${t}.json`)), parseCipherScan(read(`${t}.cipherscan.json`))]) {
        expect(checkFacts(f, t, OK), `${f.source} ${t}`).toEqual([]);
        expect(f.parts).toEqual({ ironwood: 2, orchard: 0, sapling: 0, sprout: 0 });
        expect(f.feeZat).toBe(10_000);
      }
    }
  });

  it("the default run finds exactly those eight txids in the docs", () => {
    const texts = DOCS.map((p) => readFileSync(join(ROOT, p), "utf8"));
    expect([...txidsFromDocs(texts)].sort()).toEqual(EVIDENCE_TXIDS);
  });
});

describe("checkFacts", () => {
  const base = () => parseZcashExplorer(read(`${PASS_TX}.json`));

  it("fails a transparent output, an old version, a wrong txid and a missing Ironwood bundle", () => {
    expect(checkFacts({ ...base(), transparentOut: 1 }, PASS_TX, OK)).toEqual(["transparent outputs: 1"]);
    expect(checkFacts({ ...base(), version: 5 }, PASS_TX, OK)).toEqual(["version 5, not 6"]);
    expect(checkFacts(base(), "0".repeat(64), OK)[0]).toMatch(/returned txid/);
    const orchardOnly = { ...base(), parts: { ironwood: 0, orchard: 2, sapling: 0, sprout: 0 } };
    expect(checkFacts(orchardOnly, PASS_TX, OK)).toEqual(["no Ironwood bundle"]);
    expect(checkFacts(orchardOnly, PASS_TX, { anyPool: true })).toEqual([]);
  });

  it("CipherScan: an empty inputs list cannot hide a non-zero inputCount", () => {
    const j = { ...(read(`${PASS_TX}.cipherscan.json`) as object), inputs: [], inputCount: 2 };
    expect(parseCipherScan(j).transparentIn).toBe(2);
    expect(checkFacts(parseCipherScan(j), PASS_TX, OK)).toEqual(["transparent inputs: 2"]);
    expect(parseCipherScan({ txid: PASS_TX }).transparentIn).toBeNull();
  });
});

describe("monthTotal on the recorded watch-only listing", () => {
  it("December 2026 is the pass plus the Kepil payout to the creator", () => {
    const t = monthTotal(WATCH.transactions, "2026-12");
    expect(t).toEqual({ month: "2026-12", receives: 2, zat: 641_309 + 1_980_000, byPool: { ironwood: 2_621_309 } });
    expect(monthTotal(WATCH.transactions, "2026-11").zat).toBe(0);
  });

  it("dates by Almaty time and skips unconfirmed receipts and sends", () => {
    const at = Date.UTC(2026, 10, 30, 19, 30) / 1000; // 30 Nov 19:30 UTC = 1 Dec 00:30 in Almaty
    const e = { category: "receive", txid: "a".repeat(64), amount: 0.001, confirmations: 3, blocktime: at, pool: "ironwood" };
    expect(monthTotal([e], "2026-12").zat).toBe(100_000);
    expect(monthTotal([e], "2026-11").zat).toBe(0);
    expect(monthTotal([{ ...e, confirmations: 0 }, { ...e, category: "send", amount: -0.001 }], "2026-12").receives).toBe(0);
  });
});

describe("parseArgs", () => {
  it("skips pnpm's literal --", () => {
    expect(parseArgs(["--", "--files"]).files).toBe(true);
  });

  it("refuses a --month that differs from the summary's month, in either order", () => {
    const file = join(EVIDENCE_DIR, "..", "admin-summary.json");
    const month = (JSON.parse(readFileSync(file, "utf8")) as { month: string }).month;
    expect(parseArgs(["--summary", file]).month).toBe(month);
    expect(parseArgs(["--month", month, "--summary", file]).month).toBe(month);
    expect(() => parseArgs(["--month", "1999-01", "--summary", file])).toThrow(/does not match the summary's month/);
    expect(() => parseArgs(["--summary", file, "--month", "1999-01"])).toThrow(/does not match/);
  });

  it("needs --month with a ledger total and rejects junk", () => {
    expect(() => parseArgs(["--ledger-zat", "5"])).toThrow(/need --month/);
    expect(() => parseArgs(["--month", "2026-13"])).toThrow(/YYYY-MM/);
    expect(() => parseArgs(["nope"])).toThrow(/unknown argument/);
  });
});

/** A fake fetch: a zecd that replays the recorded listing and answers gettransaction, plus fixed explorer bodies. */
function fakeFetch(opts: { pool?: string; explorer?: (url: string) => Response } = {}): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith("http://zecd.test/")) {
      const { method, params } = JSON.parse(String(init?.body)) as { method: string; params: unknown[] };
      if (method === "listsinceblock") return Response.json({ result: WATCH, error: null });
      if (method === "gettransaction") {
        const pool = opts.pool ?? "ironwood";
        return Response.json({ result: { txid: params[0], confirmations: 600, details: [{ category: "receive", pool }] }, error: null });
      }
      return Response.json({ result: null, error: { code: -32601, message: "Method not found" } });
    }
    if (opts.explorer) return opts.explorer(url);
    throw new TypeError("fetch failed");
  }) as typeof fetch;
}

const ENV = { ZECD_URL: "http://zecd.test/", ZECD_RPC_PASSWORD: "test-only" };

async function run(argv: string[], env: NodeJS.ProcessEnv, doFetch: typeof fetch) {
  const lines: string[] = [];
  const code = await main(argv, env, doFetch, (s) => lines.push(s));
  return { code, out: lines.join("\n") };
}

describe("main", () => {
  it("--files: every committed transaction passes, exit 0", async () => {
    const r = await run(["--files"], {}, fakeFetch());
    expect(r.code).toBe(0);
    expect(r.out).toContain("8 of 8 transactions pass.");
  });

  it("asks zecd for the pool and fails one that is not Ironwood", async () => {
    const ok = await run(["--files", PASS_TX], ENV, fakeFetch());
    expect(ok.code).toBe(0);
    expect(ok.out).toContain("ironwood, 600 conf");
    const bad = await run(["--files", PASS_TX], ENV, fakeFetch({ pool: "orchard" }));
    expect(bad.code).toBe(1);
    expect(bad.out).toContain("zecd watch: pool orchard");
    expect(bad.out).not.toContain("test-only");
  });

  it("--month reconciles the recorded listing with the ledger total", async () => {
    const match = await run(["--month", "2026-12", "--ledger-zat", "2621309"], ENV, fakeFetch());
    expect(match.code).toBe(0);
    expect(match.out).toContain("2 received output(s), 0.02621309 ZEC");
    expect(match.out).toContain("match.");
    const off = await run(["--month", "2026-12", "--ledger-zat", "641309"], ENV, fakeFetch());
    expect(off.code).toBe(1);
    expect(off.out).toContain("MISMATCH, wallet minus ledger = +1980000 zat");
  });

  it("an explorer that answers HTML is 'not JSON', and with no source answering the transaction fails", async () => {
    const html = () => new Response("<html>blocked</html>", { status: 200, headers: { "content-type": "text/html" } });
    const r = await run([PASS_TX], {}, fakeFetch({ explorer: html }));
    expect(r.code).toBe(1);
    expect(r.out).toContain("cipherscan: not JSON");
    expect(r.out).toContain("no source answered");
  });

  it("one explorer down and the other passing is ok, and the missing one is named", async () => {
    const cs = readFileSync(join(EVIDENCE_DIR, `${PASS_TX}.cipherscan.json`), "utf8");
    const explorer = (url: string) => url.includes("cipherscan") ? new Response(cs) : new Response("Forbidden", { status: 403 });
    const r = await run([PASS_TX], {}, fakeFetch({ explorer }));
    expect(r.code).toBe(0);
    expect(r.out).toContain("zcashexplorer: HTTP 403");
  });

  it("--month without zecd settings is a usage error", async () => {
    expect((await run(["--month", "2026-12"], {}, fakeFetch())).code).toBe(2);
  });
});
