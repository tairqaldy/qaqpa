import { describe, expect, it } from "vitest";
import { arrangeDeals, defaultDealsFilter, needsYou, payoutFailed, payoutStuck } from "./deals-page";
import { ledgerFiltered, ledgerRowsShown, parseLedgerQuery } from "./ledger-page";
import { DASH_DEALS, DASH_FAILED_PAYOUT_DEAL_ID, DASH_PLANS, DASH_SENT_PAYOUT_DEAL_ID, DASH_SUMMARY, lastDayOf, ledgerBetween, summaryFor } from "@/lib/fixtures/dash";
import { esepParams, esepWireFor } from "@/lib/fixtures/esep";
import { isRealTxid } from "@/lib/explorer";
import type { AdminDealRow } from "@/lib/view-types";

const NOW = Date.parse("2026-12-20T09:00:00Z");
const q = (s: string) => new URLSearchParams(s);

describe("the deals page's payout rules", () => {
  it("the sample has one payout mined per paid-out deal, one sent and one failed, all with simulated txids", () => {
    const byId = new Map(DASH_DEALS.map((d) => [d.id, d]));
    expect(byId.get(DASH_FAILED_PAYOUT_DEAL_ID)!.payout).toEqual({ kind: "release", status: "failed", txid: null, abandonable: false });
    const sent = byId.get(DASH_SENT_PAYOUT_DEAL_ID)!.payout!;
    expect(sent.status).toBe("sent");
    expect(sent.txid).toMatch(/^sim-/);
    for (const d of DASH_DEALS) {
      const p = d.payout!;
      if (d.status === "released" || d.status === "refunded") expect(p.status).toBe("confirmed");
      if (p.txid) expect(isRealTxid(p.txid)).toBe(false);
      if (p.status === "none") expect(p.kind).toBeNull();
    }
    expect(DASH_DEALS.filter((d) => d.payout?.status === "failed")).toHaveLength(1);
    expect(DASH_DEALS.filter((d) => d.payout?.status === "sent")).toHaveLength(1);
  });

  it("a late payment only on a deal whose payout was decided, as core sets lateZat (settleDeals)", () => {
    const late = DASH_DEALS.filter((d) => d.lateZat !== "0");
    expect(late.length).toBeGreaterThan(0);
    for (const d of late) {
      expect(["releasing", "released", "refunding", "refunded"]).toContain(d.status);
      expect(d.payout?.status).not.toBe("none");
    }
  });

  it("needs you: a dispute, a failed payout, or a sent payout unmined 3 hours later; never one just sent", () => {
    const row = (status: AdminDealRow["status"], payout?: AdminDealRow["payout"]) => ({ status, payout });
    expect(needsYou(row("disputed"))).toBe(true);
    expect(needsYou(row("releasing", { kind: "release", status: "failed", txid: null, abandonable: false }))).toBe(true);
    expect(needsYou(row("releasing", { kind: "release", status: "sent", txid: "sim-x", abandonable: true }))).toBe(true);
    expect(needsYou(row("releasing", { kind: "release", status: "sent", txid: "sim-x", abandonable: false }))).toBe(false);
    expect(needsYou(row("releasing"))).toBe(false);
    expect(payoutFailed(row("releasing", { kind: "refund", status: "failed", txid: null, abandonable: false }))).toBe(true);
    expect(payoutStuck(row("releasing", { kind: "release", status: "confirmed", txid: "sim-x", abandonable: true }))).toBe(false);
  });

  it("the sample opens on Needs you with the dispute and the failed payout first", () => {
    expect(defaultDealsFilter(DASH_DEALS)).toBe("needs");
    expect(arrangeDeals("needs", DASH_DEALS)).toEqual([10, DASH_FAILED_PAYOUT_DEAL_ID]);
    const all = arrangeDeals("all", DASH_DEALS);
    expect(all.slice(0, 2)).toEqual([10, DASH_FAILED_PAYOUT_DEAL_ID]);
    expect(all).toHaveLength(DASH_DEALS.length);
  });
});

describe("the plans' members now", () => {
  it("add up to the overview's active members", () => {
    expect(DASH_PLANS.reduce((a, p) => a + p.activeMembers, 0)).toBe(DASH_SUMMARY.activeMembers);
    for (const p of DASH_PLANS) expect(p.activeMembers).toBeGreaterThanOrEqual(0);
  });
});

describe("the ledger's renewals filter", () => {
  it("reads ?renewal=1, which wins over a fee source like a plan does", () => {
    expect(parseLedgerQuery(q("from=2026-11-01&to=2026-11-30&source=pass&renewal=1"), NOW)).toMatchObject({ source: "pass", renewal: true, plan: null });
    expect(parseLedgerQuery(q("from=2026-11-01&to=2026-11-30&source=deal_fee&renewal=1"), NOW)).toMatchObject({ source: "all", renewal: true });
    expect(parseLedgerQuery(q("renewal=yes"), NOW).renewal).toBe(false);
    expect(ledgerFiltered({ source: "all", plan: null, renewal: true })).toBe(true);
    expect(ledgerFiltered({ source: "all", plan: null, renewal: false })).toBe(false);
  });

  // All three read the sample's one income list, so this guards the filter and the three readings of the flag, not the data.
  it("keeps the pass rows marked as renewals: as many as the month's summary and the Esep payload count", () => {
    for (const month of ["2026-11", "2026-12"]) {
      const range = { from: `${month}-01`, to: lastDayOf(month) };
      const shown = ledgerRowsShown(ledgerBetween(range.from, range.to), { source: "pass", plan: null, renewal: true });
      expect(shown.every((r) => r.source === "pass" && r.renewal === true)).toBe(true);
      expect(shown.length).toBeGreaterThan(0);
      expect(shown).toHaveLength(summaryFor(month).renewals);
      expect(shown).toHaveLength(esepWireFor(esepParams("en", range)).computed.renewals);
    }
  });
});
