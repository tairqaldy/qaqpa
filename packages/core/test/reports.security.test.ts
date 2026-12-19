// PRIV-2: a paid Esep-for-hire order that cannot run (this hour's AI budget stays used up) must not keep the customer's
// uploaded income rows without a deadline. Probe: scratchpad secaudit/verify-privacy/priv2.test.ts (60 days, rows kept).
import { describe, expect, it } from "vitest";
import { makeTestKit, type TestKit } from "../src/testing.ts";
import { all, one, run } from "../src/db.ts";
import { pollWallet } from "../src/receipts.ts";
import {
  createReportOrder, getReportOrderDTO, migrateReports, processReportOrders, reportsAdmin, retryReportOrder,
  REPORT_KEEP_SEC, REPORT_NOT_RUN, REPORT_PAID_MAX_SEC, REPORT_UNPAID_SEC,
} from "../src/reports.ts";

const H = 3600;
const CSV = "date,zec\n2026-12-01,0.5\n2026-12-03,0.25\n2026-12-15,1.2\n";
type Row = { id: number; status: string; rows_json: string | null; payload_json: string | null; report_json: string | null; deleted_at: number | null; delete_at: number; paid_at: number | null; last_error: string | null };
const row = (k: TestKit, token: string) => one<Row>(k.ctx.db, "SELECT * FROM report_orders WHERE token = ?", token)!;

async function paidOrder(k: TestKit) {
  migrateReports(k.ctx.db);
  const o = await createReportOrder(k.ctx, { csv: CSV, regime: "self_employed", lang: "en" });
  const idx = one<{ addr_index: number }>(k.ctx.db, "SELECT addr_index FROM report_orders WHERE token = ?", o.token)!.addr_index;
  k.watch.receipts.push({ txid: "a".repeat(64), vout: 0, zat: 100_000, confirmations: 1, addrIndex: idx, memo: "Esep report 1", blockHeight: 3_200_000 });
  await pollWallet(k.ctx, "watch");
  await processReportOrders(k.ctx);
  return o;
}

