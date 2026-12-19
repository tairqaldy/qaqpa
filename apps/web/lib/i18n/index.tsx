"use client";

/*
 * i18n for apps/web: Lang "en" | "ru" | "kk", fallback kk → ru → en.
 *
 * How the language is chosen (no flash of the wrong language):
 *   1. ?lang=ru on any page URL. proxy.ts (only runs when ?lang is present) stores it in the
 *      `qaqpa-lang` cookie and passes it to this very render in the `x-qaqpa-lang` request header.
 *   2. the `qaqpa-lang` cookie (set by 1, or by <LangSwitch>).
 *   3. the Accept-Language header.
 *   4. English.
 * The root layout (app/layout.tsx) reads this on the server with getRequestLang() (lib/i18n/server.ts)
 * inside a <Suspense> that wraps <html>, which Cache Components allows for a request-time root. So the
 * first HTML already has the right <html lang> and the right words, and pages need no [lang] segment.
 * The cost: there is no prerendered static shell; every page renders per request (cheap here).
 * The server passes the language to <LangProvider>, so client components translate with useT().
 *
 * Use in a client component:
 *   import { useT } from "@/lib/i18n";
 *   import { common } from "@/lib/i18n/common";
 *   const t = useT(common);  t("button.copy")  t("time.left", { time: "29:59" })
 * In a server component: const t = await getT(common) from "@/lib/i18n/server".
 * New namespace: lib/i18n/<name>.ts exporting `defineDict({ en, ru, kk })`; English is the type source.
 */

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { LANG_COOKIE, LOCALE, makeT, type Dict, type Lang, type TFunction } from "./core";

export * from "./core";

interface LangCtx {
  lang: Lang;
  locale: string;
  setLang: (l: Lang) => void;
}

const Ctx = createContext<LangCtx>({ lang: "en", locale: LOCALE.en, setLang: () => {} });

export function LangProvider({ lang: initial, children }: { lang: Lang; children: React.ReactNode }) {
  const [lang, setState] = useState<Lang>(initial);
  const router = useRouter();
  const setLang = useCallback(
    (l: Lang) => {
      setState(l);
      document.cookie = `${LANG_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax`;
      document.documentElement.lang = l;
      // Server components that translate with getT() pick the new language up on refresh. A URL that still carries
      // ?lang (the bot's links) would bring the old language back: the refresh sends it, and proxy.ts writes the
      // cookie again from it. So such a URL is replaced with the same one carrying the new language.
      const url = new URL(window.location.href);
      if (url.searchParams.has("lang")) {
        url.searchParams.set("lang", l);
        router.replace(`${url.pathname}${url.search}${url.hash}`, { scroll: false });
      } else {
        router.refresh();
      }
    },
    [router],
  );
  const value = useMemo(() => ({ lang, locale: LOCALE[lang], setLang }), [lang, setLang]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useLang() {
  return useContext(Ctx);
}

/** t(key, vars) for one namespace, in the current language with fallback. */
export function useT<T>(dict: Dict<T>): TFunction<T> {
  const { lang } = useContext(Ctx);
  return useMemo(() => makeT(dict, lang), [dict, lang]);
}
