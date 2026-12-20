// G22: the startup network check and the scan lag. G11c/G24: the pool and transparent-input calls of the real client.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { addressNetwork, assertZecdNetworks, createZecdClient, ZecdNetworkError } from "../src/zecd.ts";
import { health } from "../src/ledger.ts";
import { makeTestKit } from "../src/testing.ts";
import { FakeZecdServer, rpcError } from "./fake-zecd-server.ts";

const srv = new FakeZecdServer();
const mk = (network: "testnet" | "mainnet" = "testnet") => createZecdClient({ url: srv.url, user: "u", password: "p", account: 0, network });
const TEST_UA = "utest1" + "q".repeat(60);
const MAIN_UA = "u1" + "q".repeat(60);

beforeAll(async () => { await srv.start(); });
afterAll(async () => { await srv.stop(); });
beforeEach(() => { srv.calls = []; srv.handlers.clear(); });

describe("zecd client: pool, chain info, transparent inputs", () => {
  it("listSinceBlock passes zecd's pool through, and leaves the key out when zecd gives none", async () => {
    srv.on("listsinceblock", () => ({ lastblock: "x", transactions: [
      { category: "receive", txid: "a", amount: 0.00641309, confirmations: 583, diversifier_index: 1001, pool: "ironwood", blockheight: 4762404, blocktime: 1797683532 },
      { category: "receive", txid: "b", amount: 0.001, confirmations: 1, diversifier_index: 1002 },
    ] }));
    const { receipts } = await mk().listSinceBlock(null, 1);
    expect(receipts[0]).toMatchObject({ txid: "a", zat: 641_309, pool: "ironwood", blockHeight: 4_762_404 });
    expect("pool" in receipts[1]!).toBe(false);
  });

  it("chainInfo reads getblockchaininfo chain, blocks (scanned) and headers (tip); missing fields are null", async () => {
    srv.on("getblockchaininfo", () => ({ chain: "test", blocks: 4_762_980, headers: 4_762_986, verificationprogress: 0.99, initialblockdownload: false }));
    expect(await mk().chainInfo!()).toEqual({ scanned: 4_762_980, tip: 4_762_986, chain: "test" });
    expect(srv.calls.at(-1)).toMatchObject({ method: "getblockchaininfo", params: [] });
    srv.on("getblockchaininfo", () => ({ blocks: 10 }));
    expect(await mk().chainInfo!()).toEqual({ scanned: 10, tip: null, chain: null });
    // zecd reports headers = blocks while it knows no tip; during the scan that is "unknown", not "no lag".
    srv.on("getblockchaininfo", () => ({ chain: "test", blocks: 10, headers: 10, initialblockdownload: true }));
    expect(await mk().chainInfo!()).toEqual({ scanned: 10, tip: null, chain: "test" });
    srv.on("getblockchaininfo", () => ({ chain: "test", blocks: 10, headers: 10, initialblockdownload: false }));
    expect(await mk().chainInfo!()).toEqual({ scanned: 10, tip: 10, chain: "test" });
  });

  it("transparentInputs counts vin without coinbase entries; a lasting RPC error means unknown; a passing one or a network error throws", async () => {
    srv.on("getrawtransaction", (p) => {
      if (p[0] === "t") return { txid: "t", version: 5, vin: [{ txid: "prev", vout: 0, scriptSig: { hex: "00" } }, { txid: "prev", vout: 1 }], vout: [] };
      if (p[0] === "z") return { txid: "z", version: 6, vin: [], vout: [] };
      if (p[0] === "cb") return { txid: "cb", vin: [{ coinbase: "03abcd" }], vout: [] };
      if (p[0] === "up") throw rpcError(-1, "transaction fetch from the upstream node failed");
      if (p[0] === "bad") throw rpcError(-8, "parameter 1 must be of length 64 (not 'bad')");
      throw rpcError(-5, "No such mempool or blockchain transaction");
    });
    await expect(mk().transparentInputs!("up")).rejects.toThrow(/-1: transaction fetch from the upstream node failed/);
    expect(await mk().transparentInputs!("bad")).toBeNull();
    expect(await mk().transparentInputs!("t")).toBe(2);
    expect(srv.calls.at(-1)!.params).toEqual(["t", 1]);
    expect(await mk().transparentInputs!("z")).toBe(0);
    expect(await mk().transparentInputs!("cb")).toBe(0);
    expect(await mk().transparentInputs!("nope")).toBeNull();
    srv.handlers.clear();
    expect(await mk().transparentInputs!("t")).toBeNull(); // method not found
    const dead = createZecdClient({ url: "http://127.0.0.1:9/", user: "u", password: "p", account: 0, network: "testnet", timeoutMs: 500 });
    await expect(dead.transparentInputs!("t")).rejects.toThrow(/unreachable|timeout/);
  });
});

