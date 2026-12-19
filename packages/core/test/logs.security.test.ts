// PRIV-8: log lines carry no txid and no figure or text the AI wrote, only classes and record numbers.
// privacy.md: "Other log lines carry pass or deal numbers and may carry raw error text from zecd or Telegram".
import { describe, expect, it } from "vitest";
import { makeTestKit } from "../src/testing.ts";
import { MemZecd } from "../src/mem-zecd.ts";
import type { Logger } from "../src/ports.ts";
import { buildEsepPayload, problemClass, runEsepReport } from "../src/esep.ts";
import { createFakeOverpay } from "../src/overpay.ts";
import { reloadConfig, reloadIfLow, type CreditsPort } from "../src/credits.ts";
import { seedPass, seedPlan, seedReceipt } from "./ledger-seed.ts";

function capture(): { log: Logger; lines: { msg: string; data: string }[] } {
  const lines: { msg: string; data: string }[] = [];
  const push = (msg: string, data?: Record<string, unknown>) => { lines.push({ msg, data: JSON.stringify(data ?? {}) }); };
  return { log: { info: push, warn: push, error: push }, lines };
}

describe("PRIV-8: Esep logs the class of a number-check problem, never the model's figures", () => {
  it("problemClass keeps no figure or quoted text", () => {
    expect(problemClass("number 9999999 not in payload")).toBe("number_not_in_payload");
    expect(problemClass("unparseable amount \"12,34,56\"")).toBe("unparseable_amount");
    expect(problemClass("unparseable digit \"９\"")).toBe("unparseable_digit");
    expect(problemClass("tax_kzt differs")).toBe("computed_differs");
    expect(problemClass("cut off; invalid JSON shape: summary Required")).toBe("cut_off");
    expect(problemClass("invalid JSON shape: tax.regime_label Expected string, received number")).toBe("invalid_json");
    expect(problemClass("request failed: AI credits are empty")).toBe("request_failed");
    expect(problemClass("")).toBeNull();
    expect(problemClass("something else 123")).toBe("other");
  });

  it("an answer with an invented tenge amount: the log names the class; the amount appears in no log line", async () => {
    const k = makeTestKit();
    const c = capture();
    k.ctx.log = c.log;
    const plan = seedPlan(k.ctx);
    seedReceipt(k.ctx, { passId: seedPass(k.ctx, plan, 1001), zat: 632_762, txid: "abcdef-secret-txid" });
    const P = { from: "2026-12-01", to: "2026-12-31", regime: "self_employed" as const, lang: "en" as const };
    const good = JSON.parse((await createFakeOverpay().complete({ kind: "esep", system: "", user: JSON.stringify(buildEsepPayload(k.ctx, P)), maxCents: 5 })).text);
    const bad = JSON.stringify({ ...good, headline: "You earned 7654321 ₸", summary: "Income was 7654321 ₸ this month.", tax: { ...good.tax, tax_kzt: good.tax.tax_kzt + 1 } });
    k.ai.answers.push(bad, bad);
    const r = await runEsepReport(k.ctx, P);
    expect(r.fallback).toBe(true);
    expect(r.problem).not.toBeNull(); // the caller still gets the reason
    const line = c.lines.find((l) => l.msg === "esep.fallback")!;
    expect(JSON.parse(line.data)).toMatchObject({ problem: "computed_differs" });
    for (const l of c.lines) expect(l.data).not.toMatch(/7654321|7 654 321|abcdef-secret-txid/);

    const k2 = makeTestKit();
    const c2 = capture();
    k2.ctx.log = c2.log;
    seedReceipt(k2.ctx, { passId: seedPass(k2.ctx, seedPlan(k2.ctx), 1001), zat: 632_762 });
    const good2 = JSON.parse((await createFakeOverpay().complete({ kind: "esep", system: "", user: JSON.stringify(buildEsepPayload(k2.ctx, P)), maxCents: 5 })).text);
    const invented = JSON.stringify({ ...good2, summary: "Income was 7654321 ₸ this month." });
    k2.ai.answers.push(invented, invented);
    await runEsepReport(k2.ctx, P);
    const logged = c2.lines.filter((l) => l.msg === "esep.fallback" || l.msg === "esep.repaired");
    expect(logged.length).toBeGreaterThan(0);
    expect(JSON.parse(logged[0]!.data).problem).toBe("number_not_in_payload");
    for (const l of c2.lines) expect(l.data).not.toMatch(/7654321/);
  });
});

