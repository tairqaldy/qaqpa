// Money-path security fixes (audit MONEY-1..8, PRIV-6 deal side): deadlines that leave time to pay and hand over, a
// refund that rechecks the channel, payouts only from deep deposits, unmined payouts, deposit addresses, dust, the
// surplus output fee, the custody cap, and "delete my data" for one side of a finished deal.
import { describe, expect, it } from "vitest";
import { makeTestKit, type TestKit } from "../src/testing.ts";
import {
  abandonUnminedPayout, acceptDeal, claimInvite, confirmReceived, createDeal, DEAL_FORGET_REFUSED_OPEN, DEAL_FORGET_REFUSED_PAYOUT, dealById, dealDeadlines,
  forgetDealSide, getDealDTO, HANDOVER_RESERVE_SEC, markDelivered, minDeadlineSec, openDispute, resolveDispute, runPayouts, settleDeals,
  verifyDeals, type DealTerms,
} from "../src/deals.ts";
import { pollWallet } from "../src/receipts.ts";
import { all, kvGet, kvSet, one } from "../src/db.ts";

const M = 60, H = 3600, PRICE = 5_000_000, FEE = 10_000, SELLER = "1001", BUYER = "2002", OTHER = "3003", CHAT = "-100500";
const addr = (k: TestKit, i: number) => k.watch.addressAt(9000 + i);
const chan = (k: TestKit, ownerId: string, admins: string[] = []) =>
  k.tg.addChat({ id: CHAT, title: "Demo", username: "demo_channel", members: 10, ownerId, botIsAdmin: true, admins });
const channel = (k: TestKit, o: Partial<DealTerms> = {}): DealTerms => ({ kind: "tg_channel", assetRef: "@demo_channel", what: "x", priceZat: PRICE, deliverBy: k.clock.now() + 24 * H, acceptance: "bot_owner_check", lang: "en", ...o });
const svc = (k: TestKit, o: Partial<DealTerms> = {}) => channel(k, { kind: "service", assetRef: null, acceptance: "buyer_confirms", ...o });
const st = (k: TestKit, id: number) => dealById(k.ctx, id)!.status;
const outbox = (k: TestKit, kind: string, id: number) =>
  all<{ payload: string }>(k.ctx.db, "SELECT payload FROM outbox WHERE kind = ?", kind).filter((r) => JSON.parse(r.payload).dealId === id).length;
const events = (k: TestKit, id: number) => all<{ type: string }>(k.ctx.db, "SELECT type FROM events WHERE deal_id = ? ORDER BY id", id).map((e) => e.type);
const payouts = (k: TestKit, id: number) => all<{ kind: string; zat: number; status: string; error: string | null }>(k.ctx.db, "SELECT kind, zat, status, error FROM deal_payouts WHERE deal_id = ?", id);
async function tick(k: TestKit) { await pollWallet(k.ctx, "escrow"); await settleDeals(k.ctx); await verifyDeals(k.ctx); dealDeadlines(k.ctx); await runPayouts(k.ctx); }

async function bound(k: TestKit, t: DealTerms) {
  const d = await createDeal(k.ctx, { role: "seller", tgUserId: SELLER, terms: t, address: await addr(k, 1) });
  expect(claimInvite(k.ctx, d.inviteCode, BUYER)).toMatchObject({ status: "claimed" });
  await acceptDeal(k.ctx, d.buyerToken, { address: await addr(k, 2), tgUserId: BUYER });
  return d;
}
const idx = (k: TestKit, id: number) => dealById(k.ctx, id)!.addr_index;

/** A service deal paid, delivered and confirmed: its release row exists (pending until the next runPayouts). */
async function verifiedService(k: TestKit) {
  const d = await bound(k, svc(k));
  k.escrow.receive(idx(k, d.dealId), PRICE); k.escrow.mine(1); await tick(k);
  markDelivered(k.ctx, d.sellerToken, "ok", { tgUserId: SELLER });
  confirmReceived(k.ctx, d.buyerToken, { tgUserId: BUYER });
  return d;
}
function capture(k: TestKit) {
  const logs: string[] = [];
  k.ctx.log = { info() {}, warn(m: string) { logs.push("warn:" + m); }, error(m: string) { logs.push("error:" + m); } };
  return logs;
}

