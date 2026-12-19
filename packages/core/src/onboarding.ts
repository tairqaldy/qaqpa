// Pure helpers for the creator onboarding in the bot: price parsing, money display, slugs.

export const MIN_PRICE_KZT = 100;
export const MAX_PRICE_KZT = 1_000_000;

const stripCurrency = (input: string) => input.trim().toLowerCase().replace(/(₸|тг|тенге|kzt|tenge)\.?/g, "").trim();

/** True when the input has a decimal part ("1500,00", "1500.5"): prices are whole tenge. */
export function isDecimalPrice(input: string): boolean {
  return /[.,]\d{1,2}$/.test(stripCurrency(input));
}

/** "1500", "1 500 ₸", "2000 тг", "2.500" → whole tenge, or null (not a number, decimal, or outside 100..1 000 000).
 *  Spaces, dots and commas count only as thousands separators, directly before exactly 3 digits. */
export function parsePriceKzt(input: string): number | null {
  const s = stripCurrency(input);
  if (isDecimalPrice(input)) return null;
  if (!/^(\d+|\d{1,3}([\s\u00a0\u202f.,_]\d{3})+)$/.test(s)) return null;
  const digits = s.replace(/\D/g, "");
  if (digits.length > 9) return null;
  const n = Number(digits);
  return n >= MIN_PRICE_KZT && n <= MAX_PRICE_KZT ? n : null;
}

/** 1000 → "1 000 ₸". */
export function fmtKzt(kzt: number | string): string {
  return `${String(kzt).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0")} ₸`;
}

const TRANSLIT: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "c", ч: "ch", ш: "sh", щ: "sch", ы: "y", э: "e", ю: "yu", я: "ya",
  ә: "a", ғ: "g", қ: "q", ң: "n", ө: "o", ұ: "u", ү: "u", һ: "h", і: "i",
};

/** Channel title → plan slug [a-z0-9-]{2,40}. */
export function slugFromTitle(title: string): string {
  const base = [...title.toLowerCase()].map((ch) => TRANSLIT[ch] ?? ch).join("")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30).replace(/-+$/g, "");
  return base.length >= 2 ? base : "channel";
}

/** First free slug: base, base-2, base-3, … */
export function uniqueSlug(title: string, exists: (slug: string) => boolean): string {
  const base = slugFromTitle(title);
  if (!exists(base)) return base;
  for (let n = 2; n < 1000; n++) { const s = `${base}-${n}`; if (!exists(s)) return s; }
  return `${base}-${Date.now().toString(36)}`.slice(0, 40);
}
