import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createZecdClient } from "../src/zecd.ts";
import { FakeZecdServer, rpcError } from "./fake-zecd-server.ts";

const srv = new FakeZecdServer();
const mk = (extra: Partial<Parameters<typeof createZecdClient>[0]> = {}) =>
  createZecdClient({ url: srv.url, user: "shop", password: "s3cret", account: 0, network: "testnet", ...extra });
const last = () => srv.calls[srv.calls.length - 1]!;
const UA = "utest1" + "q".repeat(60);

beforeAll(async () => { await srv.start(); });
afterAll(async () => { await srv.stop(); });
beforeEach(() => { srv.calls = []; srv.handlers.clear(); });

describe("zecd client", () => {
  it("sends basic auth, text/plain, and the account in z_getaddressforaccount", async () => {
    srv.on("z_getaddressforaccount", () => ({ address: UA, diversifier_index: 1001 }));
    expect(await mk().addressAt(1001)).toBe(UA);
    expect(last().method).toBe("z_getaddressforaccount");
    expect(last().params).toEqual([0, ["orchard"], 1001]);
    expect(last().auth).toBe("Basic " + Buffer.from("shop:s3cret").toString("base64"));
    expect(last().contentType).toBe("text/plain");
    expect(mk().simulated).toBe(false);
  });

  it("listSinceBlock keeps receives only and converts fields", async () => {
    srv.on("listsinceblock", () => ({
      lastblock: "abc",
      transactions: [
        { category: "receive", amount: 0.00632766, confirmations: 2, txid: "t1", vout: 3, diversifier_index: 1005, memoStr: "Pass 1005", blockheight: 99 },
        { category: "send", amount: -0.1, confirmations: 5, txid: "t2", vout: 0 },
        { category: "receive", amount: 0.5, confirmations: -1, txid: "t3" },
      ],
    }));
    const r = await mk().listSinceBlock(null, 3);
    expect(last().params).toEqual(["", 3]);
    expect(r.lastblock).toBe("abc");
    expect(r.receipts).toEqual([
      { txid: "t1", vout: 3, zat: 632766, confirmations: 2, addrIndex: 1005, memo: "Pass 1005", blockHeight: 99 },
      { txid: "t3", vout: 0, zat: 50_000_000, confirmations: -1, addrIndex: null, memo: null, blockHeight: null },
    ]);
    await mk().listSinceBlock("cur", 1);
    expect(last().params).toEqual(["cur", 1]);
  });

  it("blockCount", async () => {
    srv.on("getblockcount", () => 4_800_000);
    expect(await mk().blockCount()).toBe(4_800_000);
    expect(last().params).toEqual([]);
  });

  it("validateAddress uses z_validateaddress, falls back to prefix check", async () => {
    srv.on("z_validateaddress", (p) => ({ isvalid: p[0] === UA }));
    expect(await mk().validateAddress(UA)).toBe(true);
    expect(await mk().validateAddress("nope")).toBe(false);
    srv.handlers.clear();
    expect(await mk().validateAddress(UA)).toBe(true); // method not found -> prefix check
    expect(await mk().validateAddress("nope")).toBe(false);
  });

  it("sendMany builds z_sendmany with ZEC amounts and hex memos", async () => {
    srv.on("z_getaddressforaccount", () => ({ address: UA }));
    srv.on("z_sendmany", () => "opid-1");
    const r = await mk().sendMany([
      { address: UA, zat: 632766, memo: "Kepil 7 release" },
      { address: UA + "x", zat: 100_000_000, memo: "" },
    ]);
    expect(r.opid).toBe("opid-1");
    expect(last().params).toEqual([
      UA,
      [
        { address: UA, amount: 0.00632766, memo: Buffer.from("Kepil 7 release").toString("hex") },
        { address: UA + "x", amount: 1 },
      ],
      1, null, "FullPrivacy",
    ]);
  });

  it("operationResult maps statuses", async () => {
    const c = mk();
    const st = (op: unknown) => { srv.on("z_getoperationstatus", () => [op]); return c.operationResult("opid-1"); };
    expect(await st({ status: "queued" })).toEqual({ status: "queued", txid: null, error: null });
    expect(last().params).toEqual([["opid-1"]]);
    expect(await st({ status: "executing" })).toEqual({ status: "executing", txid: null, error: null });
    expect(await st({ status: "success", result: { txid: "tx9" } })).toEqual({ status: "success", txid: "tx9", error: null });
    expect(await st({ status: "failed", error: { code: -6, message: "insufficient funds" } })).toEqual({ status: "failed", txid: null, error: "insufficient funds" });
    srv.on("z_getoperationstatus", () => []);
    expect((await c.operationResult("x")).status).toBe("failed");
  });

  it("txConfirmations returns confirmations or null when unknown", async () => {
    srv.on("gettransaction", (p) => { if (p[0] === "known") return { confirmations: 7 }; throw rpcError(-5, "Invalid or non-wallet transaction id"); });
    expect(await mk().txConfirmations("known")).toBe(7);
    expect(await mk().txConfirmations("other")).toBeNull();
  });

  it("sentTxWithMemo finds the exact memo among send entries", async () => {
    srv.on("listsinceblock", () => ({ lastblock: "x", transactions: [
      { category: "send", txid: "a", memoStr: "Kepil 7 refund" },
      { category: "receive", txid: "b", memoStr: "Kepil 7 release" },
      { category: "send", txid: "c", memoStr: "Kepil 7 release" },
    ] }));
    const c = mk();
    expect(await c.sentTxWithMemo("Kepil 7 release")).toBe("c");
    expect(last().params).toEqual(["", 1]);
    expect(await c.sentTxWithMemo("Kepil 8 release")).toBeNull();
  });

  it("spendableZat converts getbalance", async () => {
    srv.on("getbalance", () => 1.23456789);
    expect(await mk().spendableZat()).toBe(123_456_789);
  });

  it("maps RPC errors without leaking credentials", async () => {
    srv.on("getblockcount", () => { throw rpcError(-28, "Loading block index"); });
    const err = await mk().blockCount().catch((e: Error) => e);
    expect((err as Error).message).toBe("zecd getblockcount -28: Loading block index");
    expect((err as Error).message).not.toContain("s3cret");
  });

  it("times out", async () => {
    srv.on("getblockcount", () => new Promise(() => {}));
    const err = await mk({ timeoutMs: 100 }).blockCount().catch((e: Error) => e);
    expect((err as Error).message).toBe("zecd getblockcount timeout");
  });

  it("MONEY-4: 'unreachable' only when no connection was made; a reset after zecd took the request is 'unknown'", async () => {
    // The send address comes back; z_sendmany itself fails in fetch with this cause.
    const failWith = (cause: unknown) => mk({ fetch: (async (_u: unknown, init?: { body?: unknown }) => {
      if (String(init?.body).includes("z_getaddressforaccount")) return new Response(JSON.stringify({ result: { address: UA }, error: null }));
      throw Object.assign(new TypeError("fetch failed"), { cause });
    }) as typeof fetch });
    const msg = (c: ReturnType<typeof mk>) => c.sendMany([{ address: UA, zat: 1, memo: "m" }]).then(() => "sent", (e: Error) => e.message);
    expect(await msg(failWith({ code: "ECONNREFUSED" }))).toBe("zecd z_sendmany unreachable");
    expect(await msg(failWith({ code: "ENOTFOUND" }))).toBe("zecd z_sendmany unreachable");
    expect(await msg(failWith({ code: "UND_ERR_CONNECT_TIMEOUT" }))).toBe("zecd z_sendmany unreachable");
    expect(await msg(failWith(Object.assign(new AggregateError([]), { errors: [{ code: "ECONNREFUSED" }] })))).toBe("zecd z_sendmany unreachable");
    // undici "other side closed" after the body went out: z_sendmany may have started, never resend on our own
    expect(await msg(failWith({ code: "UND_ERR_SOCKET" }))).toBe("zecd z_sendmany unknown");
    expect(await msg(failWith({ code: "ECONNRESET" }))).toBe("zecd z_sendmany unknown");
    expect(await msg(failWith(undefined))).toBe("zecd z_sendmany unknown");
  });

  it("MONEY-4: a real refused connection still reads as unreachable", async () => {
    const { createServer } = await import("node:net");
    const s = createServer();
    const port = await new Promise<number>((ok) => s.listen(0, "127.0.0.1", () => ok((s.address() as { port: number }).port)));
    await new Promise((ok) => s.close(ok)); // nothing listens there now
    const dead = createZecdClient({ url: `http://127.0.0.1:${port}/`, user: "u", password: "p", account: 0, network: "testnet", timeoutMs: 2000 });
    await expect(dead.blockCount()).rejects.toThrow(/^zecd getblockcount unreachable$/);
  });
});
