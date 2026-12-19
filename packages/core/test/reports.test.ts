// Esep for hire (reports.ts): order creation, CSV validation, payment matching, the paid report, deletion after 7 days.
import { describe, expect, it } from "vitest";
import { FixedRates, makeTestKit, type TestKit } from "../src/testing.ts";
import { createFakeOverpay } from "../src/overpay.ts";
import { all, one, run } from "../src/db.ts";
import { AppError } from "../src/common.ts";
import { pollWallet, bumpSimulatedConfirmations } from "../src/receipts.ts";
import { createPass, createPlan, settlePasses } from "../src/passes.ts";
import { incomeItems } from "../src/ledger.ts";
import { b64url } from "../src/zip321.ts";
import {
  createReportOrder, deleteDueReports, getReportOrderDTO, migrateReports, nextReportIndex, parseReportCsv, processReportOrders,
  reportInfo, reportsAdmin, retryReportOrder, runPaidReports, simulateReportPayment, syncReportOrders, REPORT_INDEX_SHIFT,
  REPORT_KEEP_SEC, REPORT_MAX_CSV_CHARS, REPORT_MAX_OPEN, REPORT_MAX_ROWS, REPORT_OPEN_MAX_SEC, REPORT_UNPAID_SEC,
} from "../src/reports.ts";
import type { RateValue } from "../src/ports.ts";

const TODAY = "2026-12-19"; // makeTestKit's clock, Almaty date
const DAY = 86400;
const CSV = "date,zec\n2026-12-01,0.5\n2026-12-03,0.25\n2026-12-15,1.2\n";

function kit(over: Parameters<typeof makeTestKit>[0] = {}): TestKit {
  const k = makeTestKit(over);
  migrateReports(k.ctx.db); // db.ts migrate() calls it once the integration patch is in; idempotent either way
  return k;
}
const parse = (text: string, o: { from?: string; to?: string } = {}) => parseReportCsv(text, { today: TODAY, ...o });
const problemsOf = (text: string, o: { from?: string; to?: string } = {}) => parse(text, o).problems.map((p) => `${p.line}:${p.problem}`);
const order = (k: TestKit, token: string) => one<Record<string, unknown>>(k.ctx.db, "SELECT * FROM report_orders WHERE token = ?", token)!;
let tx = 0;
/** A payment the watch zecd reports at an address index; the next poll stores it. */
function pay(k: TestKit, addrIndex: number, zat: number, confirmations: number): string {
  const txid = `t${++tx}`.padEnd(64, "0");
  k.watch.receipts.push({ txid, vout: 0, zat, confirmations, addrIndex, memo: "Esep report 1", blockHeight: confirmations > 0 ? 3_200_000 : null });
  return txid;
}
function confirm(k: TestKit, txid: string, confirmations: number): void {
  for (const r of k.watch.receipts) if (r.txid === txid) r.confirmations = confirmations;
}

describe("report_orders migration", () => {
  it("creates the table once and changes nothing the second time", () => {
    const k = kit();
    migrateReports(k.ctx.db);
    migrateReports(k.ctx.db);
    expect(all<{ name: string }>(k.ctx.db, "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'report_orders'")).toHaveLength(1);
  });
});

