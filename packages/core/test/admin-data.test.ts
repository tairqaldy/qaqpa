// What the rebuilt dashboard reads: each deal's payout (GET /api/admin/deals), each plan's members now
// (GET /api/admin/plans), the renewal mark on ledger rows (GET /api/admin/ledger), and the demo transfer step.
import { describe, expect, it } from "vitest";
import { makeTestKit, type TestKit } from "../src/testing.ts";
import {
  abandonUnminedPayout, acceptDeal, confirmReceived, createDeal, dealById, dealDeadlines, listDealsAdmin, markDelivered,
  resolveDispute, runPayouts, settleDeals, simulateDeal, verifyDeals, type DealTerms,
} from "../src/deals.ts";
import { createPass, createPlan, listPlansAdmin, settlePasses } from "../src/passes.ts";
import { bumpSimulatedConfirmations, pollWallet } from "../src/receipts.ts";
import { ledgerRows, summary } from "../src/ledger.ts";
import { all, run } from "../src/db.ts";
import { quoteZat } from "../src/money.ts";

const H = 3600, DAY = 86400, PRICE = 5_000_000, SELLER = "1001", BUYER = "2002";
const addr = (k: TestKit, i: number) => k.watch.addressAt(9000 + i);
const svc = (k: TestKit): DealTerms => ({ kind: "service", assetRef: null, what: "x", priceZat: PRICE, deliverBy: k.clock.now() + 24 * H, acceptance: "buyer_confirms", lang: "en" });
const channel = (k: TestKit): DealTerms => ({ kind: "tg_channel", assetRef: "@demo_channel", what: "x", priceZat: PRICE, deliverBy: k.clock.now() + 24 * H, acceptance: "bot_owner_check", lang: "en" });
async function tick(k: TestKit) { await pollWallet(k.ctx, "escrow"); await settleDeals(k.ctx); await verifyDeals(k.ctx); dealDeadlines(k.ctx); await runPayouts(k.ctx); }
const row = (k: TestKit, id: number) => listDealsAdmin(k.ctx).find((d) => d.id === id)!;

async function paidService(k: TestKit) {
  const d = await createDeal(k.ctx, { role: "seller", tgUserId: SELLER, terms: svc(k), address: await addr(k, 1) });
  await acceptDeal(k.ctx, d.buyerToken, { address: await addr(k, 2), tgUserId: BUYER });
  k.escrow.receive(dealById(k.ctx, d.dealId)!.addr_index, PRICE); k.escrow.mine(1);
  await tick(k);
  return d;
}

