// Esep fixtures (.loop/web/flow-spec.md §6.7, §6.8, §6.9; job B0). Plain data and pure helpers: no React, no storage,
// no network. Sample mode answers GET /api/admin/esep/payload and POST /api/admin/esep/report with esepPayloadFor and
// esepRunFor; the preview route app/(public)/styleguide/flow/esep/[fixture]/page.tsx reads esepFixture(name, lang).
//
// The payload is built from the dashboard's sample ledger (lib/fixtures/dash.ts) exactly as the server builds it
// (packages/core/src/esep.ts buildEsepPayload, tax-kz.ts computeTax, read only), so a month's Esep totals equal that
// month's bar, its ledger and its wallet check. The fixtures' month is November 2026: a finished month with 30 pass
// payments, two Kepil fees and one stale rate, whose wallet check matches.
//
// What the server sends and lib/view-types.ts EsepPayload says differ (view-types is read only for this job):
//   - regime.label is sent (in the report language); regime.monthly_limit_kzt is null, not absent, outside
//     self-employed;
//   - computed.deal_fees_kzt and notes are sent;
//   - by_plan.price_kzt is null for "Kepil fees" and "Other income";
//   - payments rows have no `renewal` field (only computed.renewals counts renewals), and `plan` is "deal_fee" for a fee.
// The fixtures carry the server's values (EsepPayloadWire) and are handed to the screens as EsepPayload, so a preview
// shows what the live page will get. Screens must treat price_kzt as nullable and must not read payments[].renewal.
//
// The AI reports are written the way the server accepts them: every tenge amount in every text is a payload number
// (checkEsepNumbers), base_kzt and tax_kzt equal computed. The fallback report is the server's template, word for word.

import type { EsepParams } from "@/lib/esep";
import type { EsepLang, EsepPayload, EsepRegimeId, EsepReport, EsepRun, Form910 } from "@/lib/view-types";
import type { ReconcileDTO } from "@/components/dashboard/ledger-reconcile";
import { DASH_ESEP_RUN_CENTS, DASH_NOW, DASH_SUMMARY, incomeBetween, lastDayOf, reconcileFor, type DashIncomeItem } from "./dash";

// ---------- the payload as the server sends it

/** GET /api/admin/esep/payload, field for field (packages/core/src/esep.ts buildEsepPayload). */
export interface EsepPayloadWire {
  lang: EsepLang;
  period: { from: string; to: string; timezone: string };
  network: "testnet" | "mainnet";
  valuation: string;
  regime: { id: EsepRegimeId; label: string; rate: number; monthly_limit_kzt: number | null; filing: string };
  computed: {
    income_kzt: number;
    income_zec: string;
    tax_kzt: number;
    /** Pass payments only (Kepil fees are not counted here). */
    payments: number;
    new_passes: number;
    renewals: number;
    active_members_end: number;
    other_income_kzt: number;
    deal_fees_kzt: number;
    flags: string[];
  };
  notes: string[];
  by_plan: { plan: string; price_kzt: number | null; payments: number; income_kzt: number }[];
  by_week: { week: string; income_kzt: number }[];
  payments?: { date: string; plan: string; zec: string; kzt: number }[];
}

/** The wire payload, typed as the screens' EsepPayload (see the header: the values stay the server's). */
const asPayload = (w: EsepPayloadWire): EsepPayload => w as unknown as EsepPayload;

// ---------- tax rules (packages/core/src/tax-kz.ts)

interface RegimeRule {
  label: Record<EsepLang, string>;
  filing: string;
  rateBps: number;
  monthlyLimitTiyn: number | null;
  yearlyLimitTiyn: number | null;
}

const MRP_2026_TIYN = 4325 * 100;

export const ESEP_REGIMES: Record<EsepRegimeId, RegimeRule> = {
  self_employed: {
    label: { ru: "Самозанятый (4%)", en: "Self-employed (4%)", kk: "Өзін-өзі жұмыспен қамтыған (4%)" },
    filing: "self-employed regime (through the regime's app or bank; UNVERIFIED for crypto income)",
    rateBps: 400,
    monthlyLimitTiyn: 300 * MRP_2026_TIYN,
    yearlyLimitTiyn: null,
  },
  simplified: {
    label: { ru: "ИП, упрощённая декларация 910 (4%)", en: "Sole proprietor, simplified declaration 910 (4%)", kk: "ЖК, оңайлатылған декларация 910 (4%)" },
    filing: "form 910.00, twice a year",
    rateBps: 400,
    monthlyLimitTiyn: null,
    yearlyLimitTiyn: 600_000 * MRP_2026_TIYN,
  },
  general: {
    label: { ru: "Только учёт, без налога", en: "Ledger only, no tax", kk: "Тек есеп, салықсыз" },
    filing: "none",
    rateBps: 0,
    monthlyLimitTiyn: null,
    yearlyLimitTiyn: null,
  },
};