describe("CSV validation", () => {
  it("reads a header, dates in two forms, semicolons with decimal commas, quotes and blank lines", () => {
    const r = parse('\uFEFFdate,zec\n2026-12-01,0.5\n\n05.12.2026,"0.00000001"\n');
    expect(r.problems).toEqual([]);
    expect(r.rows).toEqual([{ date: "2026-12-01", zat: 50_000_000 }, { date: "2026-12-05", zat: 1 }]);
    expect([r.from, r.to]).toEqual(["2026-12-01", "2026-12-05"]);
    expect(parse("Дата;Сумма\r\n2026-12-02;1,25\r\n").rows).toEqual([{ date: "2026-12-02", zat: 125_000_000 }]);
    expect(parse("2026-12-02\t0.1\n").rows).toEqual([{ date: "2026-12-02", zat: 10_000_000 }]);
  });

  it("refuses bad dates", () => {
    expect(problemsOf("2026-02-30,0.1")).toEqual(["1:date"]);
    expect(problemsOf("2026-13-01,0.1")).toEqual(["1:date"]);
    expect(problemsOf("12/05/2026,0.1")).toEqual(["1:date"]);
    expect(problemsOf("yesterday,0.1\n2026-12-01,0.1")).toEqual(["1:date"]);
    expect(problemsOf("2026-12-20,0.1")).toEqual(["1:future_date"]);
    expect(problemsOf("2015-06-01,0.1")).toEqual(["1:old_date"]);
    // CoinGecko's free API has daily prices for the past 365 days only: older days are refused, not valued stale.
    expect(problemsOf("2025-12-19,0.1")).toEqual(["1:old_date"]);
    expect(problemsOf("2025-12-20,0.1")).toEqual([]);
    expect(problemsOf("2025-12-20,0.1", { from: "2025-12-01", to: "2025-12-31" })).toEqual(["0:period"]);
  });

  it("reads a period end after today as today (a month still running)", () => {
    const r = parse("2026-12-01,0.1", { from: "2026-12-01", to: "2026-12-31" });
    expect([r.problems, r.from, r.to]).toEqual([[], "2026-12-01", TODAY]);
    expect(problemsOf("2026-12-01,0.1", { from: "2026-12-01", to: "2026-12-32" })).toContain("0:period");
  });

  it("refuses negative, zero, malformed and huge amounts", () => {
    expect(problemsOf("2026-12-01,-0.5")).toEqual(["1:negative"]);
    expect(problemsOf("2026-12-01,0")).toEqual(["1:zero"]);
    expect(problemsOf("2026-12-01,1e5")).toEqual(["1:amount"]);
    expect(problemsOf("2026-12-01,0.123456789")).toEqual(["1:amount"]);
    expect(problemsOf("2026-12-01,1 000")).toEqual(["1:amount"]);
    expect(problemsOf("2026-12-01,0.5,extra")).toEqual(["1:columns"]);
    expect(problemsOf("2026-12-01,100001")).toEqual(["1:too_large"]);
    expect(problemsOf("2026-12-01,60000\n2026-12-02,60000")).toEqual(["0:too_large"]);
  });

  it("refuses spreadsheet formulas (CSV injection)", () => {
    expect(problemsOf("=CMD|' /C calc'!A0,0.5")).toEqual(["1:formula"]);
    expect(problemsOf("2026-12-01,=1+1")).toEqual(["1:formula"]);
    expect(problemsOf("2026-12-01,+0.5")).toEqual(["1:formula"]);
    expect(problemsOf('2026-12-01,"@SUM(A1:A9)"')).toEqual(["1:formula"]);
    expect(problemsOf("2026-12-01,-2+3")).toEqual(["1:formula"]);
    expect(problemsOf('2026-12-01, " =HYPERLINK(""x"")"')).toEqual(["1:formula"]);
    expect(problemsOf("2026-12-01,\t0.5")).toEqual(["1:formula"]);
    expect(problemsOf("=cmd,zec\n2026-12-01,0.5")).toEqual(["1:formula"]);
  });

  it("refuses more than 500 rows, an over-long text, an empty file and a period over 31 days", () => {
    const many = Array.from({ length: REPORT_MAX_ROWS + 1 }, (_, i) => `2026-12-${String((i % 19) + 1).padStart(2, "0")},0.0001`).join("\n");
    expect(problemsOf(many)).toEqual([`${REPORT_MAX_ROWS + 1}:too_many_rows`]);
    expect(parse(many.split("\n").slice(0, REPORT_MAX_ROWS).join("\n")).problems).toEqual([]);
    expect(problemsOf("x".repeat(REPORT_MAX_CSV_CHARS + 1))).toEqual(["0:too_long"]);
    expect(problemsOf("date,zec\n\n")).toEqual(["0:empty"]);
    expect(problemsOf("2026-11-01,0.1\n2026-12-02,0.1")).toEqual(["0:period_too_long"]);
    expect(problemsOf("2026-11-30,0.1\n2026-12-01,0.1", { from: "2026-12-01", to: "2026-12-31" })).toEqual(["1:outside_period"]);
    expect(problemsOf("2026-12-01,0.1", { from: "2026-12-31", to: "2026-12-01" })).toContain("0:period");
  });

  it("500 rows of the longest amount fit the normalized form and the 16 KB request body", () => {
    const csv = Array.from({ length: REPORT_MAX_ROWS }, () => "2026-12-01,00099999.12345678").join("\n"); // 17 characters: the longest amount
    expect(csv.length).toBeLessThanOrEqual(REPORT_MAX_CSV_CHARS);
    expect(Buffer.byteLength(JSON.stringify({ csv, regime: "self_employed", lang: "kk", from: "2026-12-01", to: "2026-12-31" }))).toBeLessThan(16 * 1024);
    expect(problemsOf(csv)).toEqual(["0:too_large"]); // 500 × 99 999 ZEC is over the per-report cap, and says so
  });
});