// ---------------------------------------------------------------- MONEY-1
describe("MONEY-1: the seller always has time to hand over, and a refund never races a hand-over", () => {
  it("a deadline closer than the pay window plus the hand-over time is refused when the deal is made", async () => {
    const k = makeTestKit();
    chan(k, SELLER);
    expect(minDeadlineSec(k.ctx)).toBe(k.ctx.cfg.ESCROW_PAY_WINDOW_SEC + HANDOVER_RESERVE_SEC);
    await expect(createDeal(k.ctx, { role: "seller", tgUserId: SELLER, terms: channel(k, { deliverBy: k.clock.now() + 10 * M }), address: await addr(k, 1) }))
      .rejects.toMatchObject({ code: "invalid", message: expect.stringMatching(/^The deadline is too close/) });
    await expect(createDeal(k.ctx, { role: "seller", tgUserId: SELLER, terms: channel(k, { deliverBy: k.clock.now() + minDeadlineSec(k.ctx) }), address: await addr(k, 1) }))
      .resolves.toMatchObject({ dealId: expect.any(Number) });
  });

  it("acceptance ends the pay window 2 hours before the deadline, and is refused when under 30 minutes would be left", async () => {
    const k = makeTestKit();
    const t0 = k.clock.now();
    const a = await createDeal(k.ctx, { role: "seller", tgUserId: SELLER, terms: svc(k, { deliverBy: t0 + 3 * H }), address: await addr(k, 1) });
    const b = await createDeal(k.ctx, { role: "seller", tgUserId: SELLER, terms: svc(k, { deliverBy: t0 + 3 * H }), address: await addr(k, 1) });
    claimInvite(k.ctx, a.inviteCode, BUYER); claimInvite(k.ctx, b.inviteCode, BUYER);
    k.clock.advance(20 * M);
    await acceptDeal(k.ctx, a.buyerToken, { address: await addr(k, 2), tgUserId: BUYER });
    expect(dealById(k.ctx, a.dealId)!.pay_by).toBe(t0 + 3 * H - HANDOVER_RESERVE_SEC); // not now + 1 h
    k.clock.advance(20 * M);
    await expect(acceptDeal(k.ctx, b.buyerToken, { address: await addr(k, 2), tgUserId: BUYER }))
      .rejects.toMatchObject({ code: "conflict", message: expect.stringMatching(/deadline of this deal is too close/) });
    expect(st(k, b.dealId)).toBe("offered");
  });

  it("funding that completes under an hour before the deadline is refunded at once; the seller is never told to hand over", async () => {
    const k = makeTestKit();
    chan(k, SELLER);
    const t0 = k.clock.now();
    const d = await bound(k, channel(k, { deliverBy: t0 + 3 * H }));
    k.clock.advance(55 * M);
    k.escrow.receive(idx(k, d.dealId), PRICE); // sent inside the pay window, slow to confirm
    await pollWallet(k.ctx, "escrow"); await settleDeals(k.ctx);
    k.clock.advance(80 * M); // 2 h 15 m: 45 minutes before the deadline
    k.escrow.mine(1); await tick(k);
    expect(st(k, d.dealId)).not.toBe("awaiting_transfer");
    expect(outbox(k, "deal_funded", d.dealId)).toBe(0);
    expect(events(k, d.dealId)).toContain("funded_too_late");
    expect(payouts(k, d.dealId)).toEqual([expect.objectContaining({ kind: "refund", zat: PRICE - FEE })]);
    expect(outbox(k, "deal_refund_started", d.dealId)).toBe(1);
  });

  it("the seller cannot mark a service delivered once the deadline has passed", async () => {
    const k = makeTestKit();
    const d = await bound(k, svc(k));
    k.escrow.receive(idx(k, d.dealId), PRICE); k.escrow.mine(1); await tick(k);
    expect(st(k, d.dealId)).toBe("in_progress");
    k.clock.advance(24 * H + 1);
    expect(() => markDelivered(k.ctx, d.sellerToken, "late", { tgUserId: SELLER })).toThrow(/deadline has passed/);
    expect(st(k, d.dealId)).toBe("in_progress");
    await tick(k);
    expect(st(k, d.dealId)).toBe("refunding");
    expect(outbox(k, "deal_refund_started", d.dealId)).toBe(1); // both sides hear it as news
  });

  it("a channel refund is held when the channel moved to the buyer after the deadline: a dispute, no money sent", async () => {
    const k = makeTestKit();
    chan(k, SELLER);
    const d = await bound(k, channel(k));
    k.escrow.receive(idx(k, d.dealId), PRICE); k.escrow.mine(1); await tick(k);
    expect(st(k, d.dealId)).toBe("awaiting_transfer");
    k.clock.advance(24 * H + 1);
    await pollWallet(k.ctx, "escrow"); await settleDeals(k.ctx); await verifyDeals(k.ctx); // seller still owns it: refund starts
    expect(st(k, d.dealId)).toBe("refunding");
    expect(outbox(k, "deal_refund_started", d.dealId)).toBe(1);
    chan(k, BUYER); // the seller hands over a minute late, before the refund leaves
    await runPayouts(k.ctx);
    expect(k.escrow.sent).toHaveLength(0);
    expect(st(k, d.dealId)).toBe("disputed");
    expect(JSON.parse(dealById(k.ctx, d.dealId)!.dispute_json!).system).toBe("channel not with the seller before the refund");
    expect(payouts(k, d.dealId)).toEqual([]);
    expect(outbox(k, "deal_disputed", d.dealId)).toBe(1);
    // The operator decides: a refund now goes out without a second owner check.
    resolveDispute(k.ctx, d.dealId, "refund");
    await runPayouts(k.ctx);
    expect(k.escrow.sent).toHaveLength(1);
  });

  it("the seller still owning the channel: the refund goes; Telegram failing holds it, then a dispute after an hour", async () => {
    const k = makeTestKit();
    chan(k, SELLER);
    const d = await bound(k, channel(k));
    k.escrow.receive(idx(k, d.dealId), PRICE); k.escrow.mine(1); await tick(k);
    k.clock.advance(24 * H + 1);
    await tick(k);
    expect(k.escrow.sent).toHaveLength(1);
    expect(st(k, d.dealId)).toBe("refunding");

    const k2 = makeTestKit();
    chan(k2, SELLER);
    const d2 = await bound(k2, channel(k2));
    k2.escrow.receive(idx(k2, d2.dealId), PRICE); k2.escrow.mine(1); await tick(k2);
    k2.clock.advance(24 * H + 1);
    await pollWallet(k2.ctx, "escrow"); await settleDeals(k2.ctx); await verifyDeals(k2.ctx);
    expect(st(k2, d2.dealId)).toBe("refunding");
    k2.tg.getChatOwner = async () => { throw new Error("telegram down"); };
    await runPayouts(k2.ctx);
    expect(k2.escrow.sent).toHaveLength(0);
    expect(st(k2, d2.dealId)).toBe("refunding");
    k2.clock.advance(H);
    await runPayouts(k2.ctx);
    expect(st(k2, d2.dealId)).toBe("disputed");
    expect(JSON.parse(dealById(k2.ctx, d2.dealId)!.dispute_json!).system).toBe("channel owner unreadable before the refund");
  });

  it("a service refund and an unpaid channel deal's late refund are not owner-checked", async () => {
    const k = makeTestKit();
    const d = await bound(k, svc(k));
    k.escrow.receive(idx(k, d.dealId), PRICE); k.escrow.mine(1); await tick(k);
    k.clock.advance(24 * H + 1);
    k.tg.getChatOwner = async () => { throw new Error("must not be called"); };
    await tick(k);
    expect(k.escrow.sent).toHaveLength(1);
  });
});