const TAX_NOTES = [
  "No official guidance exists on recording crypto income for a sole proprietor.",
  "Unbacked crypto is not recognized as a means of payment (Law on Digital Assets, Art. 12-1(2)).",
  "Selling ZEC later is property income (form 270.00); Esep does not compute it.",
];

const VALUATION = "ZEC/USD (CoinGecko, daily) × USD/KZT (National Bank of Kazakhstan, official) on each payment's day";

// ---------- building the payload

/** tiyn → tenge as a JSON number (Number(tiynToKzt(t))). */
const kzt = (tiyn: number) => Number((tiyn / 100).toFixed(2));

/** "2026-11-18" → "2026-W47" (esep.ts isoWeek). */
function isoWeek(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const y = d.getUTCFullYear();
  const w = Math.ceil(((d.getTime() - Date.UTC(y, 0, 1)) / 86_400_000 + 1) / 7);
  return `${y}-W${String(w).padStart(2, "0")}`;
}

/** "2026-W47" → "2026-11-16", the week's Monday. */
function weekMonday(week: string): string {
  const [y, w] = week.split("-W").map(Number);
  const jan4 = new Date(Date.UTC(y, 0, 4));
  const monday = Date.UTC(y, 0, 4) - ((jan4.getUTCDay() || 7) - 1) * 86_400_000 + (w - 1) * 7 * 86_400_000;
  return new Date(monday).toISOString().slice(0, 10);
}

const sumTiyn = (xs: DashIncomeItem[]) => xs.reduce((a, i) => a + i.tiyn, 0);

/** GET /api/admin/esep/payload in sample mode: buildEsepPayload over the sample ledger (testnet, Asia/Almaty). */
export function esepWireFor(p: EsepParams): EsepPayloadWire {
  const items = incomeBetween(p.from, p.to);
  const rule = ESEP_REGIMES[p.regime];
  const total = sumTiyn(items);
  const totalZat = items.reduce((a, i) => a + i.zat, 0);

  // tax-kz.ts computeTax
  const taxTiyn = Math.floor((total * rule.rateBps + 5000) / 10_000);
  const flags: string[] = [];
  if (p.regime === "self_employed" && rule.monthlyLimitTiyn !== null) {
    const monthly: Record<string, number> = {};
    for (const i of items) monthly[i.date.slice(0, 7)] = (monthly[i.date.slice(0, 7)] ?? 0) + i.tiyn;
    if (Object.values(monthly).some((v) => v > (rule.monthlyLimitTiyn as number))) flags.push("self_employed_limit_exceeded");
  }
  if (p.regime === "simplified" && rule.yearlyLimitTiyn !== null) {
    if (sumTiyn(incomeBetween(`${p.to.slice(0, 4)}-01-01`, p.to)) > rule.yearlyLimitTiyn) flags.push("ip910_limit_exceeded");
  }
  if (items.some((i) => i.row.rate.stale)) flags.push("stale_rate");
  flags.push("testnet_valuation");

  const passes = items.filter((i) => i.row.source === "pass");
  const planMap = new Map<string, { plan: string; price_kzt: number | null; payments: number; tiyn: number }>();
  const weekMap = new Map<string, number>();
  for (const i of items) {
    const name = i.row.source === "pass" ? (i.row.plan ?? "Pass") : i.row.source === "deal_fee" ? "Kepil fees" : "Other income";
    const e = planMap.get(name) ?? { plan: name, price_kzt: i.planPriceTiyn !== null ? kzt(i.planPriceTiyn) : null, payments: 0, tiyn: 0 };
    e.payments++;
    e.tiyn += i.tiyn;
    planMap.set(name, e);
    const w = isoWeek(i.date);
    weekMap.set(w, (weekMap.get(w) ?? 0) + i.tiyn);
  }

  return {
    lang: p.lang,
    period: { from: p.from, to: p.to, timezone: "Asia/Almaty" },
    network: "testnet",
    valuation: VALUATION,
    regime: {
      id: p.regime,
      label: rule.label[p.lang],
      rate: rule.rateBps / 10_000,
      monthly_limit_kzt: rule.monthlyLimitTiyn !== null ? kzt(rule.monthlyLimitTiyn) : null,
      filing: rule.filing,
    },
    computed: {
      income_kzt: kzt(total),
      income_zec: zatString(totalZat),
      tax_kzt: kzt(taxTiyn),
      payments: passes.length,
      new_passes: passes.filter((i) => !i.renewal).length,
      renewals: passes.filter((i) => i.renewal).length,
      // The server counts the passes giving access now, whatever the period.
      active_members_end: DASH_SUMMARY.activeMembers,
      other_income_kzt: kzt(sumTiyn(items.filter((i) => i.row.source === "other"))),
      deal_fees_kzt: kzt(sumTiyn(items.filter((i) => i.row.source === "deal_fee"))),
      flags,
    },
    notes: TAX_NOTES,
    by_plan: [...planMap.values()].map((e) => ({ plan: e.plan, price_kzt: e.price_kzt, payments: e.payments, income_kzt: kzt(e.tiyn) })),
    by_week: [...weekMap.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([week, t]) => ({ week, income_kzt: kzt(t) })),
    payments: items.map((i) => ({
      date: i.date,
      plan: i.row.source === "pass" ? (i.row.plan ?? "Pass") : i.row.source,
      zec: i.row.zec,
      kzt: kzt(i.tiyn),
    })),
  };
}

