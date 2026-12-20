// Mock answers for /esep and /esep/r/<token> under NEXT_PUBLIC_USE_MOCKS=1 (plain `next dev` with no server), loaded on
// demand by ./api.ts. Orders live in this browser tab's memory (a reload forgets them): "Simulate payment" makes one
// seen, it confirms 3 s later, and a demo report is ready 3 s after that. The numbers follow the server's rule at fixed
// rates (ZEC/USD 678.87 × USD/KZT 465.59); the text is a fixed demo in the report's language (the server's labels and
// FakeOverpay's sentences), labelled as a simulated AI.
import { ApiError } from "@/lib/api";
import { formatKzt } from "@/lib/format";
import type { EsepReport, NewOrder, ReportInfoDTO, ReportLang, ReportOrderDTO, ReportRegime } from "./api";
import { zatToZec } from "./csv";

const PRICE_ZAT = 100_000;
const KZT_PER_ZEC = 678.87 * 465.59;
const STEP_MS = 3000;
/** packages/core/src/tax-kz.ts REGIMES labels. */
const LABEL: Record<ReportLang, Record<ReportRegime, string>> = {
  en: { self_employed: "Self-employed (4%)", simplified: "Sole proprietor, simplified declaration 910 (4%)", general: "Ledger only, no tax" },
  ru: { self_employed: "Самозанятый (4%)", simplified: "ИП, упрощённая декларация 910 (4%)", general: "Только учёт, без налога" },
  kk: { self_employed: "Өзін-өзі жұмыспен қамтыған (4%)", simplified: "ЖК, оңайлатылған декларация 910 (4%)", general: "Тек есеп, салықсыз" },
};
const TEXT = {
  en: {
    headline: (k: string) => `Income for the period: ${k}`,
    summary: (k: string, n: number) => `You received ${k} over the period (${n === 1 ? "1 payment" : `${n} payments`}).`,
    highlight: (k: string) => `Uploaded payments: ${k}`,
    tax: (k: string, l: string) => `Tax under "${l}": ${k}. A draft for your accountant.`,
    ledger: "Ledger only: no tax is computed for this regime.",
    testnet: "Testnet: the tenge values are illustrative.",
    next: "Show this report to your accountant.",
    disclaimer: "Draft for your accountant, not tax advice.",
  },
  ru: {
    headline: (k: string) => `Доход за период: ${k}`,
    summary: (k: string, n: number) => `За период получено ${k}. Платежей: ${n}.`,
    highlight: (k: string) => `Загруженные платежи: ${k}`,
    tax: (k: string, l: string) => `Налог по режиму «${l}»: ${k}. Это черновик для бухгалтера.`,
    ledger: "Только учёт: налог для этого режима не считается.",
    testnet: "Тестовая сеть: суммы в тенге условные.",
    next: "Покажите отчёт бухгалтеру.",
    disclaimer: "Черновик для бухгалтера, не налоговая консультация.",
  },
  kk: {
    headline: (k: string) => `Кезең табысы: ${k}`,
    summary: (k: string, n: number) => `Кезеңде ${k} алынды (${n} төлем).`,
    highlight: (k: string) => `Жүктелген төлемдер: ${k}`, // KK: proofread
    tax: (k: string, l: string) => `«${l}» режимі бойынша салық: ${k}. Бұл бухгалтерге арналған жоба.`,
    ledger: "Тек есеп: бұл режимде салық есептелмейді.", // KK: proofread
    testnet: "Тестілік желі: теңге сомалары шартты.",
    next: "Есепті бухгалтерге көрсетіңіз.",
    disclaimer: "Бухгалтерге арналған жоба, салық кеңесі емес.",
  },
} satisfies Record<ReportLang, unknown>;

interface MockOrder { dto: ReportOrderDTO; rows: [string, number][]; paidAt: number | null }
const orders = new Map<string, MockOrder>();
const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
const round2 = (n: number) => Math.round(n * 100) / 100;

export function info(): ReportInfoDTO {
  return { testnet: true, demo: true, price: { zat: String(PRICE_ZAT), zec: zatToZec(PRICE_ZAT) }, maxRows: 500, maxDays: 31, keepDays: 7, unpaidHours: 2, maxCsvChars: 15_500, maxZec: 100_000 };
}