describe("order creation", () => {
  it("makes an order with its own report address far above the pass indexes, and a ZIP-321 link with the memo", async () => {
    const k = kit();
    const o = await createReportOrder(k.ctx, { csv: CSV, regime: "self_employed", lang: "ru", from: "2026-12-01", to: "2026-12-31" });
    expect(o.number).toBe(1);
    expect(o.url).toBe(`http://localhost:3100/esep/r/${o.token}`);
    const row = order(k, o.token);
    expect(row.addr_index).toBe(1000 + REPORT_INDEX_SHIFT + 1);
    expect(row.address).toBe(await k.watch.addressAt(1000 + REPORT_INDEX_SHIFT + 1));
    expect(row.row_count).toBe(3);
    expect(row.rows_zat).toBe(195_000_000);
    expect(row.price_zat).toBe(100_000);
    const dto = getReportOrderDTO(k.ctx, o.token)!;
    expect(dto.status).toBe("awaiting");
    expect(dto.pay!.uri).toBe(`zcash:${row.address}?amount=0.001&memo=${b64url("Esep report 1")}`);
    expect(dto.period).toEqual({ from: "2026-12-01", to: TODAY }); // the month is still running
    expect([dto.keepDays, dto.unpaidHours]).toEqual([7, 2]);
    expect(dto.payload).toBeNull();
    expect(dto.report).toBeNull();
    expect(getReportOrderDTO(k.ctx, "nope")).toBeNull();
    expect(getReportOrderDTO(k.ctx, "x".repeat(22))).toBeNull();
    const second = await createReportOrder(k.ctx, { csv: CSV, regime: "general", lang: "en" });
    expect(order(k, second.token).addr_index).toBe(1000 + REPORT_INDEX_SHIFT + 2);
    expect(getReportOrderDTO(k.ctx, second.token)!.period).toEqual({ from: "2026-12-01", to: "2026-12-15" });
  });

  it("uses the configured price", async () => {
    const k = kit({ ESEP_REPORT_PRICE_ZAT: 250_000 } as never);
    const o = await createReportOrder(k.ctx, { csv: CSV, regime: "self_employed", lang: "en" });
    expect(getReportOrderDTO(k.ctx, o.token)!.price.zec).toBe("0.0025");
    expect(reportInfo(k.ctx).price.zec).toBe("0.0025");
  });

  it("refuses bad input with the line and the reason, and too many unpaid orders", async () => {
    const k = kit();
    await expect(createReportOrder(k.ctx, { csv: "2026-12-01,0.5\n2026-12-02,=1+1", regime: "self_employed", lang: "en" }))
      .rejects.toThrow(/^Line 2: A value starts with =/);
    await expect(createReportOrder(k.ctx, { csv: CSV, regime: "vat", lang: "en" })).rejects.toBeInstanceOf(AppError);
    await expect(createReportOrder(k.ctx, { csv: CSV, regime: "general", lang: "de" })).rejects.toBeInstanceOf(AppError);
    for (let i = 0; i < REPORT_MAX_OPEN; i++) await createReportOrder(k.ctx, { csv: "2026-12-01,0.1", regime: "general", lang: "en" });
    await expect(createReportOrder(k.ctx, { csv: "2026-12-01,0.1", regime: "general", lang: "en" })).rejects.toMatchObject({ code: "unavailable" });
    // Only orders of the last hour count: a flood blocks new orders for an hour at most.
    k.clock.advance(3601);
    await expect(createReportOrder(k.ctx, { csv: "2026-12-01,0.1", regime: "general", lang: "en" })).resolves.toMatchObject({ number: REPORT_MAX_OPEN + 1 });
  });

  it("orders made at the same moment each get their own address", async () => {
    const k = kit();
    const made = await Promise.all([0, 1, 2, 3, 4].map(() => createReportOrder(k.ctx, { csv: CSV, regime: "self_employed", lang: "en" })));
    const idx = made.map((o) => order(k, o.token).addr_index as number);
    expect(new Set(idx).size).toBe(5);
    expect(Math.min(...idx)).toBe(1000 + REPORT_INDEX_SHIFT + 1);
  });

  it("never moves the pass numbers, and skips a report index another database was paid at", async () => {
    const k = kit();
    const o = await createReportOrder(k.ctx, { csv: CSV, regime: "self_employed", lang: "en" });
    const idx = order(k, o.token).addr_index as number;
    pay(k, idx, 100_000, 3);
    await pollWallet(k.ctx, "watch");
    await createPlan(k.ctx, { slug: "club", title: "Club", chatId: "-100123", priceTiyn: 200_000, periodSec: 30 * DAY, graceSec: 0, maxPeriods: 3 });
    expect((await createPass(k.ctx, { planSlug: "club" })).number).toBe(1001);
    // A payment at a report index this database never handed out (an earlier database): new orders start above it.
    pay(k, 1000 + REPORT_INDEX_SHIFT + 40, 5, 3);
    await pollWallet(k.ctx, "watch");
    expect(nextReportIndex(k.ctx)).toBe(1000 + REPORT_INDEX_SHIFT + 40 + 1000 + 1);
  });
});