describe("GET /api/admin/deals: payout", () => {
  it("none, then sent with its txid and confirmed for a released deal", async () => {
    const k = makeTestKit({ DEMO_MODE: false });
    const d = await paidService(k);
    expect(row(k, d.dealId)).toMatchObject({ status: "in_progress", payout: { kind: null, status: "none", txid: null, abandonable: false } });
    markDelivered(k.ctx, d.sellerToken, "ok", { tgUserId: SELLER });
    confirmReceived(k.ctx, d.buyerToken, { tgUserId: BUYER });
    expect(row(k, d.dealId)).toMatchObject({ status: "verified", payout: { kind: null, status: "none" } }); // the next run decides it
    await tick(k);
    const txid = k.escrow.sent[0]!.txid;
    expect(row(k, d.dealId)).toMatchObject({ status: "releasing", payout: { kind: "release", status: "sent", txid, abandonable: false } });
    k.escrow.mine(1); await tick(k);
    expect(row(k, d.dealId)).toMatchObject({ status: "released", payout: { kind: "release", status: "confirmed", txid, abandonable: false } });
  });

  it("refund kind for a refunded deal", async () => {
    const k = makeTestKit({ DEMO_MODE: false });
    k.tg.addChat({ id: "-100500", title: "Demo", username: "demo_channel", members: 10, ownerId: SELLER, botIsAdmin: true });
    const d = await createDeal(k.ctx, { role: "seller", tgUserId: SELLER, terms: channel(k), address: await addr(k, 1) });
    await acceptDeal(k.ctx, d.buyerToken, { address: await addr(k, 2), tgUserId: BUYER });
    k.escrow.receive(dealById(k.ctx, d.dealId)!.addr_index, PRICE); k.escrow.mine(1);
    await tick(k);
    k.clock.advance(25 * H);
    await tick(k);
    expect(row(k, d.dealId).payout).toMatchObject({ kind: "refund", status: "sent", txid: k.escrow.sent[0]!.txid });
    k.escrow.mine(1); await tick(k);
    expect(row(k, d.dealId)).toMatchObject({ status: "refunded", payout: { kind: "refund", status: "confirmed", txid: k.escrow.sent[0]!.txid } });
  });

  it("a decided payout reads pending; handed to zecd without a txid it reads sending", async () => {
    const k = makeTestKit({ DEMO_MODE: false });
    const d = await paidService(k);
    run(k.ctx.db, "INSERT INTO deal_payouts(deal_id, kind, to_ua, zat, memo, status, created_at) VALUES (?, 'refund', 'utest1x', 1, 'm', 'pending', ?)", d.dealId, k.clock.now());
    expect(row(k, d.dealId).payout).toEqual({ kind: "refund", status: "pending", txid: null, abandonable: false });
    run(k.ctx.db, "UPDATE deal_payouts SET kind = 'release', status = 'sending' WHERE deal_id = ?", d.dealId);
    expect(row(k, d.dealId).payout).toEqual({ kind: "release", status: "sending", txid: null, abandonable: false });
    run(k.ctx.db, "UPDATE deal_payouts SET status = 'pending', opid = 'opid-1' WHERE deal_id = ?", d.dealId);
    expect(row(k, d.dealId).payout.status).toBe("sending");
  });

  it("an unmined payout becomes abandonable after 3 hours; abandoned it is failed with no txid, and a retry is pending", async () => {
    const k = makeTestKit({ DEMO_MODE: false });
    const d = await paidService(k);
    markDelivered(k.ctx, d.sellerToken, "ok", { tgUserId: SELLER });
    confirmReceived(k.ctx, d.buyerToken, { tgUserId: BUYER });
    let first: string | null = null;
    const orig = k.escrow.txConfirmations.bind(k.escrow);
    k.escrow.txConfirmations = async (txid: string) => (txid === first ? 0 : orig(txid));
    await tick(k);
    first = k.escrow.sent[0]!.txid;
    expect(row(k, d.dealId).payout).toEqual({ kind: "release", status: "sent", txid: first, abandonable: false });
    for (let i = 0; i < 4; i++) { k.clock.advance(H); await tick(k); }
    expect(row(k, d.dealId).payout).toEqual({ kind: "release", status: "sent", txid: first, abandonable: true });
    await abandonUnminedPayout(k.ctx, d.dealId);
    expect(row(k, d.dealId).payout).toEqual({ kind: "release", status: "failed", txid: null, abandonable: false });
    resolveDispute(k.ctx, d.dealId, "retry_payout");
    expect(row(k, d.dealId).payout).toEqual({ kind: "release", status: "pending", txid: null, abandonable: false });
  });

  it("a payout that left the chain is failed", async () => {
    const k = makeTestKit({ DEMO_MODE: false });
    const d = await paidService(k);
    markDelivered(k.ctx, d.sellerToken, "ok", { tgUserId: SELLER });
    confirmReceived(k.ctx, d.buyerToken, { tgUserId: BUYER });
    let first: string | null = null;
    const orig = k.escrow.txConfirmations.bind(k.escrow);
    k.escrow.txConfirmations = async (txid: string) => (txid === first ? -1 : orig(txid));
    await tick(k);
    first = k.escrow.sent[0]!.txid;
    await tick(k);
    expect(row(k, d.dealId)).toMatchObject({ status: "releasing", payout: { kind: "release", status: "failed", txid: null, abandonable: false } });
  });
});