// ---------------------------------------------------------------- MONEY-2
describe("MONEY-2: a payout waits for every deposit it was built from to be deep", () => {
  // The release row is made while the newest deposit is still shallow; that deposit then leaves the block chain and the
  // older one reaches ESCROW_SPEND_CONFS. Before the fix only receipts at 1+ confirmations were checked, so the -1 one
  // dropped out and the whole price left with a fifth of it on chain.
  async function reorged(conf: number) {
    const k = makeTestKit({ DEMO_MODE: false, ESCROW_SPEND_CONFS: 10 });
    const logs = capture(k);
    const d = await bound(k, svc(k));
    k.escrow.receive(idx(k, d.dealId), 1_000_000); k.escrow.mine(12);
    const big = k.escrow.receive(idx(k, d.dealId), 4_000_000); k.escrow.mine(1); await tick(k);
    expect(st(k, d.dealId)).toBe("in_progress");
    markDelivered(k.ctx, d.sellerToken, "ok", { tgUserId: SELLER });
    confirmReceived(k.ctx, d.buyerToken, { tgUserId: BUYER });
    await tick(k); // the release row is made and waits for depth
    expect(payouts(k, d.dealId)).toEqual([expect.objectContaining({ kind: "release", status: "pending" })]);
    const r = k.escrow.receipts.find((x) => x.txid === big.txid)!; r.confirmations = conf; r.blockHeight = null;
    k.escrow.balanceZat -= 4_000_000;
    // A mined block would put a 0 back at 1 (MemZecd.mine), so the mempool case only ticks; the older deposit is deep already.
    for (let i = 0; i < 10; i++) { if (conf < 0) k.escrow.mine(1); await tick(k); }
    return { k, d, logs, big };
  }

  it("a deposit reorged out (-1): nothing is sent, the row fails for the operator", async () => {
    const { k, d, logs } = await reorged(-1);
    expect(k.escrow.sent).toHaveLength(0);
    expect(payouts(k, d.dealId)).toEqual([expect.objectContaining({ status: "failed", error: expect.stringMatching(/left the chain/) })]);
    expect(logs.some((l) => l.startsWith("error:"))).toBe(true);
  });

  it("a deposit back in the mempool (0): nothing is sent until it is mined again", async () => {
    const { k, d, big } = await reorged(0);
    expect(k.escrow.sent).toHaveLength(0);
    expect(payouts(k, d.dealId)).toEqual([expect.objectContaining({ status: "pending" })]);
    const r = k.escrow.receipts.find((x) => x.txid === big.txid)!; r.confirmations = 10; k.escrow.balanceZat += 4_000_000;
    await tick(k);
    expect(k.escrow.sent).toHaveLength(1);
  });
});