describe("payment matching", () => {
  it("follows the receipts at the order's index: seen, partial, paid; other indexes and old history do not count", async () => {
    const k = kit();
    const o = await createReportOrder(k.ctx, { csv: CSV, regime: "self_employed", lang: "en" });
    const idx = order(k, o.token).addr_index as number;
    pay(k, idx + 1, 100_000, 1);                 // somebody else's address
    await pollWallet(k.ctx, "watch");
    expect(getReportOrderDTO(k.ctx, o.token)!.status).toBe("awaiting");

    const a = pay(k, idx, 40_000, 0);
    await pollWallet(k.ctx, "watch");
    expect(getReportOrderDTO(k.ctx, o.token)!.status).toBe("seen");
    confirm(k, a, 1);
    await pollWallet(k.ctx, "watch");
    const partial = getReportOrderDTO(k.ctx, o.token)!;
    expect(partial.status).toBe("partial");
    expect(partial.pay!.zec).toBe("0.0006");
    expect(partial.pay!.uri).toContain("amount=0.0006");

    pay(k, idx, 60_000, 1);
    await pollWallet(k.ctx, "watch");
    const paid = getReportOrderDTO(k.ctx, o.token)!;
    expect(paid.status).toBe("paid");
    expect(paid.paid.zec).toBe("0.001");
    expect(paid.pay).toBeNull();
    expect(paid.payments.map((p) => p.zec)).toEqual(["0.0004", "0.0006"]);

    // The payment is the operator's own income: valued as "other income" in the ledger like any unmatched receipt.
    await settlePasses(k.ctx);
    const income = incomeItems(k.ctx, "2026-12-01", "2026-12-31");
    expect(income.filter((i) => i.source === "other").reduce((s, i) => s + i.zat, 0)).toBe(200_000);
  });

  it("ignores a historical receipt at the same index", async () => {
    const k = kit();
    const o = await createReportOrder(k.ctx, { csv: CSV, regime: "self_employed", lang: "en" });
    const idx = order(k, o.token).addr_index as number;
    run(k.ctx.db, "INSERT INTO receipts(wallet, txid, vout, addr_index, zat, confirmations, seen_at, applied, historical) VALUES ('watch', 'old', 0, ?, 100000, 3, 1, 1, 1)", idx);
    expect(getReportOrderDTO(k.ctx, o.token)!.status).toBe("awaiting");
  });
});

