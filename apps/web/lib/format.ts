// Display formatting. Money arrives as exact strings (api-contract §1); we only round for display.
// People see "2 000 ₸" (thin no-break spaces) and ZEC with a decimal dot, "0.00632766 ZEC", the way wallets
// show and expect it (Tair, A0 review, 19 Dec). Times are Asia/Almaty.

import { LOCALE, type Lang } from "./i18n/core";

const TZ = "Asia/Almaty";

/** Thin no-break space (U+202F): groups digits and never breaks a number across lines. */
export const THIN_NBSP = "\u202F";
/** No-break space (U+00A0) between a number and its unit. */
export const NBSP = "\u00A0";

function toNumber(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).trim());
  return Number.isFinite(n) ? n : null;
}

/** "12450" → "12 450" with thin no-break spaces every 3 digits. */
export function groupDigits(int: string): string {
  return int.replace(/\B(?=(\d{3})+(?!\d))/g, THIN_NBSP);
}

/**
 * "2000.00" → "2 000 ₸" (whole tenge; tiyn only with { tiyn: true }, "15 803,65 ₸").
 * Thin no-break spaces group the digits. Anything that isn't a number gives "— ₸".
 * The decimal mark follows `lang`: a dot in English ("15 803.65 ₸", where a comma would read as grouping), a comma
 * in Russian and Kazakh and when no lang is given.
 */
export function formatKzt(
  kzt: string | number | null | undefined,
  opts: { tiyn?: boolean; lang?: "en" | "ru" | "kk" } = {},
): string {
  const n = toNumber(kzt);
  if (n === null) return `—${NBSP}₸`;
  const neg = n < 0;
  const fixed = Math.abs(n).toFixed(opts.tiyn ? 2 : 0);
  const [int, frac] = fixed.split(".");
  const mark = opts.lang === "en" ? "." : ",";
  return `${neg ? "−" : ""}${groupDigits(int)}${frac ? mark + frac : ""}${NBSP}₸`;
}

/**
 * Tenge shown next to a coin amount, or null when there is nothing honest to show: a missing rate
 * arrives as "" or 0, and "≈ 0 ₸" must never appear (contract: hide the tenge line instead).
 */
export function formatKztApprox(kzt: string | number | null | undefined): string | null {
  const n = toNumber(kzt);
  if (n === null || n === 0) return null;
  return `≈${NBSP}${formatKzt(n)}`;
}

/**
 * "0.00632766" → "0.00632766", "12345.5" → "12 345.5". Keeps the exact digits of the string instead of going
 * through a float, then trims trailing zeros down to `minDecimals` and cuts at 8 decimals (zatoshi).
 * Tolerant: numbers are accepted, and undefined, null or junk give "—" instead of throwing.
 * `unit: true` appends " ZEC"; pass `unit: "TAZ"` for testnet (the <Money> component does this for you).
 */
export function formatZec(
  zec: string | number | null | undefined,
  opts: { unit?: boolean | string; minDecimals?: number } = {},
): string {
  const { unit = false, minDecimals = 0 } = opts;
  const u = unit === true ? "ZEC" : unit || "";
  const raw = typeof zec === "number" ? (Number.isFinite(zec) ? zec.toFixed(8) : "") : typeof zec === "string" ? zec.trim() : "";
  const m = /^(-)?(\d+)(?:\.(\d+))?$/.exec(raw);
  if (!m) return u ? `—${NBSP}${u}` : "—";
  const [, sign = "", int, frac = ""] = m;
  let f = frac.slice(0, 8).replace(/0+$/, "");
  if (f.length < minDecimals) f = f.padEnd(Math.min(8, minDecimals), "0");
  const out = (sign ? "−" : "") + groupDigits(int.replace(/^0+(?=\d)/, "")) + (f ? "." + f : "");
  return u ? `${out}${NBSP}${u}` : out;
}

/** The plain decimal a wallet reads: no grouping, no unit, dot decimal ("12345.5"). For copy buttons. */
export function zecForWallet(zec: string): string {
  const m = /^(\d+)(?:\.(\d+))?$/.exec(zec.trim());
  if (!m) return zec.trim();
  const f = (m[2] ?? "").slice(0, 8).replace(/0+$/, "");
  return m[1].replace(/^0+(?=\d)/, "") + (f ? "." + f : "");
}

/**
 * "utest1xkzf8m…" → ["utest1", "xkzf", "8m…"]: the network prefix (a Bech32 HRP and its "1": utest1, u1, zs1,
 * ztestsapling1, tex1, textest1) as one group, so it reads as the wallet shows it, then groups of `size`. For reading
 * only: copy the raw value. Only the known Zcash HRPs count: a base58 transparent address ("tmgf1Xq…", "tm1W…") can
 * also start with lowercase letters and a "1", and is plain groups like any value without a prefix. The one rule for
 * AddressField (pay screens) and CopyField (everywhere else).
 */
const ZCASH_HRP = /^(?:u|utest|zs|ztestsapling|tex|textest)1/;

export function addressGroups(value: string, size = 4): string[] {
  const prefix = ZCASH_HRP.exec(value)?.[0] ?? "";
  const out: string[] = prefix ? [prefix] : [];
  for (let i = prefix.length; i < value.length; i += size) out.push(value.slice(i, i + size));
  return out;
}

/** addressGroups joined by thin spaces (U+2009: narrow, and lets a long address wrap between groups). Copy the raw value. */
export function groupAddress(value: string, size = 4): string {
  return addressGroups(value, size).join("\u2009");
}

