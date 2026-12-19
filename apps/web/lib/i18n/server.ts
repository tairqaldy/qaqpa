// Server side of lib/i18n (see the note at the top of lib/i18n/index.tsx). Request-time only:
// call these inside a <Suspense> boundary (the root layout already wraps every page in one).

import { cookies, headers } from "next/headers";
import { LANG_COOKIE, LANG_HEADER, makeT, pickLang, type Dict, type Lang, type TFunction } from "./core";

export async function getRequestLang(): Promise<Lang> {
  const [h, c] = await Promise.all([headers(), cookies()]);
  return pickLang({ query: h.get(LANG_HEADER), cookie: c.get(LANG_COOKIE)?.value, accept: h.get("accept-language") });
}

export async function getT<T>(dict: Dict<T>): Promise<TFunction<T>> {
  return makeT(dict, await getRequestLang());
}