describe("the paid report", () => {
  async function paidOrder(k: TestKit, csv = CSV, lang: "en" | "ru" | "kk" = "en") {
    const o = await createReportOrder(k.ctx, { csv, regime: "self_employed", lang, from: "2026-12-01", to: "2026-12-31" });
    pay(k, order(k, o.token).addr_index as number, 100_000, 1);
    await pollWallet(k.ctx, "watch");
    return o;
  }

  it("runs Esep through the Overpay port on the uploaded rows, with the dashboard's number check", async () => {
    const k = kit();
    k.ctx.ai = createFakeOverpay();
    const o = await paidOrder(k);
    const r = await processReportOrders(k.ctx);
    expect(r).toMatchObject({ paid: 1, done: 1, failed: 0 });
    const dto = getReportOrderDTO(k.ctx, o.token)!;
    expect(dto.status).toBe("done");
    const p = dto.payload as any;
    // 1.95 ZEC at the fixed test rates (678.87 USD × 465.59 KZT): 616 347.67 ₸, 4% tax.
    expect(p.computed).toMatchObject({ income_zec: "1.95", payments: 3, flags: ["testnet_valuation"] });
    expect(p.computed.income_kzt).toBeCloseTo(1.95 * 678.87 * 465.59, 0);
    expect(p.computed.tax_kzt).toBeCloseTo(p.computed.income_kzt * 0.04, 1);
    expect(p.payments).toHaveLength(3);
    expect(p.by_week.map((w: any) => w.week)).toEqual(["2026-W49", "2026-W51"]);
    expect(JSON.stringify(p)).not.toMatch(/utest1|txid|address|memo|telegram|Esep report/i);
    expect(dto.report!.tax.base_kzt).toBe(p.computed.income_kzt);
    expect(dto.report!.tax.tax_kzt).toBe(p.computed.tax_kzt);
    expect(dto.ai).toEqual({ costCents: 0, simulated: true, fallback: false, attempts: 1 });
    // A list has no subscribers: the AI is told so, and the demo AI never counts new members or renewals.
    expect(p.notes.at(-1)).toMatch(/no subscriber, plan or renewal data/);
    expect(dto.report!.summary).not.toMatch(/renewal|new|subscri/i);
    // ai_runs keeps the spend for the operator, but no output and no payload hash of someone else's income.
    expect(all(k.ctx.db, "SELECT kind, output_json, payload_sha256, period_from, regime FROM ai_runs"))
      .toEqual([{ kind: "esep_report", output_json: null, payload_sha256: null, period_from: "2026-12-01", regime: "self_employed" }]);
    expect((await processReportOrders(k.ctx)).done).toBe(0); // runs once
  });

  it("the quick job never calls the AI or the rates; the slow job does", async () => {
    const k = kit();
    const o = await paidOrder(k);
    expect(syncReportOrders(k.ctx)).toEqual({ paid: 1, expired: 0, deleted: 0 });
    expect(k.ai.prompts).toHaveLength(0);
    expect(getReportOrderDTO(k.ctx, o.token)!.status).toBe("paid");
    expect(await runPaidReports(k.ctx)).toMatchObject({ done: 1 });
  });

  it("a wrong AI answer is retried, then shown as the labelled fallback with the code's numbers", async () => {
    const k = kit();
    k.ai.answers = [JSON.stringify({ headline: "x", summary: "y", highlights: [], tax: { base_kzt: 1, tax_kzt: 1, regime_label: "r", explanation: "e" }, flags: [], next_steps: [], disclaimer: "d" })];
    const o = await paidOrder(k, CSV, "kk");
    await processReportOrders(k.ctx);
    const dto = getReportOrderDTO(k.ctx, o.token)!;
    expect(dto.status).toBe("done");
    expect(dto.ai).toMatchObject({ fallback: true, attempts: 2, costCents: 2 });
    expect(dto.report!.tax.base_kzt).toBe((dto.payload as any).computed.income_kzt);
    expect(dto.report!.summary).not.toMatch(/undefined/);
    expect(k.ai.prompts[0]!.user).toBe(JSON.stringify(dto.payload));
    expect((dto.payload as any).by_plan[0].plan).toBe("Жүктелген төлемдер");
  });

  it("retries when the AI is unavailable, with a growing wait, and gives up after 5 tries", async () => {
    const k = kit();
    let calls = 0;
    k.ctx.ai = { simulated: false, async complete() { calls++; throw new AppError("unavailable", "AI credits are empty"); }, async creditCents() { return 0; } };
    const o = await paidOrder(k);
    expect((await processReportOrders(k.ctx)).retried).toBe(1);
    const dto = getReportOrderDTO(k.ctx, o.token)!;
    expect(dto.status).toBe("paid");
    expect(dto.problem).toBe("retrying");
    expect(dto.payload).not.toBeNull();         // valued already: the page shows what the AI will see
    expect((await processReportOrders(k.ctx)).retried).toBe(0); // waits 1 minute
    for (let t = 2; t <= 5; t++) { k.clock.advance(60 * (t - 1) ** 2); await processReportOrders(k.ctx); }
    expect(calls).toBe(5);
    expect(getReportOrderDTO(k.ctx, o.token)!.status).toBe("failed");
    expect(getReportOrderDTO(k.ctx, o.token)!.problem).toBe("failed");
  });

  it("a run left half-done by a stopped process is tried again", async () => {
    const k = kit();
    k.ctx.ai = createFakeOverpay();
    const o = await paidOrder(k);
    run(k.ctx.db, "UPDATE report_orders SET status = 'running', run_started_at = ?, tries = 1 WHERE token = ?", k.clock.now(), o.token);
    expect((await processReportOrders(k.ctx)).done).toBe(0);
    k.clock.advance(601);
    expect((await processReportOrders(k.ctx)).done).toBe(1);
  });
});