describe("startup network check (G22)", () => {
  const log = () => {
    const warns: string[] = [];
    return { warns, log: { info() {}, warn(m: string) { warns.push(m); }, error() {} } };
  };

  it("addressNetwork reads the ZIP-316 prefix", () => {
    expect(addressNetwork(TEST_UA)).toBe("testnet");
    expect(addressNetwork(MAIN_UA)).toBe("mainnet");
    expect(addressNetwork("uregtest1abc")).toBe("regtest");
    expect(addressNetwork("tmABC")).toBeNull();
  });

  const addrCalls = () => srv.calls.filter((c) => c.method === "z_getaddressforaccount").map((c) => c.params);

  it("reads getblockchaininfo chain first and derives no address when it is there", async () => {
    srv.on("getblockchaininfo", () => ({ chain: "test", blocks: 1, headers: 1 }));
    srv.on("z_getaddressforaccount", () => ({ address: TEST_UA }));
    const l = log();
    await assertZecdNetworks({ cfg: { NETWORK: "testnet" }, watch: mk(), escrow: mk(), log: l.log });
    expect(addrCalls()).toEqual([]);
    expect(l.warns).toEqual([]);
    srv.on("getblockchaininfo", () => ({ chain: "main", blocks: 1, headers: 1 }));
    await expect(assertZecdNetworks({ cfg: { NETWORK: "testnet" }, watch: mk(), escrow: null, log: l.log }))
      .rejects.toThrow(/watch-only wallet \(ZECD_URL\) serves the mainnet chain \("main"\) but NETWORK=testnet\. .*Refusing to start/);
    await assertZecdNetworks({ cfg: { NETWORK: "mainnet" }, watch: mk("mainnet"), escrow: null, log: l.log });
    srv.on("getblockchaininfo", () => ({ chain: "regtest", blocks: 1 }));
    await expect(assertZecdNetworks({ cfg: { NETWORK: "testnet" }, watch: mk(), escrow: null, log: l.log })).rejects.toThrow(/serves the regtest chain/);
  });

  it("without chain (method missing), passes when the address prefix matches NETWORK, on index 1 (never a pass or deal)", async () => {
    srv.on("z_getaddressforaccount", () => ({ address: TEST_UA }));
    const l = log();
    await assertZecdNetworks({ cfg: { NETWORK: "testnet" }, watch: mk(), escrow: mk(), log: l.log });
    expect(addrCalls()).toEqual([[0, ["orchard"], 1], [0, ["orchard"], 1]]);
    expect(l.warns).toEqual([]);
  });

  it("refuses to start on the wrong network, naming the setting and the prefix but not the address", async () => {
    srv.on("z_getaddressforaccount", () => ({ address: MAIN_UA }));
    const l = log();
    const err = await assertZecdNetworks({ cfg: { NETWORK: "testnet" }, watch: mk(), escrow: null, log: l.log }).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toMatch(/watch-only wallet \(ZECD_URL\) hands out mainnet addresses \("u1…"\) but NETWORK=testnet/);
    expect((err as Error).message).toMatch(/Refusing to start/);
    expect((err as Error).message).not.toContain(MAIN_UA);

    srv.on("z_getaddressforaccount", () => ({ address: TEST_UA }));
    await expect(assertZecdNetworks({ cfg: { NETWORK: "mainnet" }, watch: mk("mainnet"), escrow: null, log: l.log }))
      .rejects.toThrow(/testnet addresses \("utest1…"\) but NETWORK=mainnet/);
  });

  it("checks the escrow too; a zecd that does not answer only warns; in-memory wallets are skipped", async () => {
    let n = 0;
    srv.on("z_getaddressforaccount", () => (n++ === 0 ? { address: TEST_UA } : { address: MAIN_UA }));
    const l = log();
    await expect(assertZecdNetworks({ cfg: { NETWORK: "testnet" }, watch: mk(), escrow: mk(), log: l.log })).rejects.toThrow(/escrow wallet \(ESCROW_ZECD_URL\)/);

    const dead = createZecdClient({ url: "http://127.0.0.1:9/", user: "u", password: "p", account: 0, network: "testnet", timeoutMs: 500 });
    await assertZecdNetworks({ cfg: { NETWORK: "testnet" }, watch: dead, escrow: null, log: l.log });
    expect(l.warns).toEqual(["zecd network check skipped: the wallet did not answer"]);

    // An RPC error (index 1 generated earlier with other receivers: zecd -4) is a failed check, not silence.
    srv.on("z_getaddressforaccount", () => { throw rpcError(-4, "Error: address at diversifier index 1 was already generated with different receiver types."); });
    l.warns.length = 0;
    await assertZecdNetworks({ cfg: { NETWORK: "testnet" }, watch: mk(), escrow: null, log: l.log });
    expect(l.warns).toEqual(["zecd wallet network check failed"]);

    const k = makeTestKit();
    const calls: number[] = [];
    k.watch.addressAt = async (i) => { calls.push(i); return MAIN_UA; };
    await assertZecdNetworks(k.ctx); // MemZecd is simulated
    expect(calls).toEqual([]);
  });
});