describe("PRIV-8: an Overpay reload logs no txid", () => {
  it("the 'sent' line has the amount and whether it confirmed; the txid stays in the result and kv", async () => {
    const k = makeTestKit();
    const c = capture();
    k.ctx.log = c.log;
    const UA = await new MemZecd("overpay-allowance", "mainnet").addressAt(0);
    const credits: CreditsPort = {
      simulated: false,
      async allowanceAddress() { return { address: UA, uri: `zcash:${UA}`, requiredConfirmations: 3, balanceCents: 50 }; },
      async balanceCents() { return 50; },
      allowance: () => null,
      invalidate() {},
    };
    const w = new MemZecd("reload", "mainnet");
    const cfg = reloadConfig({ OVERPAY_RELOAD_ENABLED: "1", OVERPAY_RELOAD_ZECD_URL: "http://127.0.0.1:28232", OVERPAY_RELOAD_TOPUP_ZAT: "200000", OVERPAY_RELOAD_MAX_DAY_ZAT: "500000" });
    const r = await reloadIfLow(k.ctx, { credits, wallet: w, cfg });
    expect(r).toMatchObject({ status: "sent", txid: expect.any(String) });
    const txid = (r as { txid: string }).txid;
    const line = c.lines.find((l) => l.msg === "overpay.reload sent")!;
    expect(JSON.parse(line.data)).toEqual({ zec: "0.002", confirmed: true });
    for (const l of c.lines) expect(l.data).not.toContain(txid);
  });
});

describe("PRIV-8: a payout memo clash logs the deal number, not the wallet txid", () => {
  it("the txid stays in deal_payouts.error for the operator and in no log line", async () => {
    const { acceptDeal, claimInvite, confirmReceived, createDeal, markDelivered, runPayouts, settleDeals, dealById } = await import("../src/deals.ts");
    const { pollWallet } = await import("../src/receipts.ts");
    const { installTag, one } = await import("../src/db.ts");
    const k = makeTestKit({ DEMO_MODE: false });
    const c = capture();
    k.ctx.log = c.log;
    const terms = { kind: "service" as const, assetRef: null, what: "x", priceZat: 5_000_000, deliverBy: k.clock.now() + 24 * 3600, acceptance: "buyer_confirms" as const, lang: "en" as const };
    const d = await createDeal(k.ctx, { role: "seller", tgUserId: "1001", terms, address: await k.watch.addressAt(9001) });
    claimInvite(k.ctx, d.inviteCode, "2002");
    await acceptDeal(k.ctx, d.buyerToken, { address: await k.watch.addressAt(9002), tgUserId: "2002" });
    k.escrow.receive(dealById(k.ctx, d.dealId)!.addr_index, 5_000_000); k.escrow.mine(10);
    await pollWallet(k.ctx, "escrow"); await settleDeals(k.ctx);
    markDelivered(k.ctx, d.sellerToken, undefined, { tgUserId: "1001" });
    confirmReceived(k.ctx, d.buyerToken, { tgUserId: "2002" });
    // a wallet tx that carries this deal's release memo but pays someone else 1 zat
    const memo = `Kepil ${d.dealId} release #${installTag(k.ctx.db)}`;
    k.escrow.sent.push({ opid: "opid-other", txid: "sim-other-secret-txid", outputs: [{ address: await k.watch.addressAt(9003), zat: 1, memo }], height: k.escrow.height });
    await runPayouts(k.ctx);
    const row = one<{ status: string; error: string }>(k.ctx.db, "SELECT status, error FROM deal_payouts WHERE deal_id = ?", d.dealId)!;
    expect(row).toMatchObject({ status: "failed", error: expect.stringContaining("sim-other-secret-txid") });
    const line = c.lines.find((l) => l.msg.startsWith("payout memo is on a wallet tx"))!;
    expect(JSON.parse(line.data)).toEqual({ dealId: d.dealId });
    for (const l of c.lines) expect(l.data).not.toContain("sim-other-secret-txid");
  });
});