/** Zatoshi string → ZEC decimal string ("632766" → "0.00632766"). Exact, bigint-based. */
export function zatToZec(zat: string): string {
  const neg = zat.startsWith("-");
  const digits = (neg ? zat.slice(1) : zat).padStart(9, "0");
  const int = digits.slice(0, -8).replace(/^0+(?=\d)/, "");
  const frac = digits.slice(-8).replace(/0+$/, "");
  return (neg ? "-" : "") + int + (frac ? "." + frac : "");
}

const dtf = (o: Intl.DateTimeFormatOptions, lang: Lang = "en") => new Intl.DateTimeFormat(LOCALE[lang], { timeZone: TZ, ...o });

/** CLDR's short Kazakh months, as Node's ICU prints them. Chrome ships no Kazakh month names ("M12 20"), and the
 *  same list on the server and in the browser keeps hydration clean. */
const KK_MON = ["қаң.", "ақп.", "нау.", "сәу.", "мам.", "мау.", "шіл.", "там.", "қыр.", "қаз.", "қар.", "жел."];

/** "2026-12-19T11:30:00Z" → "19 Dec, 16:30" (Astana / Almaty time); ru "19 дек., 16:30", kk "19 жел., 16:30". */
export function formatDateTime(iso: string, lang: Lang = "en"): string {
  const d = new Date(iso);
  if (lang === "kk") {
    const parts = dtf({ day: "numeric", month: "numeric" }).formatToParts(d);
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
    return `${get("day")} ${KK_MON[get("month") - 1]}, ${formatTime(iso)}`;
  }
  return `${dtf({ day: "numeric", month: "short" }, lang).format(d)}, ${formatTime(iso)}`;
}

/** "2026-12-19T11:30:00Z" → "16:30". */
export function formatTime(iso: string): string {
  return dtf({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
}

/** "2027-01-18T11:31:00Z" → "18.01.2027". */
export function formatDate(iso: string): string {
  const parts = dtf({ day: "2-digit", month: "2-digit", year: "numeric" }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("day")}.${get("month")}.${get("year")}`;
}

/** Seconds left until `iso`, never negative. */
export function secondsUntil(iso: string, now: number = Date.now()): number {
  return Math.max(0, Math.floor((new Date(iso).getTime() - now) / 1000));
}

/** 1799 → "29:59". */
export function formatCountdown(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/** "utest1abcdef…" shortened for tight spots; the full value is always copyable next to it. */
export function shortAddress(addr: string, head = 10, tail = 6): string {
  return addr.length <= head + tail + 1 ? addr : `${addr.slice(0, head)}…${addr.slice(-tail)}`;
}

type Unit = "minute" | "hour" | "day" | "month";
/** Word forms by CLDR plural category. Kazakh nouns don't change after a number. */
const UNIT_WORDS: Record<Lang, Record<Unit, Partial<Record<Intl.LDMLPluralRule, string>> & { other: string }>> = {
  en: {
    minute: { one: "minute", other: "minutes" },
    hour: { one: "hour", other: "hours" },
    day: { one: "day", other: "days" },
    month: { one: "month", other: "months" },
  },
  ru: {
    minute: { one: "минута", few: "минуты", many: "минут", other: "минуты" },
    hour: { one: "час", few: "часа", many: "часов", other: "часа" },
    day: { one: "день", few: "дня", many: "дней", other: "дня" },
    month: { one: "месяц", few: "месяца", many: "месяцев", other: "месяца" },
  },
  kk: {
    minute: { other: "минут" },
    hour: { other: "сағат" },
    day: { other: "күн" },
    month: { other: "ай" },
  },
};
const NONE: Record<Lang, string> = { en: "None", ru: "Нет", kk: "Жоқ" };
const FOREVER: Record<Lang, string> = { en: "Forever", ru: "Навсегда", kk: "Мәңгілік" };

/** "3 days", "3 дня", "3 күн": the number and the right form of the unit for `lang`. */
export function countLabel(n: number, unit: Unit, lang: Lang = "en"): string {
  const forms = UNIT_WORDS[lang][unit];
  const word = forms[new Intl.PluralRules(LOCALE[lang]).select(n)] ?? forms.other;
  return `${n.toLocaleString(LOCALE[lang]).replace(/\s/g, THIN_NBSP)}${NBSP}${word}`;
}

/** A length in days for people: 0.0069 → "10 minutes", 1 → "1 day", 365 → "365 days" (ru "365 дней"). */
export function durationLabel(days: number, lang: Lang = "en"): string {
  if (days <= 0) return NONE[lang];
  if (days < 1 / 24) return countLabel(Math.max(1, Math.round(days * 1440)), "minute", lang);
  if (days < 1) return countLabel(Math.round(days * 24), "hour", lang);
  return countLabel(Math.round(days * 100) / 100, "day", lang);
}

/** 1 → "1 month", 3 → "3 months", 12 → "12 months"; lifetime → "Forever". Demo plans can be minutes long. */
export function periodLabel(periods: number, periodDays: number | null, lang: Lang = "en"): string {
  if (periodDays === null) return FOREVER[lang];
  if (periodDays === 30) return countLabel(periods, "month", lang);
  return durationLabel(periods * periodDays, lang);
}

/** Period choices the checkout offers: 1, 3, 12 as far as `maxPeriods` allows (F-PASS-7). */
export function periodOptions(maxPeriods: number): number[] {
  return [1, 3, 12].filter((p) => p <= Math.max(1, maxPeriods));
}