/** GET /api/admin/esep/form910 in sample mode: tax-form.ts buildForm910 over the sample ledger. */
export function form910For(q: { year: number; half: 1 | 2; rateBps?: number }): Form910 {
  const rateBps = q.rateBps ?? 400;
  const ids = Array.from({ length: 6 }, (_, i) => `${q.year}-${String((q.half === 1 ? 1 : 7) + i).padStart(2, "0")}`);
  const from = `${ids[0]}-01`;
  const to = lastDayOf(ids[5]);
  const items = incomeBetween(from, to);
  const whole = (tiyn: number) => Math.floor((tiyn + 50) / 100);
  const months = ids.map((month) => ({ month, incomeKzt: whole(sumTiyn(items.filter((i) => i.date.startsWith(month)))) }));
  const income = months.reduce((a, m) => a + m.incomeKzt, 0);
  const tax = whole(Math.floor((income * 100 * rateBps + 5000) / 10_000));
  const yours = ["910.00.005", "910.00.006", "910.00.007", "910.00.008", "910.00.009", "910.00.010"] as const;
  return {
    form: "910.00",
    year: q.year,
    half: q.half,
    from,
    to,
    closed: DASH_NOW.slice(0, 10) > to,
    testnet: true,
    rate: rateBps / 10_000,
    payments: items.length,
    months,
    lines: [
      { code: "910.00.001", valueKzt: income, source: "ledger" },
      { code: "910.00.002", valueKzt: 0, source: "you" },
      { code: "910.00.003", valueKzt: income, source: "computed" },
      { code: "910.00.004", valueKzt: tax, source: "computed" },
      ...yours.map((code) => ({ code, valueKzt: null, source: "you" as const })),
    ],
    appendix: { rate: rateBps / 10_000, incomeKzt: income, sharePct: 100, reductionKzt: 0, baseKzt: income, taxKzt: tax },
    // The sample ledger is 2026 only: 15 Aug 2026 is a Saturday, so that half is filed by the 17th.
    due: q.half === 1 ? { file: `${q.year}-08-17`, pay: `${q.year}-08-25` } : { file: `${q.year + 1}-02-15`, pay: `${q.year + 1}-02-25` },
    flags: [...(items.some((i) => i.row.rate.stale) ? ["stale_rate"] : []), "testnet_valuation"],
  };
}

/** 632766 → "0.00632766" (money.ts zatToZec). */
function zatString(z: number): string {
  const f = String(z % 100_000_000).padStart(8, "0").replace(/0+$/, "");
  return f ? `${Math.floor(z / 100_000_000)}.${f}` : String(Math.floor(z / 100_000_000));
}

/** The payload a screen gets (EsepPayload). */
export function esepPayloadFor(p: EsepParams): EsepPayload {
  return asPayload(esepWireFor(p));
}

// ---------- words for the reports

const MONTH: Record<EsepLang, string[]> = {
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  ru: ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"],
  kk: ["Қаңтар", "Ақпан", "Наурыз", "Сәуір", "Мамыр", "Маусым", "Шілде", "Тамыз", "Қыркүйек", "Қазан", "Қараша", "Желтоқсан"],
};
/** "In November": RU в + prepositional, KK locative. */
const IN_MONTH: Record<EsepLang, string[]> = {
  en: MONTH.en.map((m) => `In ${m}`),
  ru: ["В январе", "В феврале", "В марте", "В апреле", "В мае", "В июне", "В июле", "В августе", "В сентябре", "В октябре", "В ноябре", "В декабре"],
  kk: ["Қаңтарда", "Ақпанда", "Наурызда", "Сәуірде", "Мамырда", "Маусымда", "Шілдеде", "Тамызда", "Қыркүйекте", "Қазанда", "Қарашада", "Желтоқсанда"],
};
/** A day of the month: "16 Nov", "16 ноября", KK ablative "16 қарашадан" (the week that starts on it). */
const DAY_OF: Record<EsepLang, string[]> = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  ru: ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"],
  kk: ["қаңтардан", "ақпаннан", "наурыздан", "сәуірден", "мамырдан", "маусымнан", "шілдеден", "тамыздан", "қыркүйектен", "қазаннан", "қарашадан", "желтоқсаннан"],
};

