// Kazakh tax rules as data. Owner: W-AI. Spec: ai-and-tax.md §2.
// All amounts are integer tiyn (1 KZT = 100 tiyn). Rates are integer basis points.
// Regime ids follow the esep.ts type: "simplified" is the ИП 910 simplified declaration,
// "general" is the ledger-only mode (no tax computed).

export type RegimeId = "self_employed" | "simplified" | "general";

/** MRP 2026 = 4,325 KZT. */
export const MRP_2026_TIYN = 4325 * 100;

export interface RegimeRule {
  id: RegimeId;
  label: Record<"ru" | "en" | "kk", string>;
  filing: string;
  rateBps: number;                 // 400 = 4%
  /** Self-employed: income limit per calendar month, in tiyn. */
  monthlyLimitTiyn: number | null;
  /** ИП 910: income limit per calendar year, in tiyn. */
  yearlyLimitTiyn: number | null;
  /** The creator may edit the rate (the local council sets 2–6% for 910). */
  rateEditable: boolean;
}

export const REGIMES: Record<RegimeId, RegimeRule> = {
  self_employed: {
    id: "self_employed",
    label: { ru: "Самозанятый (4%)", en: "Self-employed (4%)", kk: "Өзін-өзі жұмыспен қамтыған (4%)" },
    filing: "self-employed regime (through the regime's app or bank; UNVERIFIED for crypto income)",
    rateBps: 400,
    monthlyLimitTiyn: 300 * MRP_2026_TIYN,   // 1,297,500 KZT
    yearlyLimitTiyn: null,
    rateEditable: false,
  },
  simplified: {
    id: "simplified",
    label: { ru: "ИП, упрощённая декларация 910 (4%)", en: "Sole proprietor, simplified declaration 910 (4%)", kk: "ЖК, оңайлатылған декларация 910 (4%)" },
    filing: "form 910.00, twice a year",
    rateBps: 400,
    monthlyLimitTiyn: null,
    yearlyLimitTiyn: 600_000 * MRP_2026_TIYN, // ≈ 2.595 bn KZT
    rateEditable: true,
  },
  general: {
    id: "general",
    label: { ru: "Только учёт, без налога", en: "Ledger only, no tax", kk: "Тек есеп, салықсыз" },
    filing: "none",
    rateBps: 0,
    monthlyLimitTiyn: null,
    yearlyLimitTiyn: null,
    rateEditable: false,
  },
};

/** Fixed notes shown with every report (ai-and-tax.md §2). */
export const TAX_NOTES: string[] = [
  "No official guidance exists on recording crypto income for a sole proprietor.",
  "Unbacked crypto is not recognized as a means of payment (Law on Digital Assets, Art. 12-1(2)).",
  "Selling ZEC later is property income (form 270.00); Esep does not compute it.",
];

export type TaxFlag = "self_employed_limit_exceeded" | "ip910_limit_exceeded" | "stale_rate" | "testnet_valuation";

export interface TaxInput {
  /** Income per calendar month "YYYY-MM" (tiyn), for the self-employed monthly limit. */
  monthlyIncomeTiyn?: Record<string, number>;
  /** Income since 1 Jan of the period's year (tiyn), for the 910 yearly limit. */
  yearToDateTiyn?: number;
  /** Override for the editable 910 rate, in basis points (200..600). */
  rateBps?: number;
  anyStaleRate?: boolean;
  testnet?: boolean;
}

export interface TaxResult { baseTiyn: number; taxTiyn: number; rateBps: number; flags: TaxFlag[] }

/** Pure: tax = round half up (base × rate). Flags per ai-and-tax.md §2. */
export function computeTax(regime: RegimeId, incomeTiyn: number, input: TaxInput = {}): TaxResult {
  const rule = REGIMES[regime];
  if (!Number.isSafeInteger(incomeTiyn)) throw new Error("income must be an integer number of tiyn");
  const rateBps = rule.rateEditable && input.rateBps !== undefined && Number.isInteger(input.rateBps) && input.rateBps >= 0 && input.rateBps <= 1000
    ? input.rateBps : rule.rateBps;
  const taxTiyn = Math.floor((incomeTiyn * rateBps + 5000) / 10_000);
  const flags: TaxFlag[] = [];
  if (regime === "self_employed" && rule.monthlyLimitTiyn !== null) {
    if (Object.values(input.monthlyIncomeTiyn ?? {}).some((v) => v > rule.monthlyLimitTiyn!)) flags.push("self_employed_limit_exceeded");
  }
  if (regime === "simplified" && rule.yearlyLimitTiyn !== null) {
    if ((input.yearToDateTiyn ?? incomeTiyn) > rule.yearlyLimitTiyn) flags.push("ip910_limit_exceeded");
  }
  if (input.anyStaleRate) flags.push("stale_rate");
  if (input.testnet) flags.push("testnet_valuation");
  return { baseTiyn: incomeTiyn, taxTiyn, rateBps, flags };
}

