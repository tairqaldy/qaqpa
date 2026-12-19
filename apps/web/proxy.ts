import { NextResponse, type NextRequest } from "next/server";
import { LANG_COOKIE, LANG_HEADER, normalizeLang } from "@/lib/i18n/core";

/**
 * ?lang=ru|kk|en on a page URL (the bot adds it to pass and deal links): remember it in a cookie and
 * hand it to this same render through a request header, so the first HTML is already in that language.
 * Runs only when the query has `lang` (see the matcher); everything else skips the proxy.
 */
export function proxy(req: NextRequest) {
  const lang = normalizeLang(req.nextUrl.searchParams.get("lang"));
  if (!lang) return NextResponse.next();
  const headers = new Headers(req.headers);
  headers.set(LANG_HEADER, lang);
  const res = NextResponse.next({ request: { headers } });
  res.cookies.set(LANG_COOKIE, lang, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  return res;
}

export const config = {
  matcher: [{ source: "/((?!api|_next|.*\\..*).*)", has: [{ type: "query", key: "lang" }] }],
};
