import { NextResponse, type NextRequest } from "next/server";
import { USE_MOCKS } from "@/lib/config";
import { DEAD_HEADER, type DeadKind } from "@/lib/dead-link";
import { LANG_COOKIE, LANG_HEADER, normalizeLang } from "@/lib/i18n/core";

/**
 * Two jobs, each only on the paths its matcher names (everything else skips the proxy):
 *
 * 1. ?lang=ru|kk|en on a page URL (the bot adds it to pass and deal links): remember it in a cookie and hand it to
 *    this same render through a request header, so the first HTML is already in that language.
 *
 * 2. A dead link answers HTTP 404 (flow spec §7.4). /p/<token>, /d/<token> and /join/<slug> stream their loading
 *    skeleton first (loading.tsx), which commits the status to 200 before the page can call notFound(). A token or
 *    slug of the wrong shape can never open anything, so it is caught here, before any render: the request is
 *    rewritten to a path no route serves, and Next renders the root not-found page (app/not-found.tsx) with a real
 *    404. The request header DEAD_HEADER (lib/dead-link.ts) names the link, so that page shows the same 404 as the
 *    route's own (the pass, deal or plan words, in the pay shell). The shapes are the server's (packages/core
 *    newToken(): randomBytes(16) as base64url, 22 characters; the pass routes and forgetPass accept 16 to 64; deal
 *    tokens are always 22; plan slugs as SLUG_SHAPE in app/(public)/join/[slug]/page.tsx). A well-shaped token goes
 *    on at once (one regex test); whether it exists is the page's question, and a well-shaped unknown token (a link
 *    retired by Delete my data, too) still answers 200 with the segment's not-found view.
 *    The mock server's tokens ("demo", "demo-buyer", …) have no such shape, so with NEXT_PUBLIC_USE_MOCKS=1 the
 *    pass and deal checks are off (the routes do the same). /d/sample is its own fixed route.
 */
const PASS_TOKEN = /^[A-Za-z0-9_-]{16,64}$/;
const DEAL_TOKEN = /^[A-Za-z0-9_-]{22}$/;
const PLAN_SLUG = /^[a-z0-9][a-z0-9-]{0,47}$/;
/** No route serves this path, so a rewrite to it renders app/not-found.tsx with status 404. */
const NOT_FOUND_PATH = "/_qaqpa/not-found";

/** The kind of dead link at this path, or null for any other path (or a token of the right shape). */
function deadLink(pathname: string): DeadKind | null {
  const m = /^\/(p|d|join)\/([^/]+)\/?$/.exec(pathname);
  if (!m) return null;
  const [, kind, segment] = m;
  if (kind === "join") return PLAN_SLUG.test(segment) ? null : "plan";
  if (USE_MOCKS) return null;
  if (kind === "d") return segment === "sample" || DEAL_TOKEN.test(segment) ? null : "deal";
  return PASS_TOKEN.test(segment) ? null : "pass";
}

export function proxy(req: NextRequest) {
  const lang = normalizeLang(req.nextUrl.searchParams.get("lang"));
  const dead = deadLink(req.nextUrl.pathname);
  if (!lang && !dead) return NextResponse.next();

  const headers = new Headers(req.headers);
  if (lang) headers.set(LANG_HEADER, lang);
  if (dead) headers.set(DEAD_HEADER, dead);
  const res = dead
    ? NextResponse.rewrite(new URL(NOT_FOUND_PATH, req.url), { request: { headers } })
    : NextResponse.next({ request: { headers } });
  if (lang) res.cookies.set(LANG_COOKIE, lang, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  return res;
}

export const config = {
  matcher: [
    { source: "/((?!api|_next|.*\\..*).*)", has: [{ type: "query", key: "lang" }] },
    "/p/:token",
    "/d/:token",
    "/join/:slug",
  ],
};