type FlagLang = "ru" | "en" | "kk";

/** A tenge amount the way the web shows it: "2 121 273,59 ₸", thin no-break spaces between digit groups and a
 * no-break space before "₸"; whole tenge without ",00". The Esep number check reads this form (esep.ts AMOUNT_RE). */
export function formatKztText(kzt: number): string {
  const [int, frac] = (Number.isInteger(kzt) ? String(Math.abs(kzt)) : Math.abs(kzt).toFixed(2)).split(".");
  return `${kzt < 0 ? "−" : ""}${int!.replace(/\B(?=(\d{3})+(?!\d))/g, "\u202F")}${frac ? "," + frac : ""}\u00A0₸`;
}

/** The tax line for regime "general" (ledger only) in reports written by code (FakeOverpay, the fallback report): no tax
 * is computed there, so no tax amount is written, not even 0 ₸. */
export function ledgerOnlyText(lang: FlagLang): string {
  return {
    en: "Ledger only: no tax is computed for this regime.",
    ru: "Только учёт: налог по этому режиму не рассчитывается.",
    kk: "Тек есеп: бұл режимде салық есептелмейді.", // KK: proofread
  }[lang];
}

/** The payload's fixed income names (esep.ts buildEsepPayload by_plan) in the report's language, for reports written by
 * code; a creator's plan title is kept as it is. */
export function incomeName(name: string, lang: FlagLang): string {
  const names: Record<string, Record<FlagLang, string>> = {
    "Kepil fees": { en: "Kepil fees", ru: "Комиссии Kepil", kk: "Kepil комиссиялары" }, // KK: proofread
    "Other income": { en: "Other income", ru: "Прочий доход", kk: "Басқа табыс" }, // KK: proofread
    Pass: { en: "Pass", ru: "Пропуск", kk: "Рұқсатнама" },
  };
  return names[name]?.[lang] ?? name;
}

/** What a flag means, in plain words, for reports written by code (FakeOverpay, the fallback report): never the raw
 * flag id. `monthlyLimitKzt` is the payload's regime.monthly_limit_kzt, so the one amount written is in the payload. */
export function flagText(flag: string, lang: FlagLang, monthlyLimitKzt: number | null = null): string {
  const lim = monthlyLimitKzt !== null && Number.isFinite(monthlyLimitKzt) ? formatKztText(monthlyLimitKzt) : null;
  switch (flag) {
    case "self_employed_limit_exceeded":
      return {
        en: `Income is above the self-employed limit${lim ? ` of ${lim} a month` : " for a month"}: check with your accountant whether you need to register as a sole proprietor.`,
        ru: `Доход выше месячного лимита для самозанятых${lim ? ` (${lim} в месяц)` : ""}: уточните у бухгалтера, нужно ли регистрировать ИП.`,
        kk: `Табыс өзін-өзі жұмыспен қамтығандардың айлық шегінен${lim ? ` (айына ${lim})` : ""} асып кетті: ЖК ретінде тіркелу керек пе, бухгалтермен ақылдасыңыз.`,
      }[lang];
    case "ip910_limit_exceeded":
      return {
        en: "Income is above the yearly limit for the simplified declaration (form 910): check with your accountant which regime you need.",
        ru: "Доход выше годового лимита для упрощённой декларации (форма 910): уточните у бухгалтера, какой режим вам нужен.",
        kk: "Табыс оңайлатылған декларацияның (910 нысаны) жылдық шегінен асып кетті: қай режим керек екенін бухгалтермен ақылдасыңыз.",
      }[lang];
    case "stale_rate":
      return {
        en: "Some payments had no exchange rate for their day, so an earlier rate was used: check those amounts with your accountant.",
        ru: "Для некоторых платежей не было курса за их день, поэтому взят более ранний курс: сверьте эти суммы с бухгалтером.",
        kk: "Кейбір төлемдерге сол күнгі бағам болмады, сондықтан ертеректегі бағам алынды: бұл сомаларды бухгалтермен салыстырыңыз.",
      }[lang];
    case "testnet_valuation":
      return { en: "Testnet: tenge values are illustrative.", ru: "Тестовая сеть: суммы в тенге условные.", kk: "Тестілік желі: теңге сомалары шартты." }[lang];
    default:
      return { en: "Check this with your accountant.", ru: "Уточните это у бухгалтера.", kk: "Мұны бухгалтермен нақтылаңыз." }[lang];
  }
}