describe("GET /api/admin/plans: activeMembers", () => {
  it("counts passes open now per plan, by the summary's rule", async () => {
    const k = makeTestKit();
    const now = k.clock.now();
    await createPlan(k.ctx, { slug: "club", title: "Club", chatId: "-1001", priceTiyn: 200_000, periodSec: 30 * DAY, graceSec: 2 * DAY, maxPeriods: 12 });
    await createPlan(k.ctx, { slug: "empty", title: "Empty", chatId: "-1001", priceTiyn: 100_000, periodSec: 30 * DAY, graceSec: 0, maxPeriods: 1 });
    const club = all<{ id: number }>(k.ctx.db, "SELECT id FROM plans WHERE slug = 'club'")[0]!.id;
    const seed = (i: number, status: string, expiresAt: number | null) =>
      run(k.ctx.db, "INSERT INTO passes(plan_id, addr_index, address, token, status, expires_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)",
        club, 5000 + i, `utest1a${i}`, `tok${i}`, status, expiresAt, now, now);
    seed(1, "active", now + DAY);   // open
    seed(2, "active", null);        // forever
    seed(3, "grace", now - H);      // in grace: still open
    seed(4, "active", now - 1);     // past expiry, not moved yet: closed
    seed(5, "expired", now - DAY);  // closed
    seed(6, "awaiting", null);      // not paid
    const plans = listPlansAdmin(k.ctx);
    expect(plans.map((p) => [p.slug, p.activeMembers])).toEqual([["club", 3], ["empty", 0]]);
    expect(plans.reduce((a, p) => a + p.activeMembers, 0)).toBe(summary(k.ctx, "2026-12").activeMembers);
    expect(plans[0]).toMatchObject({ slug: "club", title: "Club", periodDays: 30, graceDays: 2, maxPeriods: 12 });
  });
});

describe("GET /api/admin/ledger: renewal", () => {
  const PRICE_T = 200_000;
  const ZAT = quoteZat(PRICE_T, 678_870_000, 465_590_000);

  it("a first payment is false, the payment that renews the pass is true, deal fees are null", async () => {
    const k = makeTestKit();
    await createPlan(k.ctx, { slug: "insider", title: "Insider KZ", chatId: "-1001", priceTiyn: PRICE_T, periodSec: 30 * DAY, graceSec: 2 * DAY, maxPeriods: 12 });
    const p = await createPass(k.ctx, { planSlug: "insider" });
    const idx = all<{ addr_index: number }>(k.ctx.db, "SELECT addr_index FROM passes WHERE token = ?", p.token)[0]!.addr_index;
    k.watch.receive(idx, ZAT); k.watch.mine(1);
    await pollWallet(k.ctx, "watch"); await settlePasses(k.ctx);
    k.clock.advance(DAY);
    k.watch.receive(idx, ZAT); k.watch.mine(1);
    await pollWallet(k.ctx, "watch"); await settlePasses(k.ctx);
    const rows = ledgerRows(k.ctx, "2026-12-01", "2026-12-31").filter((r) => r.source === "pass");
    expect(rows.map((r) => r.renewal)).toEqual([false, true]);
    expect(rows.filter((r) => r.renewal).length).toBe(summary(k.ctx, "2026-12").renewals);

    const d = await paidService(k); // a released deal: its fee is a ledger row with renewal null
    markDelivered(k.ctx, d.sellerToken, "ok", { tgUserId: SELLER });
    confirmReceived(k.ctx, d.buyerToken, { tgUserId: BUYER });
    await tick(k); k.escrow.mine(1); await tick(k);
    const fee = ledgerRows(k.ctx, "2026-12-01", "2026-12-31").find((r) => r.source === "deal_fee")!;
    expect(fee.renewal).toBeNull();
  });

  it("rows applied before the column existed are estimated from the pass.renewed events", async () => {
    const k = makeTestKit();
    await createPlan(k.ctx, { slug: "insider", title: "Insider KZ", chatId: "-1001", priceTiyn: PRICE_T, periodSec: 30 * DAY, graceSec: 2 * DAY, maxPeriods: 12 });
    const p = await createPass(k.ctx, { planSlug: "insider" });
    const idx = all<{ addr_index: number }>(k.ctx.db, "SELECT addr_index FROM passes WHERE token = ?", p.token)[0]!.addr_index;
    for (let i = 0; i < 2; i++) {
      k.watch.receive(idx, ZAT); k.watch.mine(1);
      await pollWallet(k.ctx, "watch"); await settlePasses(k.ctx);
      k.clock.advance(DAY);
    }
    run(k.ctx.db, "UPDATE receipts SET renewal = NULL");
    expect(ledgerRows(k.ctx, "2026-12-01", "2026-12-31").map((r) => r.renewal)).toEqual([false, true]);
    // A renewal applied after the column existed is exact, and its event is not paired with an older row.
    k.watch.receive(idx, ZAT); k.watch.mine(1);
    await pollWallet(k.ctx, "watch"); await settlePasses(k.ctx);
    const rows = ledgerRows(k.ctx, "2026-12-01", "2026-12-31");
    expect(rows.map((r) => r.renewal)).toEqual([false, true, true]);
    expect(rows.filter((r) => r.renewal).length).toBe(summary(k.ctx, "2026-12").renewals);
  });

  it("the estimate pairs each pass.renewed event with one row: part payments and a credit top-up stay false", async () => {
    const k = makeTestKit();
    await createPlan(k.ctx, { slug: "insider", title: "Insider KZ", chatId: "-1001", priceTiyn: PRICE_T, periodSec: 30 * DAY, graceSec: 2 * DAY, maxPeriods: 12 });
    const p = await createPass(k.ctx, { planSlug: "insider" });
    const idx = all<{ addr_index: number }>(k.ctx.db, "SELECT addr_index FROM passes WHERE token = ?", p.token)[0]!.addr_index;
    const pay = async (zat: number, wait: number) => {
      k.watch.receive(idx, zat); k.watch.mine(1);
      await pollWallet(k.ctx, "watch"); await settlePasses(k.ctx);
      k.clock.advance(wait);
    };
    const half = Math.floor(ZAT / 2);
    await pay(half, H);              // part payment: pass.partial
    await pay(ZAT - half, H);        // completes the first purchase: pass.activated
    await pay(Math.floor(ZAT / 10), DAY); // credit toward the next period on an active pass: no event
    await pay(ZAT, H);               // renews: pass.renewed
    const types = all<{ type: string }>(k.ctx.db,
      "SELECT type FROM events WHERE type IN ('pass.partial', 'pass.activated', 'pass.renewed') ORDER BY id").map((e) => e.type);
    expect(types).toEqual(["pass.partial", "pass.activated", "pass.renewed"]);
    const exact = ledgerRows(k.ctx, "2026-12-01", "2026-12-31").map((r) => r.renewal);
    expect(exact).toEqual([false, false, false, true]);
    run(k.ctx.db, "UPDATE receipts SET renewal = NULL");
    expect(ledgerRows(k.ctx, "2026-12-01", "2026-12-31").map((r) => r.renewal)).toEqual(exact);
    expect(summary(k.ctx, "2026-12").renewals).toBe(1);
  });
});