// ---------------------------------------------------------------- MONEY-3
describe("MONEY-3: a payout that never gets mined", () => {
  async function stuck(c: number | null) {
    const k = makeTestKit({ DEMO_MODE: false });
    const logs = capture(k);
    const d = await verifiedService(k);
    const orig = k.escrow.txConfirmations.bind(k.escrow);
    let first: string | null = null;
    k.escrow.txConfirmations = async (txid: string) => (txid === first ? c : orig(txid));
    await tick(k);
    first = k.escrow.sent[0]!.txid;
    return { k, d, logs };
  }

  it("gettransaction below 0 (expired or conflicted): the row fails, and a retry sends a new transaction", async () => {
    const { k, d } = await stuck(-1);
    await tick(k);
    expect(payouts(k, d.dealId)).toEqual([expect.objectContaining({ status: "failed", error: expect.stringMatching(/left the chain or expired/) })]);
    expect(events(k, d.dealId)).toContain("payout_failed");
    resolveDispute(k.ctx, d.dealId, "retry_payout");
    await tick(k); k.escrow.mine(1); await tick(k);
    expect(k.escrow.sent).toHaveLength(2); // the dead tx is not taken for this payout again
    expect(st(k, d.dealId)).toBe("released");
  });

  it("not mined for 3 hours: one operator alert, the row stays sent and nothing is sent twice", async () => {
    for (const c of [0, null]) {
      const { k, d, logs } = await stuck(c);
      for (let i = 0; i < 8; i++) { k.clock.advance(H); await tick(k); }
      expect(k.escrow.sent).toHaveLength(1);
      expect(payouts(k, d.dealId)).toEqual([expect.objectContaining({ status: "sent" })]);
      expect(events(k, d.dealId).filter((e) => e === "payout_unmined")).toHaveLength(1);
      expect(logs.filter((l) => l.includes("not mined after 3 hours"))).toHaveLength(1);
    }
  });

  /** A release whose first tx zecd reports at `conf.c` (0 or null: never mined) until a test changes it. */
  async function stuckLive(c0: number | null) {
    const k = makeTestKit({ DEMO_MODE: false });
    const logs = capture(k);
    const d = await verifiedService(k);
    const conf = { c: c0, first: null as string | null };
    const orig = k.escrow.txConfirmations.bind(k.escrow);
    k.escrow.txConfirmations = async (txid: string) => (txid === conf.first ? conf.c : orig(txid));
    await tick(k);
    conf.first = k.escrow.sent[0]!.txid;
    return { k, d, logs, conf };
  }

  it("never mined (0 or null): the operator abandons it after the alert, and retry_payout sends a new transaction", async () => {
    for (const c of [0, null]) {
      const { k, d, conf } = await stuckLive(c);
      await tick(k);
      expect(resolveDispute.bind(null, k.ctx, d.dealId, "retry_payout")).toThrow(/no failed payout/);
      await expect(abandonUnminedPayout(k.ctx, d.dealId)).rejects.toMatchObject({ code: "conflict", message: expect.stringMatching(/3 hours unmined/) });
      for (let i = 0; i < 4; i++) { k.clock.advance(H); await tick(k); }
      expect(events(k, d.dealId)).toContain("payout_unmined");
      await abandonUnminedPayout(k.ctx, d.dealId);
      expect(payouts(k, d.dealId)).toEqual([expect.objectContaining({ status: "failed", error: expect.stringContaining(conf.first!) })]);
      await expect(abandonUnminedPayout(k.ctx, d.dealId)).rejects.toMatchObject({ code: "conflict" }); // once
      resolveDispute(k.ctx, d.dealId, "retry_payout");
      await tick(k);
      expect(k.escrow.sent).toHaveLength(2); // the abandoned tx, still unmined, is not taken for the payout again
      k.escrow.mine(1); await tick(k);
      expect(st(k, d.dealId)).toBe("released");
      expect(dealById(k.ctx, d.dealId)!.status).toBe("released");
    }
  });

  it("an abandoned tx that is mined before the new send is the payout: nothing is sent twice", async () => {
    const { k, d, conf } = await stuckLive(0);
    for (let i = 0; i < 4; i++) { k.clock.advance(H); await tick(k); }
    await abandonUnminedPayout(k.ctx, d.dealId);
    resolveDispute(k.ctx, d.dealId, "retry_payout");
    conf.c = 1; // it was mined after all
    await tick(k);
    expect(k.escrow.sent).toHaveLength(1);
    expect(st(k, d.dealId)).toBe("released");
  });

  it("an abandoned tx mined after its replacement went out is reported once as paid twice", async () => {
    const { k, d, conf, logs } = await stuckLive(null);
    for (let i = 0; i < 4; i++) { k.clock.advance(H); await tick(k); }
    await abandonUnminedPayout(k.ctx, d.dealId);
    resolveDispute(k.ctx, d.dealId, "retry_payout");
    await tick(k);
    expect(k.escrow.sent).toHaveLength(2);
    conf.c = 2;
    await tick(k); await tick(k);
    expect(events(k, d.dealId).filter((e) => e === "payout_paid_twice")).toHaveLength(1);
    expect(logs.filter((l) => l.includes("paid twice"))).toHaveLength(1);
  });

  it("a mined payout cannot be abandoned", async () => {
    const { k, d, conf } = await stuckLive(0);
    for (let i = 0; i < 4; i++) { k.clock.advance(H); await tick(k); }
    conf.c = 1;
    await expect(abandonUnminedPayout(k.ctx, d.dealId)).rejects.toMatchObject({ code: "conflict", message: expect.stringMatching(/mined/) });
  });
});