/** Fixed rates where chosen days come back stale (rates.ts served a stored day after a failed fetch), and the first
 * lookup of a day can take `slowSec` (the clock moves; a second lookup of the day is cached and instant). */
class FlakyRates extends FixedRates {
  stale = new Set<string>();
  seen = new Set<string>();
  slowSec = 0;
  constructor(private c: TestKit["clock"]) { super(undefined, undefined, c); }
  override async zecUsdOn(date: string): Promise<RateValue> {
    if (!this.seen.has(date)) { this.seen.add(date); this.c.advance(this.slowSec); }
    const v = await super.zecUsdOn(date);
    return this.stale.has(date) ? { ...v, stale: true } : v;
  }
}

describe("exchange rates of a paid report", () => {
  async function paidWith(k: TestKit) {
    const rates = new FlakyRates(k.clock);
    k.ctx.rates = rates;
    k.ctx.ai = createFakeOverpay();
    const o = await createReportOrder(k.ctx, { csv: CSV, regime: "self_employed", lang: "en" });
    pay(k, order(k, o.token).addr_index as number, 100_000, 1);
    await pollWallet(k.ctx, "watch");
    return { o, rates };
  }

  it("never values a report at a stale rate while a later try can fetch it; progress is not a counted try", async () => {
    const k = kit();
    const { o, rates } = await paidWith(k);
    rates.stale.add("2026-12-03");
    expect(await processReportOrders(k.ctx)).toMatchObject({ done: 0, retried: 1 });
    expect(order(k, o.token)).toMatchObject({ status: "paid", tries: 0, rates_ok: 1 });
    expect(getReportOrderDTO(k.ctx, o.token)!).toMatchObject({ problem: "queued", payload: null });
    rates.stale.clear(); // CoinGecko answers again
    expect((await processReportOrders(k.ctx)).done).toBe(1);
    const dto = getReportOrderDTO(k.ctx, o.token)!;
    expect((dto.payload as any).computed.flags).not.toContain("stale_rate");
    expect(order(k, o.token).tries).toBe(1);
  });

  it("a try with no progress counts; the last try takes the stored rate and the report flags it", async () => {
    const k = kit();
    const { o, rates } = await paidWith(k);
    rates.stale.add("2026-12-01");
    for (let t = 1; t <= 4; t++) {
      expect((await processReportOrders(k.ctx)).retried).toBe(1);
      expect(order(k, o.token)).toMatchObject({ status: "paid", tries: t });
      expect(getReportOrderDTO(k.ctx, o.token)!.problem).toBe("retrying");
      k.clock.advance(60 * t * t);
    }
    expect((await processReportOrders(k.ctx)).done).toBe(1);
    expect((getReportOrderDTO(k.ctx, o.token)!.payload as any).computed.flags).toContain("stale_rate");
  });

  it("slow rate lookups stop after the time budget and go on at the next run from the stored days", async () => {
    const k = kit();
    const { o, rates } = await paidWith(k);
    rates.slowSec = 30;
    expect((await processReportOrders(k.ctx)).retried).toBe(1); // 2 of 3 days fetched, then over 45 s
    expect(order(k, o.token)).toMatchObject({ status: "paid", tries: 0, rates_ok: 2 });
    expect((await processReportOrders(k.ctx)).done).toBe(1);
  });
});

