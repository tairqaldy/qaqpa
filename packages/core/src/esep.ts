// Esep: the AI accountant. Owner: W-AI. Spec: ai-and-tax.md §1–6.
import { z } from "zod";
import type { Ctx } from "./ports.ts";
import { AppError, sha256 } from "./common.ts";
import { all, one, run } from "./db.ts";
import { almatyDate, tiynToKzt, zatToZec } from "./money.ts";
import { computeTax, REGIMES, TAX_NOTES, type RegimeId } from "./tax-kz.ts";
import { incomeItems } from "./ledger.ts";

export type Regime = RegimeId;
export type Lang = "ru" | "en" | "kk";

type Params = { from: string; to: string; regime: Regime; lang: Lang };

const MAX_ROWS = 200;
const kzt = (tiyn: number): number => Number(tiynToKzt(tiyn));

function isoWeek(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const y = d.getUTCFullYear();
  const w = Math.ceil(((d.getTime() - Date.UTC(y, 0, 1)) / 86_400_000 + 1) / 7);
  return `${y}-W${String(w).padStart(2, "0")}`;
}

function checkDates(p: Params): void {
  const ok = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
  if (!ok(p.from) || !ok(p.to) || p.from > p.to) throw new AppError("invalid", "Invalid period");
  if (!REGIMES[p.regime]) throw new AppError("invalid", "Unknown tax regime");
}

/** The exact JSON the AI sees (F-ESEP-1). No addresses, txids, Telegram ids or memos. */
export function buildEsepPayload(ctx: Ctx, p: Params): Record<string, unknown> {
  checkDates(p);
  const items = incomeItems(ctx, p.from, p.to);
  const rule = REGIMES[p.regime];

  const total = items.reduce((a, i) => a + i.tiyn, 0);
  const totalZat = items.reduce((a, i) => a + i.zat, 0);
  const otherTiyn = items.filter((i) => i.source === "other").reduce((a, i) => a + i.tiyn, 0);
  const feesTiyn = items.filter((i) => i.source === "deal_fee").reduce((a, i) => a + i.tiyn, 0);

  const monthly: Record<string, number> = {};
  for (const i of items) monthly[i.date.slice(0, 7)] = (monthly[i.date.slice(0, 7)] ?? 0) + i.tiyn;
  let ytd: number | undefined;
  if (p.regime === "simplified") ytd = incomeItems(ctx, `${p.to.slice(0, 4)}-01-01`, p.to).reduce((a, i) => a + i.tiyn, 0);
  const tax = computeTax(p.regime, total, {
    monthlyIncomeTiyn: monthly, yearToDateTiyn: ytd,
    anyStaleRate: items.some((i) => i.stale), testnet: ctx.cfg.NETWORK === "testnet",
  });

  const inRange = (ts: number) => { const d = almatyDate(ts); return d >= p.from && d <= p.to; };
  const evCount = (type: string) => all<{ ts: number }>(ctx.db, "SELECT ts FROM events WHERE type = ?", type).filter((e) => inRange(e.ts)).length;
  const activeEnd = one<{ n: number }>(ctx.db,
    "SELECT COUNT(*) AS n FROM passes WHERE (status = 'active' AND (expires_at IS NULL OR expires_at > ?)) OR status = 'grace'", ctx.clock.now())?.n ?? 0;

  const planMap = new Map<string, { plan: string; price_kzt: number | null; payments: number; tiyn: number }>();
  const weekMap = new Map<string, number>();
  for (const i of items) {
    const name = i.source === "pass" ? (i.plan ?? "Pass") : i.source === "deal_fee" ? "Kepil fees" : "Other income";
    const e = planMap.get(name) ?? { plan: name, price_kzt: i.planPriceTiyn !== null ? kzt(i.planPriceTiyn) : null, payments: 0, tiyn: 0 };
    e.payments++; e.tiyn += i.tiyn; planMap.set(name, e);
    const w = isoWeek(i.date);
    weekMap.set(w, (weekMap.get(w) ?? 0) + i.tiyn);
  }

  const payload: Record<string, unknown> = {
    lang: p.lang,
    period: { from: p.from, to: p.to, timezone: "Asia/Almaty" },
    network: ctx.cfg.NETWORK,
    valuation: "ZEC/USD (CoinGecko, daily) × USD/KZT (National Bank of Kazakhstan, official) on each payment's day",
    regime: {
      id: rule.id, label: rule.label[p.lang], rate: tax.rateBps / 10_000,
      monthly_limit_kzt: rule.monthlyLimitTiyn !== null ? kzt(rule.monthlyLimitTiyn) : null, filing: rule.filing,
    },
    computed: {
      income_kzt: kzt(total), income_zec: zatToZec(totalZat), tax_kzt: kzt(tax.taxTiyn),
      payments: items.filter((i) => i.source === "pass").length,
      new_passes: evCount("pass.activated"), renewals: evCount("pass.renewed"), active_members_end: activeEnd,
      other_income_kzt: kzt(otherTiyn), deal_fees_kzt: kzt(feesTiyn),
      flags: tax.flags,
    },
    notes: TAX_NOTES,
    by_plan: [...planMap.values()].map((e) => ({ plan: e.plan, price_kzt: e.price_kzt, payments: e.payments, income_kzt: kzt(e.tiyn) })),
    by_week: [...weekMap.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([week, t]) => ({ week, income_kzt: kzt(t) })),
  };
  // Rows are capped; beyond the cap only the aggregates go.
  if (items.length <= MAX_ROWS) {
    payload.payments = items.map((i) => ({
      date: i.date, plan: i.source === "pass" ? i.plan : i.source, zec: zatToZec(i.zat), kzt: kzt(i.tiyn),
    }));
  }
  return payload;
}

