// Pure i18n helpers shared by the server (lib/i18n/server.ts), the client (lib/i18n/index.tsx) and proxy.ts.
// No React, no Next imports here.

export type Lang = "en" | "ru" | "kk";
export const LANGS: readonly Lang[] = ["en", "ru", "kk"] as const;
export const DEFAULT_LANG: Lang = "en";

/** Cookie that remembers the choice (set by ?lang=, the header switch, or LangSwitch). */
export const LANG_COOKIE = "qaqpa-lang";
/** Request header proxy.ts sets when the URL carries ?lang=, so that very render uses it. */
export const LANG_HEADER = "x-qaqpa-lang";

/** kk falls back to ru, then en; ru to en. A missing key never shows a blank. */
export const FALLBACK: Record<Lang, readonly Lang[]> = { kk: ["kk", "ru", "en"], ru: ["ru", "en"], en: ["en"] };

/** BCP 47 tags for Intl and the <html lang> attribute. */
export const LOCALE: Record<Lang, string> = { en: "en-GB", ru: "ru-RU", kk: "kk-KZ" };
export const LANG_NAME: Record<Lang, string> = { en: "English", ru: "Русский", kk: "Қазақша" };
export const LANG_SHORT: Record<Lang, string> = { en: "EN", ru: "RU", kk: "KK" };

export function normalizeLang(v: string | null | undefined): Lang | null {
  if (!v) return null;
  const s = v.trim().toLowerCase().slice(0, 2);
  if (s === "kk" || s === "kz") return "kk";
  if (s === "ru") return "ru";
  if (s === "en") return "en";
  return null;
}

/** First supported language in an Accept-Language header, by q weight. */
export function langFromAcceptLanguage(header: string | null | undefined): Lang | null {
  if (!header) return null;
  const items = header
    .split(",")
    .map((part, i) => {
      const [tag, ...params] = part.trim().split(";");
      const q = params.map((p) => /^q=([\d.]+)$/.exec(p.trim())).find(Boolean);
      return { tag, q: q ? Number(q[1]) : 1, i };
    })
    .filter((x) => x.tag && x.q > 0)
    .sort((a, b) => b.q - a.q || a.i - b.i);
  for (const it of items) {
    const l = normalizeLang(it.tag);
    if (l) return l;
  }
  return null;
}

/** ?lang=, then the cookie, then Accept-Language (or navigator.languages), then English. */
export function pickLang(src: { query?: string | null; cookie?: string | null; accept?: string | null }): Lang {
  return normalizeLang(src.query) ?? normalizeLang(src.cookie) ?? langFromAcceptLanguage(src.accept) ?? DEFAULT_LANG;
}

// ---------- dictionaries

type DeepPartial<T> = { [K in keyof T]?: T[K] extends string ? string : DeepPartial<T[K]> };
/** Same keys as English, every value a string. Used to type the en dictionary loosely (any string). */
export type Strings<T> = { [K in keyof T]: T[K] extends string ? string : Strings<T[K]> };

/** A namespace: English is complete and is the type source; ru and kk may leave keys out (fallback fills them). */
export interface Dict<T> {
  en: T;
  ru: DeepPartial<T>;
  kk: DeepPartial<T>;
}

/** `export const pass = defineDict({ en: {...}, ru: {...}, kk: {...} })` in lib/i18n/pass.ts. */
export function defineDict<T extends Record<string, unknown>>(d: { en: T; ru?: DeepPartial<Strings<T>>; kk?: DeepPartial<Strings<T>> }): Dict<Strings<T>> {
  return { en: d.en as unknown as Strings<T>, ru: (d.ru ?? {}) as DeepPartial<Strings<T>>, kk: (d.kk ?? {}) as DeepPartial<Strings<T>> };
}

/** Dotted paths to every string: "nav.privacy", "status.pass.awaiting" … */
export type Path<T, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Path<T[K], `${P}${K}.`>;
}[keyof T & string];

export type Vars = Record<string, string | number>;

function get(obj: unknown, path: string): unknown {
  let cur = obj;
  for (const k of path.split(".")) {
    if (cur === null || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[k];
  }
  return cur;
}

/** "{n} days left" + { n: 3 } → "3 days left". Unknown {names} stay as they are. */
export function interpolate(s: string, vars?: Vars): string {
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

export function translate<T>(dict: Dict<T>, lang: Lang, key: string, vars?: Vars): string {
  for (const l of FALLBACK[lang]) {
    const v = get(dict[l], key);
    if (typeof v === "string") return interpolate(v, vars);
  }
  return key;
}

export type TFunction<T> = ((key: Path<T>, vars?: Vars) => string) & { lang: Lang };

export function makeT<T>(dict: Dict<T>, lang: Lang): TFunction<T> {
  const t = ((key: Path<T>, vars?: Vars) => translate(dict, lang, key, vars)) as TFunction<T>;
  t.lang = lang;
  return t;
}

/** Plural forms by CLDR category: plural("ru", 3, { one: "день", few: "дня", many: "дней", other: "дня" }). */
export function plural(lang: Lang, n: number, forms: Partial<Record<Intl.LDMLPluralRule, string>> & { other: string }): string {
  const cat = new Intl.PluralRules(LOCALE[lang]).select(n);
  return forms[cat] ?? forms.other;
}