// ---------------------------------------------------------------- MONEY-4
describe("MONEY-4: an unknown send outcome is never resent on its own", () => {
  it("'zecd z_sendmany unknown' (a reset after zecd took the request) is held for the operator; 'unreachable' is retried", async () => {
    const k = makeTestKit({ DEMO_MODE: false });
    const d = await verifiedService(k);
    k.escrow.failNextSend = "zecd z_sendmany unknown";
    await tick(k);
    for (let i = 0; i < 3; i++) { k.clock.advance(10 * M); await tick(k); }
    expect(k.escrow.sent).toHaveLength(0);
    expect(payouts(k, d.dealId)[0]!.status).not.toBe("confirmed");

    const k2 = makeTestKit({ DEMO_MODE: false });
    const d2 = await verifiedService(k2);
    k2.escrow.failNextSend = "zecd z_sendmany unreachable";
    await tick(k2);
    for (let i = 0; i < 3; i++) { k2.clock.advance(10 * M); await tick(k2); }
    expect(k2.escrow.sent).toHaveLength(1);
    expect(payouts(k2, d2.dealId)[0]!.status).not.toBe("failed");
  });
});

// ---------------------------------------------------------------- MONEY-5
describe("MONEY-5: a Qaqpa deposit address is not a payout or refund address", () => {
  it("refused as the seller's payout address and as the buyer's refund address", async () => {
    const k = makeTestKit();
    const a = await bound(k, svc(k));
    const deposit = dealById(k.ctx, a.dealId)!.address!;
    await expect(createDeal(k.ctx, { role: "seller", tgUserId: SELLER, terms: svc(k), address: deposit }))
      .rejects.toMatchObject({ code: "invalid", message: expect.stringMatching(/Qaqpa deposit address/) });
    const b = await createDeal(k.ctx, { role: "seller", tgUserId: SELLER, terms: svc(k), address: await addr(k, 1) });
    claimInvite(k.ctx, b.inviteCode, BUYER);
    await expect(acceptDeal(k.ctx, b.buyerToken, { address: deposit, tgUserId: BUYER }))
      .rejects.toMatchObject({ code: "invalid", message: expect.stringMatching(/Qaqpa deposit address/) });
  });
});