// ---------------------------------------------------------------- output schema and checks
const EsepReport = z.object({
  headline: z.string().max(140),
  summary: z.string().max(900),
  highlights: z.array(z.string().max(200)).max(5),
  tax: z.object({ base_kzt: z.number(), tax_kzt: z.number(), regime_label: z.string(), explanation: z.string().max(600) }),
  flags: z.array(z.object({ level: z.enum(["info", "warn"]), text: z.string().max(300) })).max(6),
  next_steps: z.array(z.string().max(200)).max(4),
  disclaimer: z.string().max(300),
});
export type EsepReportT = z.infer<typeof EsepReport>;

const SYSTEM = `You are Esep, a careful bookkeeping assistant for a creator in Kazakhstan who is paid in shielded Zcash (ZEC).
You receive JSON. Income is already converted to tenge and tax is already computed by code.
Rules:
1. Never compute, round or change a number. Copy numbers exactly from "computed", "by_plan" and "by_week".
2. Write in the language given by "lang": ru = Russian, kk = Kazakh, en = English. Plain words, short sentences, no jargon. Never mention JSON keys or field names (such as computed.income_kzt or by_plan): talk about money, plans and people.
3. Say what was earned, from which plan, how many new subscribers versus renewals, and what the chosen regime means in practice.
4. Explain every flag in "computed.flags". You may add observations about the rows (for example one payment far above the plan price, or renewals falling week to week), phrased as questions for the creator, not conclusions.
5. Do not give legal certainty. Do not tell the user to hide income. If "network" is "testnet", say the tenge values are illustrative.
6. Reply with JSON only, matching this schema: {headline, summary, highlights[], tax:{base_kzt, tax_kzt, regime_label, explanation}, flags[{level, text}], next_steps[], disclaimer}.
7. Limits: headline ≤ 120 characters; summary ≤ 800; at most 5 highlights and 4 next_steps, each ≤ 180; tax.explanation ≤ 500; at most 6 flags, level "info" or "warn", text ≤ 280; disclaimer ≤ 280. tax.base_kzt and tax.tax_kzt are numbers, not strings.`;