/** A tenge amount as a person writes it, which the server's number check reads back exactly: "81,712.9" / "81 712,9". */
function amt(n: number, lang: EsepLang): string {
  const [int, frac] = n.toFixed(2).split(".");
  const sep = lang === "en" ? "," : "\u00A0";
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
  return frac === "00" ? grouped : `${grouped}${lang === "en" ? "." : ","}${frac}`;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The period in words: "November 2026" when it is one calendar month (or its first days), else "2026-11-01 – 2026-12-15". */
function periodWords(p: EsepPayloadWire, lang: EsepLang): { name: string; inName: string; isMonth: boolean } {
  const { from, to } = p.period;
  const isMonth = from.endsWith("-01") && from.slice(0, 7) === to.slice(0, 7);
  if (!isMonth) {
    const range = `${from} – ${to}`;
    return { name: range, inName: lang === "en" ? `From ${from} to ${to}` : lang === "ru" ? "За период" : "Кезеңде", isMonth };
  }
  const m = Number(from.slice(5, 7)) - 1;
  const y = from.slice(0, 4);
  return { name: lang === "kk" ? `${y} жылғы ${MONTH.kk[m].toLowerCase()}` : `${MONTH[lang][m]} ${y}`, inName: IN_MONTH[lang][m], isMonth };
}

// ---------- the AI report (a clean answer: checkEsepNumbers passes, nothing repaired)

/** The draft an AI answer reads like, for any payload: what Esep's prompt asks for (esep.ts SYSTEM rules 2–7). */
export function esepAiReport(p: EsepPayloadWire): EsepReport {
  const lang = p.lang;
  const A = (n: number) => amt(n, lang);
  const c = p.computed;
  const { name, inName, isMonth } = periodWords(p, lang);
  const plans = p.by_plan.filter((r) => r.plan !== "Kepil fees" && r.plan !== "Other income");
  const top = plans.reduce<(typeof plans)[number] | null>((best, r) => (!best || r.income_kzt > best.income_kzt ? r : best), null);
  const fees = p.by_plan.find((r) => r.plan === "Kepil fees");
  const best = p.by_week.reduce<(typeof p.by_week)[number] | null>((b, w) => (!b || w.income_kzt > b.income_kzt ? w : b), null);
  const pct = `${Math.round(p.regime.rate * 10_000) / 100}`;
  const regime = p.regime.id;
  const limitHit = c.flags.includes("self_employed_limit_exceeded");
  const weekDay = (w: string) => {
    const d = weekMonday(w);
    return { day: Number(d.slice(8)), month: Number(d.slice(5, 7)) - 1 };
  };

  if (lang === "ru") {
    const summary = [
      `${inName} вы получили ${A(c.income_kzt)} ₸: платежей за пропуска — ${c.payments} (новых — ${c.new_passes}, продлений — ${c.renewals})${fees ? `, комиссии Kepil — ${A(fees.income_kzt)} ₸` : ""}.`,
      top ? `Больше всего принёс тариф «${top.plan}»: ${A(top.income_kzt)} ₸, платежей — ${top.payments}.` : "",
      regime === "simplified"
        ? `По упрощённой декларации (910) отложите на налог ${A(c.tax_kzt)} ₸.`
        : regime === "self_employed"
          ? `Как самозанятому отложите на налог ${A(c.tax_kzt)} ₸.`
          : "В режиме «только учёт» налог не считается.",
      "Это платежи в тестовой сети, поэтому суммы в тенге условные.",
    ];
    return {
      headline: `${isMonth ? name : "Период"}: доход ${A(c.income_kzt)} ₸`,
      summary: summary.filter(Boolean).join(" "),
      highlights: [
        ...p.by_plan.slice(0, 4).map((r) =>
          r.plan === "Kepil fees" ? `Комиссии Kepil: ${A(r.income_kzt)} ₸, сделок — ${r.payments}` : `${r.plan}: ${A(r.income_kzt)} ₸, платежей — ${r.payments}`,
        ),
        ...(best ? [`Лучшая неделя — с ${weekDay(best.week).day} ${DAY_OF.ru[weekDay(best.week).month]}: ${A(best.income_kzt)} ₸`] : []),
      ].slice(0, 5),
      tax: {
        base_kzt: c.income_kzt,
        tax_kzt: c.tax_kzt,
        regime_label: p.regime.label,
        explanation:
          regime === "simplified"
            ? `${pct}% от ${A(c.income_kzt)} ₸ — это ${A(c.tax_kzt)} ₸. Программа взяла ${pct}%; маслихат может установить ставку от 2% до 6%. Декларация 910.00 подаётся дважды в год.`
            : regime === "self_employed"
              ? `${pct}% от ${A(c.income_kzt)} ₸ — это ${A(c.tax_kzt)} ₸. Лимит для самозанятых — ${A(p.regime.monthly_limit_kzt ?? 0)} ₸ в месяц; ${limitHit ? "доход его превысил, обсудите это с бухгалтером." : "доход его не превысил."}`
              : "Только учёт: налог не считается. Используйте эти итоги с режимом, по которому вы отчитываетесь.",
      },
      flags: flagsText(c.flags, lang),
      next_steps: [
        "Покажите черновик бухгалтеру, прежде чем что-то подавать.",
        `Сохраните CSV журнала за ${isMonth ? name.toLowerCase() : "этот период"} вместе с документами.`,
        regime === "simplified"
          ? "Добавьте доход за этот месяц к итогу полугодия для декларации 910.00."
          : regime === "self_employed"
            ? "Уточните у бухгалтера, как самозанятому учитывать доход в криптовалюте."
            : "Выберите налоговый режим, чтобы увидеть строку налога.",
      ],
      disclaimer: "Черновик для бухгалтера, не налоговая консультация.",
    };
  }

  if (lang === "kk") {
    const summary = [
      `${inName} сіз ${A(c.income_kzt)} ₸ алдыңыз: рұқсатнама төлемдері — ${c.payments} (жаңа — ${c.new_passes}, ұзарту — ${c.renewals})${fees ? `, Kepil комиссиясы — ${A(fees.income_kzt)} ₸` : ""}.`,
      top ? `Ең көп табысты «${top.plan}» тарифі әкелді: ${A(top.income_kzt)} ₸, төлемдер — ${top.payments}.` : "",
      regime === "simplified"
        ? `910 оңайлатылған декларациясы бойынша салыққа ${A(c.tax_kzt)} ₸ қалдырыңыз.`
        : regime === "self_employed"
          ? `Өзін-өзі жұмыспен қамтыған ретінде салыққа ${A(c.tax_kzt)} ₸ қалдырыңыз.`
          : "«Тек есеп» режимінде салық есептелмейді.",
      "Бұл тестілік желідегі төлемдер, сондықтан теңге сомалары шартты.",
    ];
    return {
      headline: `${isMonth ? MONTH.kk[Number(p.period.from.slice(5, 7)) - 1] + " " + p.period.from.slice(0, 4) : "Кезең"}: табыс ${A(c.income_kzt)} ₸`,
      summary: summary.filter(Boolean).join(" "),
      highlights: [
        ...p.by_plan.slice(0, 4).map((r) =>
          r.plan === "Kepil fees" ? `Kepil комиссиясы: ${A(r.income_kzt)} ₸, мәмілелер — ${r.payments}` : `${r.plan}: ${A(r.income_kzt)} ₸, төлемдер — ${r.payments}`,
        ),
        ...(best ? [`Ең табысты апта — ${weekDay(best.week).day} ${DAY_OF.kk[weekDay(best.week).month]} басталған: ${A(best.income_kzt)} ₸`] : []),
      ].slice(0, 5),
      tax: {
        base_kzt: c.income_kzt,
        tax_kzt: c.tax_kzt,
        regime_label: p.regime.label,
        explanation:
          regime === "simplified"
            ? `${A(c.income_kzt)} ₸ сомасының ${pct}%-ы — ${A(c.tax_kzt)} ₸. Бағдарлама ${pct}% алды; мәслихат мөлшерлемені 2%-дан 6%-ға дейін белгілей алады. 910.00 декларациясы жылына екі рет тапсырылады.`
            : regime === "self_employed"
              ? `${A(c.income_kzt)} ₸ сомасының ${pct}%-ы — ${A(c.tax_kzt)} ₸. Өзін-өзі жұмыспен қамтығандар үшін айлық шек — ${A(p.regime.monthly_limit_kzt ?? 0)} ₸; ${limitHit ? "табыс одан асты, бұл туралы бухгалтермен ақылдасыңыз." : "табыс одан аспады."}`
              : "Тек есеп: салық есептелмейді. Бұл қорытындыларды өзіңіз есеп беретін режиммен пайдаланыңыз.",
      },
      flags: flagsText(c.flags, lang),
      next_steps: [
        "Бір нәрсе тапсырмас бұрын жобаны бухгалтерге көрсетіңіз.",
        `${isMonth ? name : "Осы кезең"} бойынша тізілімнің CSV экспортын құжаттарыңызбен бірге сақтаңыз.`,
        regime === "simplified"
          ? "Осы айдың табысын 910.00 декларациясының жарты жылдық қорытындысына қосыңыз."
          : regime === "self_employed"
            ? "Өзін-өзі жұмыспен қамтыған ретінде криптовалютадағы табысты қалай есепке алу керектігін бухгалтерден сұраңыз."
            : "Салық жолын көру үшін салық режимін таңдаңыз.",
      ],
      disclaimer: "Бухгалтерге арналған жоба, салық кеңесі емес.",
    };
  }

  const summary = [
    // The total holds both: the pass payments, then the Kepil fees (as RU and KK say it). The passes' own sum is not a
    // payload number, so the server's number check would refuse it; the count says it instead.
    `${inName} you received ${A(c.income_kzt)} ₸: ${plural(c.payments, "pass payment", "pass payments")} (${c.new_passes} new, ${plural(c.renewals, "renewal", "renewals")})${fees ? ` and ${A(fees.income_kzt)} ₸ in Kepil fees` : ""}.`,
    top ? `${top.plan} brought the most: ${A(top.income_kzt)} ₸ from ${plural(top.payments, "payment", "payments")}.` : "",
    regime === "simplified"
      ? `On the simplified declaration (910), set aside ${A(c.tax_kzt)} ₸ for tax.`
      : regime === "self_employed"
        ? `As self-employed, set aside ${A(c.tax_kzt)} ₸ for tax.`
        : "Ledger-only mode computes no tax.",
    "These are testnet payments, so the tenge values are for practice.",
  ];
  return {
    headline: `${isMonth ? name : "This period"}: ${A(c.income_kzt)} ₸ of income`,
    summary: summary.filter(Boolean).join(" "),
    highlights: [
      ...p.by_plan.slice(0, 4).map((r) =>
        r.plan === "Kepil fees"
          ? `Kepil fees: ${A(r.income_kzt)} ₸ from ${plural(r.payments, "released deal", "released deals")}`
          : `${r.plan}: ${A(r.income_kzt)} ₸ from ${plural(r.payments, "payment", "payments")}`,
      ),
      ...(best ? [`Best week: the week of ${weekDay(best.week).day} ${DAY_OF.en[weekDay(best.week).month]}, ${A(best.income_kzt)} ₸`] : []),
    ].slice(0, 5),
    tax: {
      base_kzt: c.income_kzt,
      tax_kzt: c.tax_kzt,
      regime_label: p.regime.label,
      explanation:
        regime === "simplified"
          ? `${pct}% of ${A(c.income_kzt)} ₸ is ${A(c.tax_kzt)} ₸. The program used ${pct}%; your local council (maslikhat) may set a rate between 2% and 6%. Form 910.00 is filed twice a year.`
          : regime === "self_employed"
            ? `${pct}% of ${A(c.income_kzt)} ₸ is ${A(c.tax_kzt)} ₸. The self-employed limit is ${A(p.regime.monthly_limit_kzt ?? 0)} ₸ a month; ${limitHit ? "income went over it, so talk to your accountant." : "income stayed under it."}`
            : "Ledger only: no tax is computed. Use these totals with the regime you file under.",
    },
    flags: flagsText(c.flags, lang),
    next_steps: [
      "Show this draft to your accountant before you file anything.",
      `Keep the ledger's CSV export for ${isMonth ? name : "this period"} with your records.`,
      regime === "simplified"
        ? "Add this month's income to your half-year total for form 910.00."
        : regime === "self_employed"
          ? "Ask your accountant how to record crypto income as self-employed."
          : "Pick your tax regime to see the tax line.",
    ],
    disclaimer: "Draft for your accountant, not tax advice.",
  };
}

const FLAG_TEXT: Record<string, { level: "info" | "warn"; text: Record<EsepLang, string> }> = {
  stale_rate: {
    level: "warn",
    text: {
      en: "At least one payment was valued with the last known rate, because that day's rate was missing. Ask your accountant whether to revalue it.",
      ru: "Хотя бы один платёж оценён по последнему известному курсу: курса за тот день не было. Спросите бухгалтера, нужно ли его пересчитать.",
      kk: "Кем дегенде бір төлем соңғы белгілі бағам бойынша бағаланды: сол күнгі бағам болмады. Оны қайта есептеу керек пе, бухгалтерден сұраңыз.",
    },
  },
  testnet_valuation: {
    level: "info",
    text: {
      en: "Testnet: TAZ has no value, so the tenge figures are for practice.",
      ru: "Тестовая сеть: TAZ ничего не стоит, суммы в тенге условные.",
      kk: "Тестілік желі: TAZ-тың құны жоқ, теңге сомалары шартты.",
    },
  },
  self_employed_limit_exceeded: {
    level: "warn",
    text: {
      en: "Income went over the self-employed monthly limit. Talk to your accountant about registering as a sole proprietor.",
      ru: "Доход превысил месячный лимит для самозанятых. Обсудите с бухгалтером регистрацию ИП.",
      kk: "Табыс өзін-өзі жұмыспен қамтығандардың айлық шегінен асты. ЖК тіркеу туралы бухгалтермен ақылдасыңыз.",
    },
  },
  ip910_limit_exceeded: {
    level: "warn",
    text: {
      en: "Income this year is over the 910 limit. Talk to your accountant before the next declaration.",
      ru: "Доход за год превысил лимит для 910. Обсудите это с бухгалтером до следующей декларации.",
      kk: "Жылдық табыс 910 шегінен асты. Келесі декларацияға дейін бухгалтермен ақылдасыңыз.",
    },
  },
};

function flagsText(flags: string[], lang: EsepLang): EsepReport["flags"] {
  return flags.filter((f) => FLAG_TEXT[f]).map((f) => ({ level: FLAG_TEXT[f].level, text: FLAG_TEXT[f].text[lang] }));
}

// ---------- the fallback report (esep.ts fallbackReport, word for word)

const L = {
  headline: { ru: (k: number) => `Доход за период: ${k} ₸`, en: (k: number) => `Income for the period: ${k} KZT`, kk: (k: number) => `Кезең табысы: ${k} ₸` },
  label: { ru: "ИИ-пояснение недоступно (AI explanation unavailable)", en: "AI explanation unavailable", kk: "ЖИ түсіндірмесі қолжетімсіз (AI explanation unavailable)" },
  taxExp: {
    ru: (t: number) => `Налог по выбранному режиму: ${t} ₸ (расчёт программы).`,
    en: (t: number) => `Tax under the chosen regime: ${t} KZT (computed by the program).`,
    kk: (t: number) => `Таңдалған режим бойынша салық: ${t} ₸ (бағдарлама есептеген).`,
  },
  disclaimer: { ru: "Черновик для бухгалтера, не налоговая консультация.", en: "Draft for your accountant, not tax advice.", kk: "Бухгалтерге арналған жоба, салық кеңесі емес." },
  testnet: { ru: "Тестовая сеть: суммы в тенге условные.", en: "Testnet: tenge values are illustrative.", kk: "Тестілік желі: теңге сомалары шартты." },
};

/** What the server shows when no AI answer passes its checks: the labelled template, built from the payload alone. */
export function esepFallbackReport(p: EsepPayloadWire): EsepReport {
  const lang = p.lang;
  const c = p.computed;
  return {
    headline: L.headline[lang](c.income_kzt),
    summary: `${L.label[lang]}. ${[c.payments, c.new_passes, c.renewals].join(" / ")}`,
    highlights: p.by_plan.slice(0, 5).map((r) => `${r.plan}: ${r.income_kzt}`),
    tax: { base_kzt: c.income_kzt, tax_kzt: c.tax_kzt, regime_label: p.regime.label, explanation: L.taxExp[lang](c.tax_kzt) },
    flags: c.flags.slice(0, 6).map((f) => ({
      level: f === "testnet_valuation" || f === "stale_rate" ? ("info" as const) : ("warn" as const),
      text: f === "testnet_valuation" ? L.testnet[lang] : f,
    })),
    next_steps: [],
    disclaimer: `${L.label[lang]}. ${L.disclaimer[lang]}`,
  };
}

// ---------- runs (POST /api/admin/esep/report)

/**
 * POST /api/admin/esep/report in sample mode: no AI is called. `simulated` is true (the report shows "Sample AI
 * answer") and the cost is 0. `fallback: true` gives the server's template instead, as after two failed AI calls.
 */
export function esepRunFor(p: EsepParams, opts: { fallback?: boolean } = {}): EsepRun {
  const wire = esepWireFor(p);
  return {
    report: opts.fallback ? esepFallbackReport(wire) : esepAiReport(wire),
    payload: asPayload(wire),
    costCents: 0,
    simulated: !opts.fallback,
    fallback: !!opts.fallback,
  };
}

// ---------- the §6.9 fixtures

/** The fixtures' month: November 2026, simplified declaration 910. */
export const ESEP_RANGE = { from: "2026-11-01", to: lastDayOf("2026-11") } as const;
/** A month before the first payment: §6.9 esep-no-income. */
export const ESEP_NO_INCOME_RANGE = { from: "2026-06-01", to: lastDayOf("2026-06") } as const;

export function esepParams(lang: EsepLang = "en", range: { from: string; to: string } = ESEP_RANGE, regime: EsepRegimeId = "simplified"): EsepParams {
  return { from: range.from, to: range.to, regime, lang };
}

export const ESEP_FIXTURE_NAMES = ["esep-ready", "esep-steps", "esep-report", "esep-report-fallback", "esep-no-income", "print"] as const;
export type EsepFixtureName = (typeof ESEP_FIXTURE_NAMES)[number];

export function isEsepFixtureName(name: string): name is EsepFixtureName {
  return (ESEP_FIXTURE_NAMES as readonly string[]).includes(name);
}

export interface EsepFixture {
  name: EsepFixtureName;
  /** What the fixture shows, for people reading this file (the index has its own words in lib/flow/preview.ts). */
  shows: string;
  /** The frozen clock (ISO). */
  now: string;
  /** The controls: month, regime, report language. */
  params: EsepParams;
  /** "What Esep sees". */
  payload: EsepPayload;
  /** The draft on screen; null before "Draft with Esep". */
  run: EsepRun | null;
  /** The step loader frozen at this step (1–4: step 3 spins); absent when not drafting. */
  step?: 1 | 2 | 3 | 4;
  /** The wallet check badge for the period (GET /api/admin/reconcile). */
  reconcile: ReconcileDTO;
  /** localStorage["qaqpa:esep:drafted"] (the checklist's fifth row). */
  drafted: boolean;
}

/**
 * One fixture in a report language. The AI draft is a clean answer at the cost of the real November run (0.662
 * cents via Overpay, not simulated), so the preview shows the live chips; the fallback is the server's template after
 * the AI could not be reached (cost 0).
 */
export function esepFixture(name: EsepFixtureName, lang: EsepLang = "en"): EsepFixture {
  const params = esepParams(lang, name === "esep-no-income" ? ESEP_NO_INCOME_RANGE : ESEP_RANGE);
  const wire = esepWireFor(params);
  const payload = asPayload(wire);
  const reconcile = reconcileFor({ month: params.from.slice(0, 7) });
  const base = { name, now: DASH_NOW, params, payload, reconcile, run: null, drafted: false };
  const ai: EsepRun = { report: esepAiReport(wire), payload, costCents: DASH_ESEP_RUN_CENTS, simulated: false, fallback: false };
  switch (name) {
    case "esep-ready":
      return { ...base, shows: "Ready to draft November: the controls and what Esep sees" };
    case "esep-steps":
      return { ...base, shows: "Drafting, frozen at step 3 of 4", step: 3 };
    case "esep-report":
      return { ...base, shows: "The AI draft for November, its numbers checked against the ledger", run: ai, drafted: true };
    case "esep-report-fallback":
      return {
        ...base,
        shows: "The template draft, when the AI service couldn't be reached",
        run: { report: esepFallbackReport(wire), payload, costCents: 0, simulated: false, fallback: true },
        drafted: true,
      };
    case "esep-no-income":
      return { ...base, shows: "June: no income, so nothing to draft" };
    case "print":
      return { ...base, shows: "The November draft, printed (A4, black on white)", run: ai, drafted: true };
  }
}

/** Every fixture in English. */
export const ESEP_FIXTURES: Record<EsepFixtureName, EsepFixture> = Object.fromEntries(
  ESEP_FIXTURE_NAMES.map((n) => [n, esepFixture(n)]),
) as Record<EsepFixtureName, EsepFixture>;

/** The November payload (simplified, English), the AI run, the fallback run and June's empty payload. */
export const ESEP_PAYLOAD: EsepPayload = ESEP_FIXTURES["esep-ready"].payload;
export const ESEP_RUN: EsepRun = ESEP_FIXTURES["esep-report"].run as EsepRun;
export const ESEP_RUN_FALLBACK: EsepRun = ESEP_FIXTURES["esep-report-fallback"].run as EsepRun;
export const ESEP_PAYLOAD_NO_INCOME: EsepPayload = ESEP_FIXTURES["esep-no-income"].payload;