describe("the hourly AI budget", () => {
  it("report runs stop at half of AI_MAX_CENTS_PER_HOUR and wait, untouched, until the hour has room", async () => {
    const k = kit({ AI_MAX_CENTS_PER_HOUR: 4 } as never); // ScriptedAi: 1 cent a call; "{}" makes 2 calls and a fallback
    const made = [];
    for (let i = 0; i < 2; i++) {
      const o = await createReportOrder(k.ctx, { csv: CSV, regime: "self_employed", lang: "en" });
      pay(k, order(k, o.token).addr_index as number, 100_000, 1);
      made.push(o);
    }
    await pollWallet(k.ctx, "watch");
    expect(await processReportOrders(k.ctx, { maxRuns: 2 })).toMatchObject({ done: 1, queued: 1 });
    expect(one<{ s: number }>(k.ctx.db, "SELECT SUM(cost_cents) AS s FROM ai_runs")!.s).toBe(2); // deal drafts keep 2 cents
    expect(order(k, made[1]!.token)).toMatchObject({ status: "paid", tries: 0 });
    expect(getReportOrderDTO(k.ctx, made[1]!.token)!.problem).toBe("queued");
    expect((await processReportOrders(k.ctx)).queued).toBe(1);
    k.clock.advance(3601);
    expect((await processReportOrders(k.ctx)).done).toBe(1);
  });
});

describe("a failed report", () => {
  it("runs again when the operator asks, while its rows are kept", async () => {
    const k = kit();
    k.ctx.ai = { simulated: false, async complete() { throw new AppError("unavailable", "AI credits are empty"); }, async creditCents() { return 0; } };
    const o = await createReportOrder(k.ctx, { csv: CSV, regime: "self_employed", lang: "en" });
    pay(k, order(k, o.token).addr_index as number, 100_000, 1);
    await pollWallet(k.ctx, "watch");
    for (let t = 1; t <= 5; t++) { await processReportOrders(k.ctx); k.clock.advance(60 * t * t); }
    const failed = getReportOrderDTO(k.ctx, o.token)!;
    expect(failed).toMatchObject({ status: "failed", problem: "failed" });
    expect(() => retryReportOrder(k.ctx, 99)).toThrow(/not found/);
    k.ctx.ai = createFakeOverpay(); // credits topped up
    expect(retryReportOrder(k.ctx, failed.number)).toEqual({ number: failed.number, status: "paid" });
    expect(() => retryReportOrder(k.ctx, failed.number)).toThrow(/Only a failed report/);
    expect((await processReportOrders(k.ctx)).done).toBe(1);
    expect(getReportOrderDTO(k.ctx, o.token)!.report).not.toBeNull();
  });

  it("cannot run again once its rows are deleted", async () => {
    const k = kit();
    const o = await createReportOrder(k.ctx, { csv: CSV, regime: "self_employed", lang: "en" });
    run(k.ctx.db, "UPDATE report_orders SET status = 'failed', rows_json = NULL WHERE token = ?", o.token);
    expect(() => retryReportOrder(k.ctx, 1)).toThrow(/deleted already/);
  });
});