/** Trims over-long strings and arrays and maps unknown flag levels to "warn", so a report that is right but
 * wordy is kept. Numbers are never touched: checkEsepNumbers still compares them with the payload. */
function normalizeEsep(raw: unknown): unknown {
  if (!raw || typeof raw !== "object") return raw;
  const r = raw as Record<string, unknown>;
  const cut = (v: unknown, n: number) => (typeof v === "string" && v.length > n ? v.slice(0, n - 1) + "…" : v);
  const list = (v: unknown, k: number, n: number) => (Array.isArray(v) ? v.slice(0, k).map((x) => cut(x, n)) : v);
  const tax = r.tax && typeof r.tax === "object" ? { ...(r.tax as Record<string, unknown>) } : r.tax;
  if (tax && typeof tax === "object") (tax as Record<string, unknown>).explanation = cut((tax as Record<string, unknown>).explanation, 600);
  const flags = Array.isArray(r.flags)
    ? r.flags.slice(0, 6).map((f) => (f && typeof f === "object"
      ? { level: (f as { level?: unknown }).level === "info" ? "info" : "warn", text: cut((f as { text?: unknown }).text, 300) }
      : f))
    : r.flags;
  return { ...r, headline: cut(r.headline, 140), summary: cut(r.summary, 900), highlights: list(r.highlights, 5, 200),
    next_steps: list(r.next_steps, 4, 200), disclaimer: cut(r.disclaimer, 300), tax, flags };
}

function extractJson(text: string): unknown {
  try { return JSON.parse(text); } catch { /* fall through to the first {…} block */ }
  const a = text.indexOf("{"), b = text.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(text.slice(a, b + 1)); } catch { return null; }
}

function collectNumbers(v: unknown, into: Set<number>): void {
  if (typeof v === "number") { into.add(v); into.add(Math.round(v)); }
  else if (Array.isArray(v)) v.forEach((x) => collectNumbers(x, into));
  else if (v && typeof v === "object") Object.values(v).forEach((x) => collectNumbers(x, into));
}

// A number in the text: digit runs joined by "." or ",", and by a space, NBSP, thin space or narrow NBSP only as a
// thousands group (1–3 digits, then groups of exactly 3), so "2026 500 ₸" is 2026 and 500. A number glued to a letter
// or "×#№" ("W49", "×3") is a label and takes no space groups: "2026-W49 500 ₸" is 49 and 500.
const NUM_RE = new RegExp(
  String.raw`(?<=[\p{L}×#№])(?<!kzt|tenge|тенге|теңге)\d+(?:[.,]\d+)*` +
  String.raw`|(?:\d{1,3}(?:[ \u00a0\u202f\u2009]\d{3}(?!\d))+|\d+)(?:[.,]\d+)*`,
  "giu");
// A number is a tenge amount when a currency marker touches it: "₸", "KZT", "tenge", "тенге" or "теңге" before it
// (spaces, ":" or "):" between, as in "KZT: 2,000" or "Income (KZT): 2,000"), or "₸", "KZT", "тг", "тенге", "теңге",
// "tenge" after it (the words may take a suffix such as "теңгеден"). Any case. A marker between two numbers belongs
// to the one before it. Numbers with no marker (percentages, years, dates, counts) are not checked.
const PRE_RE = /(?:₸|(?<![\p{L}\p{N}])(?:kzt|tenge|тенге|теңге)(?!\p{L}))\)?[\s:]*$/iu;
const SUF_RE = /\s*(?:₸|kzt(?!\p{L})|тг(?!\p{L})|тенге|теңге|tenge)/iuy;
// The far end of a range is an amount too: "KZT 2,000 to 6,000", "2,000 KZT to 6,000", "от 2 000 до 6 000 ₸".
// Not "6 000 ₸ до 25.01": after an amount "до" is read as a deadline unless the marker came first.
const RANGE_RE = /^\s+(to|до)\s+$/iu;
// The amounts this check can read: 1–3 digits then 3-digit groups split by one kind of separator (comma or a space),
// or plain digits, with a 1–2 digit decimal part after "." or ",". Payload tenge values never have more decimals, so
// anything else next to a currency ("9.999.999 ₸", "999.999 KZT", "12,500.567 KZT") fails closed, not skipped.
const AMOUNT_RE = /^(?:\d{1,3}([ ,\u00a0\u202f\u2009])\d{3}(?:\1\d{3})*|\d+)(?:[.,]\d{1,2})?$/u;

