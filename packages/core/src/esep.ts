// Esep: the AI accountant. Owner: W-AI. Spec: ai-and-tax.md §1–6.
import { z } from "zod";
import type { Ctx } from "./ports.ts";
import { AppError, sha256 } from "./common.ts";
import { all, one, run } from "./db.ts";
import { almatyDate, tiynToKzt, zatToZec } from "./money.ts";
import { computeTax, flagText, formatKztText, incomeName, ledgerOnlyText, REGIMES, TAX_NOTES, type RegimeId } from "./tax-kz.ts";
import { incomeItems } from "./ledger.ts";
import { addUsage, looksCutOff, MAX_TOKENS, usageOf, type AiRequest, type AiUsage } from "./overpay.ts";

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
3. Say what was earned, from which plan, how many new subscribers versus renewals, and what the chosen regime means in practice. For regime id "general" (ledger only) no tax is computed: say that, and write no tax amount, not even 0.
4. Explain every flag in "computed.flags". You may add observations about the rows (for example one payment far above the plan price, or renewals falling week to week), phrased as questions for the creator, not conclusions.
5. Do not give legal certainty. Do not tell the user to hide income. If "network" is "testnet", say the tenge values are illustrative.
6. Reply with JSON only, matching this schema: {headline, summary, highlights[], tax:{base_kzt, tax_kzt, regime_label, explanation}, flags[{level, text}], next_steps[], disclaimer}.
7. Limits: headline ≤ 120 characters; summary ≤ 800; at most 5 highlights and 4 next_steps, each ≤ 180; tax.explanation ≤ 500; at most 6 flags, level "info" or "warn", text ≤ 280; disclaimer ≤ 280. tax.base_kzt and tax.tax_kzt are numbers, not strings.
8. Code checks every tenge amount (a number next to ₸, KZT, тг, тенге, теңге, tenge) in every text field against the input and rejects the report if one is not there. So write only tenge amounts that appear in the input. No averages, totals of your own, differences, income after tax, exchange rates or limits that are not in the input: say those in words. ZEC amounts, counts, dates and percentages are fine.
9. Think briefly; the JSON is what matters.`;

/** Trims over-long strings and arrays and maps unknown flag levels to "warn", so a report that is right but
 * wordy is kept. Also: a flag given as a plain string becomes an "info" flag; missing highlights, flags or next_steps
 * become empty lists; a missing disclaimer becomes the code's own; tax.base_kzt or tax.tax_kzt written as a plain
 * numeric string ("2000", "80.5") becomes that number. Numbers are never changed: checkEsepNumbers still compares
 * them with the payload. */
function normalizeEsep(raw: unknown, lang: Lang = "en"): unknown {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const r = raw as Record<string, unknown>;
  const cut = (v: unknown, n: number) => (typeof v === "string" && v.length > n ? v.slice(0, n - 1) + "…" : v);
  const list = (v: unknown, k: number, n: number) => (Array.isArray(v) ? v.slice(0, k).map((x) => cut(x, n)) : v === undefined || v === null ? [] : v);
  const num = (v: unknown) => (typeof v === "string" && /^\d{1,15}(?:\.\d{1,2})?$/.test(v.trim()) ? Number(v.trim()) : v);
  const tax = r.tax && typeof r.tax === "object" ? { ...(r.tax as Record<string, unknown>) } : r.tax;
  if (tax && typeof tax === "object") {
    const t = tax as Record<string, unknown>;
    t.explanation = cut(t.explanation, 600);
    t.base_kzt = num(t.base_kzt);
    t.tax_kzt = num(t.tax_kzt);
  }
  const flags = Array.isArray(r.flags)
    ? r.flags.slice(0, 6).map((f) => (typeof f === "string" ? { level: "info", text: cut(f, 300) }
      : f && typeof f === "object"
        ? { level: (f as { level?: unknown }).level === "info" ? "info" : "warn", text: cut((f as { text?: unknown }).text, 300) }
        : f))
    : r.flags === undefined || r.flags === null ? [] : r.flags;
  const disclaimer = r.disclaimer === undefined || r.disclaimer === null || r.disclaimer === "" ? L.disclaimer[lang] : cut(r.disclaimer, 300);
  return { ...r, headline: cut(r.headline, 140), summary: cut(r.summary, 900), highlights: list(r.highlights, 5, 200),
    next_steps: list(r.next_steps, 4, 200), disclaimer, tax, flags };
}

function extractJson(text: string): unknown {
  try { return JSON.parse(text); } catch { /* fall through to the first {…} block */ }
  const a = text.indexOf("{"), b = text.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(text.slice(a, b + 1)); } catch { return null; }
}

function collectNumbers(v: unknown, into: number[]): void {
  if (typeof v === "number") { if (Number.isFinite(v)) into.push(v); }
  else if (Array.isArray(v)) v.forEach((x) => collectNumbers(x, into));
  else if (v && typeof v === "object") Object.values(v).forEach((x) => collectNumbers(x, into));
}

const SCALES = [1e3, 1e6, 1e9, 1e12] as const;

/** What a payload number may be written as. `exact`: the number itself, rounded, floored or truncated ("12 500 ₸" and
 * "12 501 ₸" for 12 500,5). `scaled`: the number in thousands, millions or billions, rounded, floored or truncated to
 * 0–2 decimals, as "scale:decimals:digits" keys ("13 тыс." or "12,5 тыс." for 12 500,5), only where it is at least one
 * unit of that scale, so 500 is never "1 тыс.". */
function knownNumbers(values: number[]): { exact: Set<number>; scaled: Set<string> } {
  const exact = new Set<number>(), scaled = new Set<string>();
  for (const v of values) {
    for (const x of [v, Math.round(v), Math.floor(v), Math.trunc(v)]) exact.add(x);
    const cents = Math.round(v * 100);   // integer steps: 0.29 × 100 / 1 is 29, not 28.999…
    for (const s of SCALES) {
      if (Math.abs(cents) < s * 100) continue;
      for (let d = 0; d <= 2; d++) {
        const q = (cents * 10 ** d) / (s * 100);
        for (const k of [Math.round(q), Math.floor(q), Math.trunc(q)]) scaled.add(`${s}:${d}:${k}`);
      }
    }
  }
  return { exact, scaled };
}

// A number in the text: digit runs joined by "." or ",", and by any space (\p{Zs}: space, NBSP, thin, narrow NBSP …)
// or an apostrophe ("999’500") only as a thousands group (1–3 digits, then groups of exactly 3), so "2026 500 ₸" is
// 2026 and 500. A number glued to a letter or "×#№" ("W49", "×3") is a label and takes no space groups: "2026-W49 500 ₸"
// is 49 and 500. So is the month or day of a date after "-" or "/" ("2026-12", "25-01", "2026-12-05"): "2026-12 500 ₸"
// is 2026, 12 and 500.
const NUM_RE = new RegExp(
  String.raw`(?<label>(?<=[\p{L}×#№])(?<!kzt|tenge|тенге|теңге)\d+(?:[.,]\d+)*)` +
  String.raw`|(?<date>(?<=(?<![\d.,])(?:(?:19|20)\d{2}|0[1-9]|[12]\d|3[01])[-/])(?:0[1-9]|[12]\d|3[01])(?!\d|[.,]\d))` +
  String.raw`|(?:\d{1,3}(?:[\p{Zs}'’]\d{3}(?!\d))+|\d+)(?:[.,]\d+)*`,
  "giu");
// A number is a tenge amount when a currency marker touches it: "₸", "KZT", "tenge", "тенге" or "теңге" before it
// (spaces, ":", "=", a dash or ")" between, as in "KZT: 2,000", "KZT = 2,000", "KZT — 2,000" or "Income (KZT): 2,000"),
// or "₸", "KZT", "тг", "т.", "тенге", "теңге", "tenge" after it, maybe after "Kazakhstani", "казахстанских",
// "қазақстандық" or "астам" ("more than"), maybe in brackets with "in" or "в": "77 777 (in KZT)". The words may take a
// suffix such as "теңгеден"; "т.е.", "т.к." are not markers. Any case. A marker between two numbers belongs to the one
// before it. Numbers with no marker (percentages, years, dates, counts) are not checked. A minus glued to an amount
// ("−6,000 KZT", "KZT -6,000") makes it negative, and the payload has no negative amounts.
const PRE_RE = /(?:₸|(?<![\p{L}\p{N}])(?:kzt|tenge|тенге|теңге)(?!\p{L}))\s*[)\]]?[\s:=–—-]*$/iu;
const MINUS_RE = /(?:(?:^|[\s(\[:=₸])-|(?<!\p{N})−)$/u;
// After the number: an optional scale word ("5 млн", "7 тыс.", "7 тыс.тенге", "9 мың", "5 million", "5mn", "5MM",
// "7k", "2 bn", "2B", "5 трлн"; the Cyrillic "к" glued to the number or right before a marker, so "500 к оплате" is not
// 500 000, and "m" not before "-o-m"), then an optional marker, maybe in brackets: "77 777 (KZT)". A scale word
// multiplies the amount: "5 млн ₸" is checked as 5 000 000.
const SCALE_SRC = String.raw`\s*(?:тыс\p{L}*\.?|мың\p{L}*|thousand\p{L}*|млн\.?|миллиард\p{L}*|миллион\p{L}*|million\p{L}*|mln\.?|mn|млрд\.?|billion\p{L}*|bln\.?|bn|трлн\.?|триллион\p{L}*|trillion\p{L}*|k|mm|m|b)|к`;
const MARK_SRC = String.raw`₸|kzt(?!\p{L})|тг(?!\p{L})|т\.(?!\s?\p{L}\.)|тенге|теңге|tenge`;
const ADJ_SRC = String.raw`kazakhstani?|kazakh|казахстанск\p{L}*|қазақстандық|қазақ|астам|артық`;
const TAIL_RE = new RegExp(
  String.raw`(?<scale>\s*(?:тыс|млн|mln|млрд|bln|трлн)\.|(?:${SCALE_SRC})(?![\p{L}\p{N}]|-\p{L})` +
  String.raw`|\s+к(?=\s*[(\[]?\s*(?:${MARK_SRC})))?` +
  String.raw`(?<suf>\s*(?:[(\[]\s*(?:(?:in|в)\s+)?)?(?:(?:${ADJ_SRC})\s+)?(?:${MARK_SRC})[)\]]?)?`,
  "iuy");
const scaleOf = (w: string): number => {
  const x = w.trim().toLowerCase();
  return /^(?:тыс|мың|thousand|k$|к$)/u.test(x) ? 1e3
    : /^(?:млрд|миллиард|billion|bln|bn$|b$)/u.test(x) ? 1e9
    : /^(?:трлн|триллион|trillion)/u.test(x) ? 1e12 : 1e6;
};
// Ranges and lists: the other end is an amount too. Words: "KZT 2,000 to 6,000", "2,000 KZT to 6,000", "от 2 000 до
// 6 000 ₸", "2 000-нан 6 000 теңгеге дейін", "between 9,999 and 6,000 KZT", "99 999 и 6 000 ₸", "9 999 бен 12 500
// теңге". After an amount "до" and "and" reach the next number only when the marker came first ("₸ 2 000 до 6 000"),
// so "6 000 ₸ до 25.01" is a deadline. Dashes: "9 999–12 500 ₸", "9 999 - 12 500 ₸", "₸ 2 000–6 000". A near end with
// no scale takes the far end's when it is not larger: "5–7 млн ₸" is 5 000 000 to 7 000 000, "от 2 000 до 6 тыс. ₸" is
// 2 000 to 6 000.
const WORD_LINK_RE = /^\s+(to|до|and|or|и|или|және|немесе|мен|бен|пен)\s+$/iu;
const KK_FROM_RE = /^-[ндт][ае]н\s+$/iu;
const DASH_LINK_RE = /^(\s*)[-‐‑‒–—−](\s*)$/u;
// The end a marker would reach is not an amount when it has no scale and is a bare 1–2 digit number (a week, a day, a
// count: "Week 49 — 12 500 ₸", "Week 49–12 500 ₸", "KZT 6,000 – 4 payments", "₸ 500,02 до 25 января"), or, after a word
// or a spaced dash, a year or a date ("Декабрь 2026 — 12 500 ₸", "25.01 — 500 ₸", "за 12.2026 — 12 500 ₸"). So at most
// 99 ₸ next to a range goes unchecked.
const YEAR_RE = /^(?:19|20)\d{2}$/;
const DDMM_RE = /^(?:(?:0?[1-9]|[12]\d|3[01])\.(?:0[1-9]|1[0-2])(?:\.\d{2,4})?|(?:0?[1-9]|1[0-2])\.(?:19|20)\d{2})$/;
const SHORT_RE = /^\d{1,2}$/;
// The amounts this check can read: 1–3 digits (no leading zero) then 3-digit groups split by commas or by spaces (any
// \p{Zs}) or apostrophes, or plain digits, with a 1–2 digit decimal part after "." or ",". Payload tenge values never
// have more decimals, so anything else next to a currency ("9.999.999 ₸", "999.999 KZT", "12,500.567 KZT", the "000"
// left of "10-20 000 ₸" after "20" is read as a date) fails closed, not skipped.
const AMOUNT_RE = /^(?:[1-9]\d{0,2}(?:,\d{3})+|[1-9]\d{0,2}(?:[\p{Zs}'’]\d{3})+|0|[1-9]\d*)(?:[.,]\d{1,2})?$/u;

type Tok = {
  num: string; kind: "label" | "date" | "num"; ns: number; ne: number; // the digits and where they are
  s: number; e: number;                                                 // with a marker before, scale and marker after
  pre: boolean; cur: boolean; scale: number; neg: boolean;
};
type Link = "to" | "до" | "and" | "from" | "tight" | "spaced";

/** The numbers in `t` that a currency marker makes tenge amounts, as written, with the scale word's multiplier and
 * whether a minus is glued to them. */
function tengeAmounts(t: string): { num: string; scale: number; neg: boolean }[] {
  const toks: Tok[] = [];
  let prevEnd = 0;   // a marker already taken as the previous number's suffix is not this one's prefix
  for (const m of t.matchAll(NUM_RE)) {
    const ns = m.index!, ne = ns + m[0].length, p = PRE_RE.exec(t.slice(0, ns));
    const pre = p !== null && p.index >= prevEnd;
    TAIL_RE.lastIndex = ne;
    const g = TAIL_RE.exec(t)?.groups ?? {};   // both parts are optional: an empty match leaves lastIndex at ne
    const e = Math.max(ne, TAIL_RE.lastIndex);
    toks.push({ num: m[0], kind: m.groups?.label ? "label" : m.groups?.date ? "date" : "num", ns, ne,
      s: pre ? p!.index : ns, e, pre, cur: pre || g.suf !== undefined, scale: g.scale ? scaleOf(g.scale) : 1,
      neg: MINUS_RE.test(t.slice(0, ns)) });
    prevEnd = e;
  }

  // Whether x can be a range's near (a) or far (b) end: not a label, not part of a date. A date part with its own
  // scale or marker ("10-12 тыс. ₸") is an amount.
  const rangeEnd = (x: Tok, near: boolean): boolean =>
    x.kind !== "label" && !(x.kind === "date" && x.e === x.ne) && !/^0\d/.test(x.num)
    && !(near ? /\d[-./]$/.test(t.slice(0, x.ns)) : /^[-./]\d/.test(t.slice(x.ne)));
  // How a and b are joined, if they are; `x` is the end the marker would reach, `scale` the scale it would get.
  const link = (a: Tok, b: Tok, x: Tok, scale: number): Link | null => {
    if (/^\s*%/.test(t.slice(b.ne))) return null;   // "KZT 500.02 – 4% of income": a percentage is not an amount
    const gap = t.slice(a.e, b.s), w = WORD_LINK_RE.exec(gap), d = DASH_LINK_RE.exec(gap);
    const k: Link | null = w ? (/^(?:to|до)$/iu.test(w[1]!) ? w[1]!.toLowerCase() as Link : "and")
      : KK_FROM_RE.test(gap) ? "from" : d ? (d[1] !== "" || d[2] !== "" ? "spaced" : "tight") : null;
    if (!k || !rangeEnd(a, true) || !rangeEnd(b, false)) return null;
    if (scale === 1 && (SHORT_RE.test(x.num) || (k !== "tight" && (YEAR_RE.test(x.num) || DDMM_RE.test(x.num))))) return null;
    return k;
  };
  for (let i = 1; i < toks.length; i++) {          // a marker on the near end reaches the far end
    const a = toks[i - 1]!, b = toks[i]!;
    if (!a.cur || b.cur) continue;
    const k = link(a, b, b, b.scale);
    if (k && (a.pre || k === "to" || k === "tight")) b.cur = true;
  }
  for (let i = toks.length - 1; i > 0; i--) {      // a marker on the far end reaches the near end, with its scale
    const a = toks[i - 1]!, b = toks[i]!;
    if (!b.cur || a.cur) continue;
    const scale = a.scale === 1 && parseAmount(a.num) <= parseAmount(b.num) ? b.scale : a.scale;
    if (!link(a, b, a, scale)) continue;
    a.cur = true;
    a.scale = scale;
  }
  return toks.filter((x) => x.cur).map((x) => ({ num: x.num, scale: x.scale, neg: x.neg }));
}

/** The digits of an amount the shape of AMOUNT_RE, and how many of them are decimals: "12 500,50" → 1250050, 2. */
function amountDigits(s: string): { k: number; d: number } {
  const dec = /[.,](\d{1,2})$/.exec(s);
  const int = (dec ? s.slice(0, dec.index) : s).replace(/\D/g, "");
  return { k: Number(int + (dec?.[1] ?? "")), d: dec?.[1]?.length ?? 0 };
}

/** "12 500,50" → 12500.5, "2,000" → 2000, "2,5" → 2.5; ("12,5", 1000) → 12500 exactly, in integer steps. */
function parseAmount(s: string, scale = 1): number {
  const { k, d } = amountDigits(s);
  return (k * scale) / 10 ** d;
}

/** Every text of a report the reader sees, with where it is: headline, summary, tax.explanation, tax.regime_label,
 * highlights[i], flags[i], next_steps[i], disclaimer. All of them are checked, not only the prose. */
function reportTexts(r: EsepReportT): { at: string; text: string }[] {
  return [
    { at: "headline", text: r.headline }, { at: "summary", text: r.summary },
    { at: "tax.explanation", text: r.tax.explanation }, { at: "tax.regime_label", text: r.tax.regime_label },
    ...r.highlights.map((text, i) => ({ at: `highlights[${i}]`, text })),
    ...r.flags.map((f, i) => ({ at: `flags[${i}]`, text: f.text })),
    ...r.next_steps.map((text, i) => ({ at: `next_steps[${i}]`, text })),
    { at: "disclaimer", text: r.disclaimer },
  ];
}

type Known = ReturnType<typeof knownNumbers>;

function payloadNumbers(payload: Record<string, unknown>): Known {
  const values: number[] = [];
  collectNumbers({ computed: payload.computed, by_plan: payload.by_plan, by_week: payload.by_week, regime: payload.regime, payments: payload.payments }, values);
  return knownNumbers(values);
}

/** Null when every tenge amount in `raw` is a payload number; else a reason. */
function checkText(raw: string, known: Known): string | null {
  const t = raw.replace(/\p{Cf}/gu, "");   // zero-width and other format characters: "999\u200b500 ₸" is 999 500
  const odd = /(?![0-9])\p{Nd}/u.exec(t);   // fullwidth or other-script digits ("９９９ ₸") are never read, so fail
  if (odd) return `unparseable digit "${odd[0]}"`;
  for (const { num, scale, neg } of tengeAmounts(t)) {
    if (!AMOUNT_RE.test(num)) return `unparseable amount "${num}"`;
    const n = (neg ? -1 : 1) * parseAmount(num, scale);
    if (known.exact.has(n)) continue;
    // "1,3 млн ₸" for 1 297 500: a rounded figure at the scale written, with at least two significant digits.
    const { k, d } = amountDigits(num);
    if (!neg && scale > 1 && k >= 10 && known.scaled.has(`${scale}:${d}:${k}`)) continue;
    return `number ${n} not in payload`;
  }
  return null;
}

/** Null when the report's numbers match the payload; else a reason. Every text field is checked (reportTexts). */
export function checkEsepNumbers(report: EsepReportT, payload: Record<string, unknown>): string | null {
  const c = payload.computed as { income_kzt: number; tax_kzt: number };
  if (report.tax.base_kzt !== c.income_kzt) return "base_kzt differs";
  if (report.tax.tax_kzt !== c.tax_kzt) return "tax_kzt differs";
  const known = payloadNumbers(payload);
  for (const { text } of reportTexts(report)) {
    const bad = checkText(text, known);
    if (bad) return bad;
  }
  return null;
}

/**
 * The class of a run's problem (checkEsepNumbers, the JSON check or the request), with no figure or text from the
 * model in it: what log lines carry (PRIV-8). null when there was none.
 */
export function problemClass(problem: string): string | null {
  if (!problem) return null;
  if (/not in payload/.test(problem)) return "number_not_in_payload";
  if (/^unparseable digit/.test(problem)) return "unparseable_digit";
  if (/^unparseable amount/.test(problem)) return "unparseable_amount";
  if (/^(base|tax)_kzt differs$/.test(problem)) return "computed_differs";
  if (/^cut off; /.test(problem)) return "cut_off";
  if (/^invalid JSON shape/.test(problem)) return "invalid_json";
  if (/^request failed/.test(problem)) return "request_failed";
  return "other";
}

/** Sentences, split after . ! ? … when the next one starts with a capital letter, a digit or an opening quote or
 * bracket, so "7 тыс. ₸" and "т.е." stay whole. Used only to decide what to drop; the result is checked again whole. */
function sentences(text: string): string[] {
  return text.split(/(?<=[.!?…])\s+(?=[\p{Lu}\p{N}«"“(])/u).filter((x) => x.trim() !== "");
}

/** Cuts of a repair that drop list items only (the prose is the model's, untouched). */
const LIST_CUT = /^(?:highlights|flags|next_steps)\[\d+\]$/;

/**
 * Repair by removal, never by rewriting a number: drops the highlights, flags and next_steps that carry a tenge
 * amount not in the payload, drops such sentences from the summary and the tax explanation, and puts the code's own
 * text in place of a bad headline, regime label, disclaimer or an explanation with no sentence left. tax.base_kzt and
 * tax.tax_kzt are never repaired: a wrong one means the model did not copy the numbers, so the report is refused.
 * Returns null when nothing usable is left; else the report, which passes checkEsepNumbers whole, and what was cut.
 */
export function repairEsep(report: EsepReportT, payload: Record<string, unknown>, lang: Lang): { report: EsepReportT; cuts: string[] } | null {
  const c = payload.computed as { income_kzt: number; tax_kzt: number };
  if (report.tax.base_kzt !== c.income_kzt || report.tax.tax_kzt !== c.tax_kzt) return null;
  const known = payloadNumbers(payload);
  const cuts: string[] = [];
  const ok = (t: string) => checkText(t, known) === null;
  const prose = (at: string, text: string): string => {
    if (ok(text)) return text;
    const parts = sentences(text);
    const kept = parts.filter(ok);
    cuts.push(`${at}: ${parts.length - kept.length} of ${parts.length} sentences`);
    return kept.join(" ");
  };
  const keep = <T>(at: string, xs: T[], text: (x: T) => string): T[] => xs.filter((x, i) => (ok(text(x)) ? true : (cuts.push(`${at}[${i}]`), false)));

  const summary = prose("summary", report.summary);
  if (!summary.trim()) return null;
  let explanation = prose("tax.explanation", report.tax.explanation);
  if (!explanation.trim()) explanation = taxLine(payload, lang);
  const headline = ok(report.headline) ? report.headline : (cuts.push("headline"), L.headline[lang](c.income_kzt));
  const regimeLabel = ok(report.tax.regime_label) ? report.tax.regime_label
    : (cuts.push("tax.regime_label"), String((payload.regime as { label?: unknown }).label ?? ""));
  const disclaimer = ok(report.disclaimer) ? report.disclaimer : (cuts.push("disclaimer"), L.disclaimer[lang]);
  const out: EsepReportT = {
    headline, summary,
    highlights: keep("highlights", report.highlights, (x) => x),
    tax: { ...report.tax, regime_label: regimeLabel, explanation },
    flags: keep("flags", report.flags, (f) => f.text),
    next_steps: keep("next_steps", report.next_steps, (x) => x),
    disclaimer,
  };
  return checkEsepNumbers(out, payload) === null ? { report: out, cuts } : null;
}

// The code's own texts (the fallback report and repairEsep's stand-ins), each wholly in the report's language.
const L = {
  headline: { ru: (k: number) => `Доход за период: ${formatKztText(k)}`, en: (k: number) => `Income for the period: ${formatKztText(k)}`, kk: (k: number) => `Кезең табысы: ${formatKztText(k)}` },
  label: { ru: "ИИ-пояснение недоступно", en: "AI explanation unavailable", kk: "ЖИ түсіндірмесі қолжетімсіз" },
  // The counts under the label: payments, then new passes and renewals when the payload has them (a ledger month; an
  // uploaded list has payments only).
  counts: {
    ru: (n: number, a?: number, r?: number) => a === undefined || r === undefined ? `Платежей: ${n}.` : `Платежей: ${n} (новых подписок: ${a}, продлений: ${r}).`,
    en: (n: number, a?: number, r?: number) => a === undefined || r === undefined ? `Payments: ${n}.` : `Payments: ${n} (new: ${a}, renewals: ${r}).`,
    kk: (n: number, a?: number, r?: number) => a === undefined || r === undefined ? `Төлем саны: ${n}.` : `Төлем саны: ${n} (жаңа: ${a}, ұзарту: ${r}).`, // KK: proofread
  },
  taxExp: { ru: (t: number) => `Налог по выбранному режиму: ${formatKztText(t)} (расчёт программы).`, en: (t: number) => `Tax under the chosen regime: ${formatKztText(t)} (computed by the program).`, kk: (t: number) => `Таңдалған режим бойынша салық: ${formatKztText(t)} (бағдарлама есептеген).` },
  disclaimer: { ru: "Черновик для бухгалтера, не налоговая консультация.", en: "Draft for your accountant, not tax advice.", kk: "Бухгалтерге арналған жоба, салық кеңесі емес." },
};

/** The code's tax sentence: the computed tax, or for regime "general" (ledger only) that no tax is computed. */
function taxLine(payload: Record<string, unknown>, lang: Lang): string {
  const regime = payload.regime as { id?: unknown } | undefined;
  return regime?.id === "general" ? ledgerOnlyText(lang) : L.taxExp[lang]((payload.computed as { tax_kzt: number }).tax_kzt);
}

function fallbackReport(payload: Record<string, unknown>, lang: Lang): EsepReportT {
  const c = payload.computed as { income_kzt: number; tax_kzt: number; payments: number; new_passes?: number; renewals?: number; flags: string[] };
  const regime = payload.regime as { label: string; monthly_limit_kzt?: number | null };
  return {
    headline: L.headline[lang](c.income_kzt),
    summary: `${L.label[lang]}. ${L.counts[lang](c.payments, c.new_passes, c.renewals)}`,
    highlights: (payload.by_plan as { plan: string; income_kzt: number }[]).slice(0, 5).map((r) => `${incomeName(r.plan, lang)}: ${formatKztText(r.income_kzt)}`),
    tax: { base_kzt: c.income_kzt, tax_kzt: c.tax_kzt, regime_label: regime.label, explanation: taxLine(payload, lang) },
    flags: c.flags.slice(0, 6).map((f) => ({ level: f === "testnet_valuation" || f === "stale_rate" ? "info" as const : "warn" as const, text: flagText(f, lang, regime.monthly_limit_kzt ?? null) })),
    next_steps: [],
    disclaimer: `${L.label[lang]}. ${L.disclaimer[lang]}`,
  };
}

export interface EsepRunResult {
  report: unknown;
  payload: Record<string, unknown>;
  costCents: number;
  simulated: boolean;
  fallback: boolean;
  /** AI calls made (1 or 2). */
  attempts: number;
  /** Why the last attempt was refused (fallback), or why a repair was needed; null when the first answer was clean. */
  problem: string | null;
  /** What repairEsep cut from an otherwise valid answer; empty when nothing was cut. */
  repaired: string[];
  /** Tokens over all attempts, from Overpay's usage report; null for FakeOverpay. */
  usage: AiUsage | null;
  /** The model that answered last; null when no call returned. */
  model: string | null;
}

/** The second request: the payload again plus what was wrong, in words the model can act on. */
function retryPrompt(body: string, problem: string, cutOff: boolean): string {
  if (cutOff) return `${body}\n\nYour previous reply was cut off before the JSON was complete. Think briefly and reply with the JSON object only.`;
  if (problem.startsWith("invalid JSON shape")) return `${body}\n\nYour previous reply did not match the schema (${problem}). Reply with the JSON object only, every field present.`;
  return `${body}\n\nYour numbers did not match "computed" (${problem}). Copy them exactly. Never write a tenge amount that is not in the input: remove it or say it in words.`;
}

/**
 * Runs the report through ctx.ai, validates it (numbers must match the payload), records ai_runs. Two AI calls at
 * most: a cut-off answer is retried with twice the token room, a wrong one with the reason. An answer whose only
 * fault is a stray amount in some sentences or list items is kept with those removed (repairEsep): at once when only
 * list items go, else only if no clean answer comes. Falls back to a labelled deterministic report.
 */
export async function runEsepReport(ctx: Ctx, p: Params): Promise<EsepRunResult> {
  return runEsepPayload(ctx, buildEsepPayload(ctx, p), p);
}

/** runEsepReport on a payload built elsewhere (reports.ts: an uploaded list of payments). `kind` names the ai_runs row. */
export async function runEsepPayload(ctx: Ctx, payload: Record<string, unknown>, p: Params, kind = "esep"): Promise<EsepRunResult> {
  const body = JSON.stringify(payload);
  let cost = 0, simulated = ctx.ai.simulated, model: string | null = null;
  let report: EsepReportT | null = null, cuts: string[] = [];
  let candidate: { report: EsepReportT; cuts: string[]; problem: string } | null = null;
  let lastProblem = "", cutOff = false, attempts = 0, returned = 0, usage: AiUsage | null = null;

  for (let attempt = 0; attempt < 2 && !report; attempt++) {
    const req: AiRequest = {
      kind: "esep", system: SYSTEM, user: attempt === 0 ? body : retryPrompt(body, lastProblem, cutOff), maxCents: ctx.cfg.OVERPAY_MAX_CENTS_PER_CALL,
      ...(cutOff ? { maxTokens: 2 * (MAX_TOKENS.esep ?? 8000) } : {}),
    };
    try {
      const out = await ctx.ai.complete(req);
      attempts++; returned++;
      cost += out.chargedCents; simulated = out.simulated; model = out.model;
      usage = addUsage(usage, usageOf(out));
      cutOff = looksCutOff(out);
      const parsed = EsepReport.safeParse(normalizeEsep(extractJson(out.text), p.lang));
      if (!parsed.success) {
        lastProblem = (cutOff ? "cut off; " : "") + "invalid JSON shape: " + parsed.error.issues.slice(0, 4).map((i) => `${i.path.join(".") || "root"} ${i.message}`).join("; ");
        continue;
      }
      cutOff = false;
      const bad = checkEsepNumbers(parsed.data, payload);
      if (!bad) { report = parsed.data; break; }
      lastProblem = bad;
      const fixed = repairEsep(parsed.data, payload, p.lang);
      if (fixed && fixed.cuts.every((x) => LIST_CUT.test(x))) { report = fixed.report; cuts = fixed.cuts; break; }
      if (fixed && (!candidate || fixed.cuts.length < candidate.cuts.length)) candidate = { ...fixed, problem: bad };
    } catch (e) {
      // Nothing paid yet: pass it on (e.g. "AI credits are empty": the dashboard shows "top up AI"). After a paid
      // answer, keep going: its repaired candidate or the fallback is shown and its cost recorded in ai_runs below.
      if (e instanceof AppError && returned === 0) throw e;
      attempts++;
      lastProblem = e instanceof AppError ? `request failed: ${e.message}` : "request failed";
    }
  }
  if (!report && candidate) { report = candidate.report; cuts = candidate.cuts; lastProblem = candidate.problem; }

  const fallback = report === null;
  // Logs get the class of problem only (PRIV-8): the text can quote a figure the model wrote about someone's income,
  // and logs outlive every retention job. The full reason stays in the result for the caller.
  if (fallback) ctx.log.warn("esep.fallback", { problem: problemClass(lastProblem), attempts, simulated });
  else if (cuts.length) ctx.log.info("esep.repaired", { problem: problemClass(lastProblem), cuts, attempts });
  const final = report ?? fallbackReport(payload, p.lang);
  // An uploaded list (reports.ts, kind "esep_report") is someone else's income, deleted 7 days after the report: its
  // ai_runs row keeps the cost and no payload hash or output, so nothing of it outlives the order's own data.
  const own = kind === "esep";
  run(ctx.db,
    "INSERT INTO ai_runs(kind, period_from, period_to, lang, regime, model, payload_sha256, output_json, cost_cents, simulated, ok, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    kind, p.from, p.to, p.lang, p.regime, model, own ? sha256(body) : null, own ? JSON.stringify(final) : null, cost, simulated ? 1 : 0, fallback ? 0 : 1, ctx.clock.now());
  return {
    report: final, payload, costCents: cost, simulated, fallback, attempts,
    problem: fallback || cuts.length || attempts > 1 ? lastProblem || null : null, repaired: cuts, usage, model,
  };
}