describe("deletion after 7 days", () => {
  it("clears the rows, what the AI saw and the report; the operator keeps revenue and cost", async () => {
    const k = kit();
    k.ctx.ai = createFakeOverpay();
    const o = await createReportOrder(k.ctx, { csv: CSV, regime: "self_employed", lang: "en" });
    pay(k, order(k, o.token).addr_index as number, 100_000, 1);
    await pollWallet(k.ctx, "watch");
    await settlePasses(k.ctx);
    await processReportOrders(k.ctx);
    const done = getReportOrderDTO(k.ctx, o.token)!;
    expect(done.deleteAt).toBe(new Date((k.clock.now() + REPORT_KEEP_SEC) * 1000).toISOString().replace(".000Z", "Z"));

    k.clock.advance(REPORT_KEEP_SEC - 1);
    expect(deleteDueReports(k.ctx)).toBe(0);
    k.clock.advance(1);
    expect((await processReportOrders(k.ctx)).deleted).toBe(1);
    const row = order(k, o.token);
    expect([row.rows_json, row.payload_json, row.report_json, row.rows_zat]).toEqual([null, null, null, 0]);
    const dto = getReportOrderDTO(k.ctx, o.token)!;
    expect(dto).toMatchObject({ status: "done", deleted: true, payload: null, report: null, rows: 3, rowsZec: null });
    const admin = reportsAdmin(k.ctx);
    expect(admin.revenue.zec).toBe("0.001");
    expect(admin.revenue.usdCents).toBeCloseTo(0.001 * 678.87 * 100, 2);
    expect(admin.orders).toMatchObject({ total: 1, done: 1 });
    expect(JSON.stringify(admin)).not.toMatch(/utest1|token|2026-12-0[13]/);
    // Nothing of the list or the report outlives the 7 days in ai_runs either: only the spend.
    expect(all(k.ctx.db, "SELECT output_json, payload_sha256 FROM ai_runs")).toEqual([{ output_json: null, payload_sha256: null }]);
  });

  it("an order nobody paid closes after 2 hours and loses its rows", async () => {
    const k = kit();
    const o = await createReportOrder(k.ctx, { csv: CSV, regime: "self_employed", lang: "en" });
    k.clock.advance(REPORT_UNPAID_SEC);
    expect((await processReportOrders(k.ctx)).expired).toBe(1);
    expect(order(k, o.token).rows_json).toBeNull();
    expect(getReportOrderDTO(k.ctx, o.token)!).toMatchObject({ status: "expired", pay: null, deleted: true });
  });

  it("an order whose payment never confirms closes too, and loses its rows", async () => {
    const k = kit();
    const o = await createReportOrder(k.ctx, { csv: CSV, regime: "self_employed", lang: "en" });
    pay(k, order(k, o.token).addr_index as number, 100_000, 0); // stays in the mempool, then is dropped
    await pollWallet(k.ctx, "watch");
    k.clock.advance(REPORT_UNPAID_SEC);
    expect((await processReportOrders(k.ctx)).expired).toBe(0); // in flight: still open
    expect(getReportOrderDTO(k.ctx, o.token)!.status).toBe("seen");
    k.clock.advance(REPORT_OPEN_MAX_SEC - REPORT_UNPAID_SEC);
    expect((await processReportOrders(k.ctx)).expired).toBe(1);
    expect(order(k, o.token)).toMatchObject({ status: "expired", rows_json: null, rows_zat: 0 });
  });
});

describe("demo payment", () => {
  it("simulates the payment only in demo mode with the in-memory wallet", async () => {
    const k = kit();
    k.ctx.ai = createFakeOverpay();
    const o = await createReportOrder(k.ctx, { csv: CSV, regime: "simplified", lang: "ru" });
    simulateReportPayment(k.ctx, o.token);
    expect(() => simulateReportPayment(k.ctx, o.token)).toThrow(/already on its way/);
    expect(getReportOrderDTO(k.ctx, o.token)!.status).toBe("seen");
    k.clock.advance(10);
    bumpSimulatedConfirmations(k.ctx);
    await processReportOrders(k.ctx);
    expect(getReportOrderDTO(k.ctx, o.token)!.status).toBe("done");
    expect(() => simulateReportPayment(k.ctx, o.token)).toThrow(/already paid/);

    const live = kit({ DEMO_MODE: false });
    const o2 = await createReportOrder(live.ctx, { csv: CSV, regime: "simplified", lang: "ru" });
    expect(() => simulateReportPayment(live.ctx, o2.token)).toThrow(AppError);
  });
});