describe("demo: simulated ownership transfer", () => {
  it("moves the channel sale to verified in the same call, and the next run releases it", async () => {
    const k = makeTestKit();
    k.tg.addChat({ id: "-100500", title: "Demo", username: "demo_channel", members: 10, ownerId: SELLER, botIsAdmin: true });
    const d = await createDeal(k.ctx, { role: "seller", tgUserId: SELLER, terms: channel(k), address: await addr(k, 1) });
    await acceptDeal(k.ctx, d.buyerToken, { address: await addr(k, 2), tgUserId: BUYER });
    await expect(simulateDeal(k.ctx, d.sellerToken, "transfer")).rejects.toMatchObject({ code: "conflict" });
    await simulateDeal(k.ctx, d.buyerToken, "payment");
    k.clock.advance(6); bumpSimulatedConfirmations(k.ctx, 5);
    await tick(k);
    expect(dealById(k.ctx, d.dealId)!.status).toBe("awaiting_transfer");
    await simulateDeal(k.ctx, d.sellerToken, "transfer");
    expect(dealById(k.ctx, d.dealId)!.status).toBe("verified");
    expect(all<{ type: string }>(k.ctx.db, "SELECT type FROM events WHERE deal_id = ? AND type = 'owner_checked'", d.dealId)).toHaveLength(1);
    await expect(simulateDeal(k.ctx, d.sellerToken, "transfer")).rejects.toMatchObject({ code: "conflict" });
    await tick(k);
    expect(k.escrow.sent).toHaveLength(1);
  });
});