export function createOrder(b: NewOrder): { token: string; number: number; url: string } {
  const rows = b.csv.split("\n").filter(Boolean).map((l) => { const [d, z] = l.split(","); return [d!, Math.round(Number(z) * 1e8)] as [string, number]; });
  const token = `mock${Math.random().toString(36).slice(2).padEnd(18, "0")}`;
  const number = orders.size + 1;
  const now = Date.now();
  const address = "utest1mockaddressforthedemoonlyxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx";
  const memo = `Esep report ${number}`;
  const rowsZat = rows.reduce((a, r) => a + r[1], 0);
  orders.set(token, {
    rows, paidAt: null,
    dto: {
      testnet: true, demo: true, number, status: "awaiting",
      price: { zat: String(PRICE_ZAT), zec: zatToZec(PRICE_ZAT) }, paid: { zat: "0", zec: "0" },
      pay: { zat: String(PRICE_ZAT), zec: zatToZec(PRICE_ZAT), address, uri: `zcash:${address}?amount=${zatToZec(PRICE_ZAT)}&memo=${btoa(memo).replace(/=+$/, "")}`, memo },
      period: { from: b.from, to: b.to }, regime: b.regime, lang: b.lang, rows: rows.length, rowsZec: zatToZec(rowsZat), payments: [],
      createdAt: iso(now), deleteAt: iso(now + 2 * 3600_000), keepDays: 7, unpaidHours: 2, paidAt: null, doneAt: null, deleted: false,
      payload: null, report: null, ai: null, problem: null,
    },
  });
  return { token, number, url: `/esep/r/${token}` };
}

export function simulatePay(token: string): { txid: string } {
  const o = orders.get(token);
  if (!o) throw new ApiError("not_found", "Report not found.", 404);
  if (o.dto.status !== "awaiting") throw new ApiError("conflict", "This report is already paid or closed.", 409);
  o.paidAt = Date.now();
  return { txid: "mock".padEnd(64, "0") };
}

function payloadOf(o: MockOrder): { payload: Record<string, unknown>; report: EsepReport } {
  const incomeZec = o.rows.reduce((a, r) => a + r[1], 0) / 1e8;
  const income = round2(incomeZec * KZT_PER_ZEC);
  const rate = o.dto.regime === "general" ? 0 : 0.04;
  const tax = round2(income * rate);
  const lang = o.dto.lang, L = TEXT[lang], label = LABEL[lang][o.dto.regime];
  const kzt = (v: number) => formatKzt(v, { tiyn: !Number.isInteger(v), lang });
  const payload = {
    lang: o.dto.lang, period: { ...o.dto.period, timezone: "Asia/Almaty" }, network: "testnet",
    source: "uploaded list of received payments: dates and ZEC amounts only",
    regime: { id: o.dto.regime, label, rate },
    computed: { income_kzt: income, income_zec: String(incomeZec), tax_kzt: tax, payments: o.rows.length, flags: ["testnet_valuation"] },
    payments: o.rows.map(([date, zat]) => ({ date, zec: zatToZec(zat), kzt: round2((zat / 1e8) * KZT_PER_ZEC) })),
  };
  const report: EsepReport = {
    headline: L.headline(kzt(income)),
    summary: L.summary(kzt(income), o.rows.length),
    highlights: [L.highlight(kzt(income))],
    tax: { base_kzt: income, tax_kzt: tax, regime_label: label, explanation: rate > 0 ? L.tax(kzt(tax), label) : L.ledger },
    flags: [{ level: "info", text: L.testnet }],
    next_steps: [L.next],
    disclaimer: L.disclaimer,
  };
  return { payload, report };
}

export function getOrder(token: string): ReportOrderDTO {
  const o = orders.get(token);
  if (!o) throw new ApiError("not_found", "Report not found (mock orders live only in this tab).", 404);
  if (o.paidAt !== null && o.dto.status !== "done") {
    const since = Date.now() - o.paidAt;
    const d = o.dto;
    d.payments = [{ at: iso(o.paidAt), zec: d.price.zec, confirmations: since >= STEP_MS ? 1 : 0, simulated: true }];
    if (since < STEP_MS) { d.status = "seen"; }
    else {
      d.pay = null; d.paid = { ...d.price }; d.paidAt = iso(o.paidAt + STEP_MS);
      const { payload, report } = payloadOf(o);
      d.payload = payload;
      if (since < 2 * STEP_MS) d.status = "running";
      else {
        const done = o.paidAt + 2 * STEP_MS;
        Object.assign(d, { status: "done", report, doneAt: iso(done), deleteAt: iso(done + 7 * 86400_000), ai: { costCents: 0, simulated: true, fallback: false, attempts: 1 } });
      }
    }
  }
  return structuredClone(o.dto);
}