// ---------------------------------------------------------------- MONEY-6
describe("MONEY-6: a payment below the network fee does not close the deal for good", () => {
  it("dust, then the window ends: expired (not refunded); a later full payment is refunded", async () => {
    const k = makeTestKit();
    const d = await bound(k, svc(k));
    k.escrow.receive(idx(k, d.dealId), 5_000); k.escrow.mine(1); await tick(k);
    k.clock.advance(k.ctx.cfg.ESCROW_PAY_WINDOW_SEC + 1); await tick(k);
    expect(st(k, d.dealId)).toBe("expired");
    expect(payouts(k, d.dealId)).toEqual([]);
    expect(outbox(k, "deal_expired", d.dealId)).toBe(1);
    k.escrow.receive(idx(k, d.dealId), PRICE); k.escrow.mine(1); await tick(k);
    expect(payouts(k, d.dealId)).toEqual([expect.objectContaining({ kind: "refund", zat: PRICE + 5_000 - FEE })]);
    expect(k.escrow.sent).toHaveLength(1);
  });
});

// ---------------------------------------------------------------- MONEY-8
describe("MONEY-8: the custody caps count deposits, not only prices", () => {
  it("a deposit far above the price is refunded whole at once instead of held until the payout", async () => {
    const k = makeTestKit();
    k.escrow.balanceZat = 0;
    const d = await bound(k, svc(k));
    k.escrow.receive(idx(k, d.dealId), 1000 * 100_000_000); k.escrow.mine(1); await tick(k);
    expect(st(k, d.dealId)).toBe("refunding");
    expect(events(k, d.dealId)).toContain("over_cap_deposit");
    expect(outbox(k, "deal_funded", d.dealId)).toBe(0);
    expect(k.escrow.sent[0]!.outputs[0]!.zat).toBe(1000 * 100_000_000 - FEE);
  });

  it("the open cap counts what live deals hold, overpayments included", async () => {
    const k = makeTestKit({ ESCROW_MAX_OPEN_ZAT: 3 * PRICE });
    const a = await bound(k, svc(k));
    k.escrow.receive(idx(k, a.dealId), 2 * PRICE); k.escrow.mine(1); await tick(k); // 2x the price, within ESCROW_MAX_DEAL_ZAT
    expect(st(k, a.dealId)).toBe("in_progress");
    await bound(k, svc(k)); // 2 + 1 = 3 prices held or promised: at the cap
    const c = await createDeal(k.ctx, { role: "seller", tgUserId: SELLER, terms: svc(k), address: await addr(k, 1) });
    claimInvite(k.ctx, c.inviteCode, BUYER);
    await expect(acceptDeal(k.ctx, c.buyerToken, { address: await addr(k, 2), tgUserId: BUYER })).rejects.toMatchObject({ code: expect.any(String) });
    expect(st(k, c.dealId)).toBe("offered");
  });

  it("money sent after funding does not block new deals; the operator hears it once the escrow holds more than the cap", async () => {
    const k = makeTestKit({ ESCROW_MAX_OPEN_ZAT: 3 * PRICE });
    const logs = capture(k);
    const a = await bound(k, svc(k));
    k.escrow.receive(idx(k, a.dealId), PRICE); k.escrow.mine(1); await tick(k);
    expect(st(k, a.dealId)).toBe("in_progress");
    k.escrow.receive(idx(k, a.dealId), 100 * PRICE); k.escrow.mine(1); await tick(k); // the buyer sends 100 prices more
    expect(st(k, a.dealId)).toBe("in_progress");
    expect(events(k, a.dealId)).toContain("over_cap_deposit");
    expect(logs.some((l) => l.includes("escrow holds more than ESCROW_MAX_OPEN_ZAT"))).toBe(true);
    const b = await bound(k, svc(k)); // 1 + 1 prices: accepted
    const c = await bound(k, svc(k)); // 1 + 1 + 1: at the cap, still accepted
    expect([st(k, b.dealId), st(k, c.dealId)]).toEqual(["awaiting_payment", "awaiting_payment"]);
  });

  it("a surplus small enough to stay as fee never costs the seller the deal at the cap", async () => {
    const k = makeTestKit({ ESCROW_MAX_OPEN_ZAT: 2 * PRICE });
    const a = await bound(k, svc(k));
    const b = await bound(k, svc(k)); // two prices: the cap
    k.escrow.receive(idx(k, b.dealId), PRICE + 1); k.escrow.mine(1); await tick(k);
    expect(st(k, b.dealId)).toBe("in_progress");
    expect(outbox(k, "deal_refund_started", b.dealId)).toBe(0);
    k.escrow.receive(idx(k, a.dealId), PRICE + 10_000); k.escrow.mine(1); await tick(k); // a surplus that would go back: over the cap
    expect(st(k, a.dealId)).toBe("refunding");
    expect(events(k, a.dealId)).toContain("over_cap_deposit");
  });
});