/** The numbers in `t` that a currency marker makes tenge amounts, as written. */
function tengeAmounts(t: string): string[] {
  const toks: { num: string; s: number; e: number; pre: boolean; cur: boolean }[] = [];
  let prevEnd = 0;   // a marker already taken as the previous number's suffix is not this one's prefix
  for (const m of t.matchAll(NUM_RE)) {
    const s = m.index!, p = PRE_RE.exec(t.slice(0, s));
    const pre = p !== null && p.index >= prevEnd;
    SUF_RE.lastIndex = s + m[0].length;
    const suf = SUF_RE.exec(t) !== null;
    const e = suf ? SUF_RE.lastIndex : s + m[0].length;
    toks.push({ num: m[0], s: pre ? p!.index : s, e, pre, cur: pre || suf });
    prevEnd = e;
  }
  const link = (a: (typeof toks)[number], b: (typeof toks)[number]) => RANGE_RE.exec(t.slice(a.e, b.s))?.[1]!.toLowerCase();
  for (let i = 1; i < toks.length; i++) {
    const a = toks[i - 1]!, b = toks[i]!, w = link(a, b);
    if (a.cur && !b.cur && w && (a.pre || w === "to")) b.cur = true;
  }
  for (let i = toks.length - 1; i > 0; i--) {
    const a = toks[i - 1]!, b = toks[i]!;
    if (b.cur && !a.cur && link(a, b)) a.cur = true;
  }
  return toks.filter((x) => x.cur).map((x) => x.num);
}

/** "12 500,50" → 12500.5, "2,000" → 2000, "2,5" → 2.5 (the shape is already checked by AMOUNT_RE). */
function parseAmount(s: string): number {
  const dec = /[.,](\d{1,2})$/.exec(s);
  const int = (dec ? s.slice(0, dec.index) : s).replace(/\D/g, "");
  return Number(dec ? `${int}.${dec[1]}` : int);
}

/** Null when the report's numbers match the payload; else a reason. */
export function checkEsepNumbers(report: EsepReportT, payload: Record<string, unknown>): string | null {
  const c = payload.computed as { income_kzt: number; tax_kzt: number };
  if (report.tax.base_kzt !== c.income_kzt) return "base_kzt differs";
  if (report.tax.tax_kzt !== c.tax_kzt) return "tax_kzt differs";
  const known = new Set<number>();
  collectNumbers({ computed: payload.computed, by_plan: payload.by_plan, by_week: payload.by_week, regime: payload.regime, payments: payload.payments }, known);
  const texts = [report.summary, report.headline, report.tax.explanation, ...report.highlights];
  for (const t of texts) {
    for (const a of tengeAmounts(t)) {
      if (!AMOUNT_RE.test(a)) return `unparseable amount "${a}"`;
      const n = parseAmount(a);
      if (!known.has(n)) return `number ${n} not in payload`;
    }
  }
  return null;
}

const L = {
  headline: { ru: (k: number) => `Доход за период: ${k} ₸`, en: (k: number) => `Income for the period: ${k} KZT`, kk: (k: number) => `Кезең табысы: ${k} ₸` },
  label: { ru: "ИИ-пояснение недоступно (AI explanation unavailable)", en: "AI explanation unavailable", kk: "ЖИ түсіндірмесі қолжетімсіз (AI explanation unavailable)" },
  taxExp: { ru: (t: number) => `Налог по выбранному режиму: ${t} ₸ (расчёт программы).`, en: (t: number) => `Tax under the chosen regime: ${t} KZT (computed by the program).`, kk: (t: number) => `Таңдалған режим бойынша салық: ${t} ₸ (бағдарлама есептеген).` },
  disclaimer: { ru: "Черновик для бухгалтера, не налоговая консультация.", en: "Draft for your accountant, not tax advice.", kk: "Бухгалтерге арналған жоба, салық кеңесі емес." },
  testnet: { ru: "Тестовая сеть: суммы в тенге условные.", en: "Testnet: tenge values are illustrative.", kk: "Тест желісі: теңге сомалары шартты." },
};