describe("every address is checked against NETWORK (G22), so a skipped startup check moves no money", () => {
  it("addressAt refuses an address of the other network and names only its prefix", async () => {
    srv.on("z_getaddressforaccount", () => ({ address: MAIN_UA }));
    const err = await mk("testnet").addressAt(1001).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ZecdNetworkError);
    expect((err as Error).message).toBe('zecd hands out mainnet addresses ("u1…") but NETWORK=testnet; refusing to use it');
    expect((err as Error).message).not.toContain(MAIN_UA);
    await expect(mk("mainnet").addressAt(1001)).resolves.toBe(MAIN_UA);
    srv.on("z_getaddressforaccount", () => ({ address: "ztestsapling1" + "q".repeat(60) }));
    await expect(mk("testnet").addressAt(1001)).rejects.toThrow(/unknown addresses/);
  });

  it("sendMany sends nothing from a wallet of the other network, and asks again after a failure", async () => {
    srv.on("z_getaddressforaccount", () => ({ address: MAIN_UA }));
    srv.on("z_sendmany", () => "opid-1");
    const c = mk("testnet");
    await expect(c.sendMany([{ address: TEST_UA, zat: 1000, memo: "" }])).rejects.toBeInstanceOf(ZecdNetworkError);
    expect(srv.calls.some((x) => x.method === "z_sendmany")).toBe(false);
    srv.on("z_getaddressforaccount", () => ({ address: TEST_UA }));
    await expect(c.sendMany([{ address: TEST_UA, zat: 1000, memo: "" }])).resolves.toEqual({ opid: "opid-1" });
    expect(srv.calls.filter((x) => x.method === "z_getaddressforaccount")).toHaveLength(2); // the failure was not kept
  });
});

describe("scan lag in health (G22)", () => {
  it("is the chain tip minus the scanned height; null when zecd is down or chainInfo fails", async () => {
    const k = makeTestKit();
    expect((await health(k.ctx)).zecd).toEqual({ ok: true, height: 3_200_000, lag: null, simulated: true }); // the in-memory chain knows no tip
    k.watch.lagBlocks = 0;
    expect((await health(k.ctx)).zecd).toEqual({ ok: true, height: 3_200_000, lag: 0, simulated: true });
    k.watch.lagBlocks = 7;
    expect((await health(k.ctx)).zecd).toEqual({ ok: true, height: 3_200_000, lag: 7, simulated: true });
    k.watch.chainInfo = async () => ({ scanned: 3_200_000, tip: null });
    expect((await health(k.ctx)).zecd.lag).toBeNull();
    k.watch.chainInfo = async () => { throw new Error("down"); };
    expect((await health(k.ctx)).zecd).toEqual({ ok: true, height: 3_200_000, lag: null, simulated: true });
    k.watch.blockCount = async () => { throw new Error("down"); };
    expect((await health(k.ctx)).zecd).toEqual({ ok: false, height: null, lag: null, simulated: true });
  });
});