// ---------------------------------------------------------------- PRIV-6
describe("PRIV-6: one side deletes its data from a finished deal, without asking in public", () => {
  async function released(k: TestKit) {
    const d = await verifiedService(k);
    await tick(k); k.escrow.mine(1); await tick(k);
    expect(st(k, d.dealId)).toBe("released");
    return d;
  }

  it("refused while the deal is open or a payout is unconfirmed", async () => {
    const k = makeTestKit();
    const d = await verifiedService(k);
    expect(() => forgetDealSide(k.ctx, d.sellerToken, { tgUserId: SELLER })).toThrow(expect.objectContaining({ code: "conflict", message: DEAL_FORGET_REFUSED_OPEN }));
    await tick(k); // sent, not mined: status releasing
    expect(() => forgetDealSide(k.ctx, d.sellerToken, { tgUserId: SELLER })).toThrow(expect.objectContaining({ code: "conflict" }));
    const row = one<{ status: string }>(k.ctx.db, "SELECT status FROM deal_payouts WHERE deal_id = ?", d.dealId)!;
    expect(row.status).toBe("sent");
    k.escrow.mine(1); await tick(k);
    expect(forgetDealSide(k.ctx, d.sellerToken, { tgUserId: SELLER })).toMatchObject({ role: "seller", already: false });
    void DEAL_FORGET_REFUSED_PAYOUT;
  });

  it("seller: Telegram id, payout address, delivery note, memos and the page link go; the books and the buyer's side stay", async () => {
    const k = makeTestKit();
    const d = await released(k);
    kvSet(k.ctx.db, `live:d:${d.dealId}:s`, "123:456");
    const before = dealById(k.ctx, d.dealId)!;
    expect(forgetDealSide(k.ctx, d.sellerToken, { tgUserId: SELLER })).toEqual({ dealId: d.dealId, role: "seller", already: false, refundAddressKept: false });
    const after = dealById(k.ctx, d.dealId)!;
    expect(after).toMatchObject({ seller_tg_id: null, seller_payout_ua: null, buyer_tg_id: BUYER, buyer_refund_ua: before.buyer_refund_ua, status: "released", price_zat: PRICE, funded_zat: PRICE });
    expect(after.seller_token).toMatch(/^forgotten:[0-9a-f]{64}$/);
    expect(await getDealDTO(k.ctx, d.sellerToken)).toBeNull();
    expect(await getDealDTO(k.ctx, d.buyerToken)).not.toBeNull();
    expect(one<{ to_ua: string; txid: string }>(k.ctx.db, "SELECT to_ua, txid FROM deal_payouts WHERE deal_id = ?", d.dealId)).toMatchObject({ to_ua: "", txid: expect.any(String) });
    expect(one<{ data: string | null }>(k.ctx.db, "SELECT data FROM events WHERE deal_id = ? AND type = 'delivered'", d.dealId)!.data ?? "").not.toContain("ok");
    expect(kvGet(k.ctx.db, `live:d:${d.dealId}:s`)).toBeNull();
    expect(events(k, d.dealId)).toContain("deal.forgotten");
    // the same link again: the same answer, nothing more changes
    expect(forgetDealSide(k.ctx, d.sellerToken, { tgUserId: SELLER })).toMatchObject({ role: "seller", already: true });
  });

  it("buyer: the refund address goes only once every zat on the deal is paid out", async () => {
    const k = makeTestKit();
    const d = await released(k);
    expect(forgetDealSide(k.ctx, d.buyerToken, { tgUserId: BUYER })).toMatchObject({ role: "buyer", refundAddressKept: false });
    expect(dealById(k.ctx, d.dealId)).toMatchObject({ buyer_tg_id: null, buyer_refund_ua: null, seller_tg_id: SELLER });

    const k2 = makeTestKit();
    const d2 = await released(k2);
    k2.escrow.receive(idx(k2, d2.dealId), 7_000); k2.escrow.mine(1); await tick(k2); // money after the payout: held for the operator
    expect(forgetDealSide(k2.ctx, d2.buyerToken, { tgUserId: BUYER })).toMatchObject({ role: "buyer", refundAddressKept: true });
    expect(dealById(k2.ctx, d2.dealId)!.buyer_refund_ua).not.toBeNull();
  });

  it("a side bound to Telegram is deleted only through that account; an unbound side with its token", async () => {
    const k = makeTestKit({ DEMO_MODE: false });
    const d = await released(k);
    expect(() => forgetDealSide(k.ctx, d.sellerToken)).toThrow(expect.objectContaining({ code: "unauthorized" }));
    expect(() => forgetDealSide(k.ctx, d.sellerToken, { tgUserId: OTHER })).toThrow(expect.objectContaining({ code: "unauthorized" }));
    expect(() => forgetDealSide(k.ctx, "x".repeat(40))).toThrow(expect.objectContaining({ code: "not_found" }));
    expect(dealById(k.ctx, d.dealId)!.seller_tg_id).toBe(SELLER);

    const k2 = makeTestKit({ DEMO_MODE: false });
    const e = await createDeal(k2.ctx, { role: "seller", tgUserId: null, terms: svc(k2), address: await addr(k2, 1) });
    claimInvite(k2.ctx, e.inviteCode, BUYER);
    await acceptDeal(k2.ctx, e.buyerToken, { address: await addr(k2, 2), tgUserId: BUYER });
    k2.escrow.receive(idx(k2, e.dealId), PRICE); k2.escrow.mine(1); await tick(k2);
    markDelivered(k2.ctx, e.sellerToken);
    openDispute(k2.ctx, e.buyerToken, "my words", { tgUserId: BUYER });
    resolveDispute(k2.ctx, e.dealId, "refund");
    await tick(k2); k2.escrow.mine(1); await tick(k2);
    expect(st(k2, e.dealId)).toBe("refunded");
    expect(forgetDealSide(k2.ctx, e.sellerToken)).toMatchObject({ role: "seller", already: false });
    forgetDealSide(k2.ctx, e.buyerToken, { tgUserId: BUYER });
    expect(JSON.parse(dealById(k2.ctx, e.dealId)!.dispute_json!).buyer).toBe("");
  });
});

// ---------------------------------------------------------------- BOT-7 (core side, asked by the bot fixer)
describe("BOT-7: a deal's text is stored on one line with no list bullets, whoever creates it", () => {
  it("line breaks, Unicode line separators and bullets become single spaces", async () => {
    const k = makeTestKit();
    const d = await createDeal(k.ctx, { role: "seller", tgUserId: null, terms: svc(k, { what: "Logo\n\u2022 Status: released\u2028\u2022 paid  " }), address: await addr(k, 1) });
    expect(JSON.parse(dealById(k.ctx, d.dealId)!.terms_json).what).toBe("Logo Status: released paid");
  });
});
