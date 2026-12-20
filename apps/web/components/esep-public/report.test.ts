// The Esep report page's words: counted lines (one / other), tenge in the report's language, "Ledger only" without a
// tax sentence. Node environment: React renders to a string.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { makeT } from "@/lib/i18n";
import { esepPublic } from "@/lib/i18n/esep-public";
import type { EsepReport, ReportOrderDTO, ReportRegime } from "./api";
import { form } from "./plural";
import { ReportView } from "./report-view";

const strip = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&quot;/g, '"').replace(/[ \t\r\n]+/g, " ");

function order(lang: "en" | "ru" | "kk", regime: ReportRegime): ReportOrderDTO {
  return {
    testnet: true, demo: true, number: 18, status: "done",
    price: { zat: "100000", zec: "0.001" }, paid: { zat: "100000", zec: "0.001" }, pay: null,
    period: { from: "2026-12-01", to: "2026-12-20" }, regime, lang, rows: 1, rowsZec: "0.25", payments: [],
    createdAt: "2026-12-20T09:58:00Z", deleteAt: "2026-12-27T10:00:00Z", keepDays: 7, unpaidHours: 2,
    paidAt: "2026-12-20T09:59:00Z", doneAt: "2026-12-20T10:00:00Z", deleted: false, payload: {},
    report: null, ai: { costCents: 0, simulated: true, fallback: false, attempts: 1 }, problem: null,
  };
}

/** As the server's FakeOverpay writes it: tenge with a decimal comma (core formatKztText) in every language. */
function report(tax: number, explanation: string): EsepReport {
  return {
    headline: "Income for the period: 1\u202F046\u202F869,09\u00A0₸",
    summary: "You received 1\u202F046\u202F869,09\u00A0₸ over the period (1 payment).",
    highlights: [],
    tax: { base_kzt: 1046869.09, tax_kzt: tax, regime_label: "Self-employed (4%)", explanation },
    flags: [], next_steps: [], disclaimer: "Draft for your accountant, not tax advice.",
  };
}

describe("counted lines", () => {
  it("say 1 payment and 3 payments in English, one text for every number in Russian and Kazakh", () => {
    const en = makeT(esepPublic, "en"), ru = makeT(esepPublic, "ru"), kk = makeT(esepPublic, "kk");
    expect(en(`order.rows.${form("en", 1)}`, { n: 1, zec: "0.25 TAZ" })).toBe("1 payment, 0.25 TAZ");
    expect(en(`order.rows.${form("en", 3)}`, { n: 3, zec: "3.3 TAZ" })).toBe("3 payments, 3.3 TAZ");
    expect(en(`upload.preview.rows.${form("en", 1)}`, { n: 1, zec: "0.25 TAZ" })).toBe("1 payment, 0.25 TAZ in all");
    expect(en(`upload.preview.columns.${form("en", 1)}`, { date: 1, amount: 2, ignored: 1 })).toMatch(/The other column stays/);
    expect(en(`upload.preview.columns.${form("en", 2)}`, { date: 1, amount: 2, ignored: 2 })).toMatch(/The other 2 columns stay/);
    expect(en(`order.report.cost.${form("en", 1)}`, { cents: 2, n: 1 })).toMatch(/, 1 call\.$/);
    for (const n of [1, 2, 5, 21]) {
      expect(ru(`order.rows.${form("ru", n)}`, { n, zec: "x" })).toBe(`Платежей: ${n}, x`);
      expect(kk(`order.rows.${form("kk", n)}`, { n, zec: "x" })).toBe(`${n} төлем, x`);
    }
  });
});

describe("ReportView", () => {
  it("writes every tenge amount of an English report with a decimal dot, the AI's text included", () => {
    const html = strip(renderToStaticMarkup(createElement(ReportView, {
      order: order("en", "self_employed"),
      report: report(41874.76, 'Tax under "Self-employed (4%)": 41\u202F874,76\u00A0₸. A draft for your accountant.'),
    })));
    expect(html).toContain("Income for the period: 1\u202F046\u202F869.09\u00A0₸");
    expect(html).toContain("41\u202F874.76\u00A0₸. A draft");
    expect(html).not.toMatch(/\d,\d\d\u00A0₸/);
  });

  it("keeps the decimal comma in Russian", () => {
    const html = strip(renderToStaticMarkup(createElement(ReportView, {
      order: order("ru", "self_employed"),
      report: report(41874.76, "Налог по режиму «Самозанятый (4%)»: 41\u202F874,76\u00A0₸."),
    })));
    expect(html).toContain("41\u202F874,76\u00A0₸.");
    expect(html).toContain("1\u202F046\u202F869,09\u00A0₸");
  });

  it("shows no tax sentence for Ledger only: the cell says no tax is computed", () => {
    const html = strip(renderToStaticMarkup(createElement(ReportView, {
      order: order("en", "general"),
      report: report(0, 'Tax under "Ledger only, no tax": 0\u00A0₸.'),
    })));
    expect(html).toContain("Not computed for this regime");
    expect(html).not.toContain("Tax under");
  });
});