describe("PRIV-2: a paid report that cannot run is closed and its rows deleted after REPORT_PAID_MAX_SEC", () => {
  it("no AI budget at all: queued with a deadline, then failed with a refund note and every row deleted", async () => {
    const k = makeTestKit({ AI_MAX_CENTS_PER_HOUR: 0 });
    const o = await paidOrder(k);
    const paid = row(k, o.token);
    expect(paid).toMatchObject({ status: "paid", deleted_at: null });
    expect(paid.rows_json).not.toBeNull();
    expect(paid.delete_at).toBe(paid.paid_at! + REPORT_PAID_MAX_SEC); // the page shows the deadline, not the unpaid one
    expect(getReportOrderDTO(k.ctx, o.token)).toMatchObject({ status: "paid", problem: "queued", rowsZec: "1.95" });

    k.clock.advance(REPORT_PAID_MAX_SEC - H);
    await processReportOrders(k.ctx);
    expect(row(k, o.token)).toMatchObject({ status: "paid", deleted_at: null });

    k.clock.advance(H);
    await processReportOrders(k.ctx);
    const closed = row(k, o.token);
    expect(closed).toMatchObject({ status: "failed", last_error: REPORT_NOT_RUN, rows_json: null, payload_json: null, report_json: null, deleted_at: k.clock.now() });
    expect(getReportOrderDTO(k.ctx, o.token)).toMatchObject({ status: "failed", problem: "failed", deleted: true, rowsZec: null, payload: null });
    const ev = all<{ type: string; data: string }>(k.ctx.db, "SELECT type, data FROM events WHERE type IN ('report.failed', 'report.deleted') ORDER BY id");
    expect(ev.map((e) => e.type)).toEqual(["report.failed", "report.deleted"]);
    expect(JSON.parse(ev[0]!.data)).toMatchObject({ order: closed.id, refundDue: true });
    expect(reportsAdmin(k.ctx).recent[0]).toMatchObject({ number: closed.id, status: "failed", error: REPORT_NOT_RUN });
    // nothing left to run again: the operator sends the payment back
    expect(() => retryReportOrder(k.ctx, closed.id)).toThrow(expect.objectContaining({ code: "conflict" }));
  });

  it("an AI budget kept above half the cap by other spend: the same deadline holds (the 60-day probe now ends on day 2)", async () => {
    const k = makeTestKit({ AI_MAX_CENTS_PER_HOUR: 4 });
    run(k.ctx.db, "INSERT INTO ai_runs(kind, created_at, cost_cents, ok) VALUES ('deal_terms', ?, 3, 1)", k.clock.now());
    const o = await paidOrder(k);
    expect(row(k, o.token).status).toBe("paid");
    for (let h = 0; h < 30 && row(k, o.token).status === "paid"; h++) {
      run(k.ctx.db, "INSERT INTO ai_runs(kind, created_at, cost_cents, ok) VALUES ('deal_terms', ?, 3, 1)", k.clock.now());
      await processReportOrders(k.ctx);
      k.clock.advance(H);
    }
    expect(row(k, o.token)).toMatchObject({ status: "failed", rows_json: null, last_error: REPORT_NOT_RUN });
  });

  it("an order paid before this rule (delete_at still the unpaid deadline) gets the full day from its payment", async () => {
    const k = makeTestKit({ AI_MAX_CENTS_PER_HOUR: 0 });
    const o = await paidOrder(k);
    const r = row(k, o.token);
    run(k.ctx.db, "UPDATE report_orders SET delete_at = created_at + ? WHERE id = ?", REPORT_UNPAID_SEC, r.id); // the old rule
    k.clock.advance(REPORT_UNPAID_SEC + H);
    await processReportOrders(k.ctx);
    expect(row(k, o.token)).toMatchObject({ status: "paid", deleted_at: null });
    k.clock.advance(REPORT_PAID_MAX_SEC);
    await processReportOrders(k.ctx);
    expect(row(k, o.token)).toMatchObject({ status: "failed", rows_json: null });
  });

  it("the operator's retry of a failed report gets a new day, not the old payment's", async () => {
    const k = makeTestKit({ AI_MAX_CENTS_PER_HOUR: 0 });
    const o = await paidOrder(k);
    const r = row(k, o.token);
    // a report that failed after its tries (rows kept REPORT_KEEP_SEC for this retry), two days after payment
    k.clock.advance(2 * 86400);
    run(k.ctx.db, "UPDATE report_orders SET status = 'failed', last_error = 'exchange rates unavailable', delete_at = ? WHERE id = ?", k.clock.now() + REPORT_KEEP_SEC, r.id);
    retryReportOrder(k.ctx, r.id);
    expect(row(k, o.token)).toMatchObject({ status: "paid", delete_at: k.clock.now() + REPORT_PAID_MAX_SEC });
    await processReportOrders(k.ctx);
    expect(row(k, o.token).status).toBe("paid"); // not closed at once although paid_at is two days old
    k.clock.advance(REPORT_PAID_MAX_SEC);
    await processReportOrders(k.ctx);
    expect(row(k, o.token)).toMatchObject({ status: "failed", rows_json: null, last_error: REPORT_NOT_RUN });
  });

  it("with budget, a paid report still runs and is kept REPORT_KEEP_SEC after the report as before", async () => {
    const k = makeTestKit();
    const o = await paidOrder(k);
    const done = row(k, o.token);
    expect(done.status).toBe("done");
    expect(done.delete_at).toBe(k.clock.now() + REPORT_KEEP_SEC);
    k.clock.advance(REPORT_PAID_MAX_SEC + H);
    await processReportOrders(k.ctx);
    expect(row(k, o.token)).toMatchObject({ status: "done", deleted_at: null });
  });
});