function fallbackReport(payload: Record<string, unknown>, lang: Lang): EsepReportT {
  const c = payload.computed as { income_kzt: number; tax_kzt: number; payments: number; new_passes: number; renewals: number; flags: string[] };
  const regime = payload.regime as { label: string };
  return {
    headline: L.headline[lang](c.income_kzt),
    summary: `${L.label[lang]}. ${c.payments} / ${c.new_passes} / ${c.renewals}`,
    highlights: (payload.by_plan as { plan: string; income_kzt: number }[]).slice(0, 5).map((r) => `${r.plan}: ${r.income_kzt}`),
    tax: { base_kzt: c.income_kzt, tax_kzt: c.tax_kzt, regime_label: regime.label, explanation: L.taxExp[lang](c.tax_kzt) },
    flags: c.flags.slice(0, 6).map((f) => ({ level: f === "testnet_valuation" || f === "stale_rate" ? "info" as const : "warn" as const, text: f === "testnet_valuation" ? L.testnet[lang] : f })),
    next_steps: [],
    disclaimer: `${L.label[lang]}. ${L.disclaimer[lang]}`,
  };
}

/** Runs the report through ctx.ai, validates it (numbers must match the payload), records ai_runs. Falls back to a labelled deterministic report. */
export async function runEsepReport(ctx: Ctx, p: Params): Promise<{ report: unknown; payload: Record<string, unknown>; costCents: number; simulated: boolean; fallback: boolean }> {
  const payload = buildEsepPayload(ctx, p);
  const body = JSON.stringify(payload);
  let cost = 0, simulated = ctx.ai.simulated, model: string | null = null;
  let report: EsepReportT | null = null;
  let lastProblem = "";

  for (let attempt = 0; attempt < 2 && !report; attempt++) {
    const user = attempt === 0 ? body : `${body}\n\nYour numbers did not match "computed" (${lastProblem}). Copy them exactly.`;
    try {
      const out = await ctx.ai.complete({ kind: "esep", system: SYSTEM, user, maxCents: ctx.cfg.OVERPAY_MAX_CENTS_PER_CALL });
      cost += out.chargedCents; simulated = out.simulated; model = out.model;
      const parsed = EsepReport.safeParse(normalizeEsep(extractJson(out.text)));
      if (!parsed.success) { lastProblem = "invalid JSON shape: " + parsed.error.issues.slice(0, 4).map((i) => `${i.path.join(".") || "root"} ${i.message}`).join("; "); continue; }
      const bad = checkEsepNumbers(parsed.data, payload);
      if (bad) { lastProblem = bad; continue; }
      report = parsed.data;
    } catch (e) {
      if (e instanceof AppError) throw e;   // e.g. "AI credits are empty": the dashboard shows "top up AI"
      lastProblem = "request failed";
    }
  }

  const fallback = report === null;
  if (fallback) ctx.log.warn("esep.fallback", { problem: lastProblem, simulated });
  const final = report ?? fallbackReport(payload, p.lang);
  run(ctx.db,
    "INSERT INTO ai_runs(kind, period_from, period_to, lang, regime, model, payload_sha256, output_json, cost_cents, simulated, ok, created_at) VALUES ('esep',?,?,?,?,?,?,?,?,?,?,?)",
    p.from, p.to, p.lang, p.regime, model, sha256(body), JSON.stringify(final), cost, simulated ? 1 : 0, fallback ? 0 : 1, ctx.clock.now());
  return { report: final, payload, costCents: cost, simulated, fallback };
}
