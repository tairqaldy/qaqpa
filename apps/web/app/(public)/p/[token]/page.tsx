// /p/[token]: the pass page's route (flow spec §3, §3.1, §7.3, §1.5; job P8).
//
// The token is a bearer key (F-PASS-4): noindex, and no Referer leaves the page. The route checks the token's
// shape (16 to 64 URL-safe characters, as the spec's §3.1 table and the server's forgetPass accept; newToken()
// makes 22); anything else is a 404 with no request. A well-shaped token is read once here, server to server (the
// API origin, as components/primitives/network-server.ts does); the API's 404 is a 404 too. Either way PassPage
// calls notFound() as it renders, so this segment's not-found.tsx (the pass 404) renders with noindex, and the
// page title says "This pass link doesn't work" (generateMetadata shares the read through React cache()). Its
// HTTP status is 200 unless proxy.ts answers first: with Cache Components the shell (loading.tsx) is already on
// its way when the page runs (node_modules/next/dist/docs/app/guides/streaming.md, "The HTTP contract").
// The DTO goes to the client as the first data, so the page needs no second round trip before it can show the pay
// card; the data shell (components/pass/pass-page.tsx) polls from there.
// With NEXT_PUBLIC_USE_MOCKS=1 there is no API to ask and the mock tokens ("demo", …) don't have the shape, so
// both checks are skipped and the client answers from the mocks.
//
// The page is wrapped in <PageTransition> (§1.5); the pass shell's PublicShell has one too, and React animates
// the outer one. The status card, timers and coin live inside the client screen, which no ViewTransition
// animates on a poll (a poll carries no transition type).

import { cache } from "react";
import type { Metadata } from "next";
import { PageTransition } from "@/components/flow/page-transition";
import { PassPage } from "@/components/pass/pass-page";
import { USE_MOCKS } from "@/lib/config";
import type { PassDTO } from "@/lib/dto";
import { defineDict } from "@/lib/i18n/core";
import { getT } from "@/lib/i18n/server";

const titles = defineDict({
  // `missing` = the §7.3 pass 404's heading (lib/i18n/flow/not-found.ts).
  en: { title: "Your pass", missing: "This pass link doesn't work" },
  ru: { title: "Ваш пропуск", missing: "Ссылка на пропуск не работает" },
  kk: { title: "Сіздің рұқсатнамаңыз", missing: "Рұқсатнама сілтемесі жұмыс істемейді" },
});

export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const [t, { token }] = await Promise.all([getT(titles), params]);
  const missing = !USE_MOCKS && (!TOKEN_SHAPE.test(token) || (await readPassOnce(token)).pass === null);
  return {
    title: t(missing ? "missing" : "title"),
    // The token is a secret link (F-PASS-4): keep it out of search engines and referrers.
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
}

/** 16 to 64 URL-safe characters (spec §3.1; packages/core forgetPass); newToken() makes 22. */
const TOKEN_SHAPE = /^[A-Za-z0-9_-]{16,64}$/;

const API_ORIGIN = (process.env.API_ORIGIN || `http://${process.env.API_HOST || "127.0.0.1"}:${process.env.API_PORT || "3101"}`).replace(/\/+$/, "");
/** The API is local; past this the client asks itself rather than holding the page. */
const BUDGET_MS = 2500;

interface Read {
  /** The pass; null for the API's 404; undefined when the API didn't answer (the client then reads). */
  pass: PassDTO | null | undefined;
  /** The server's clock when the answer came, for the client's clock-skew check (pass-page.tsx). */
  at: number;
}

async function readPass(token: string): Promise<Read> {
  try {
    const res = await fetch(`${API_ORIGIN}/api/passes/${encodeURIComponent(token)}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(BUDGET_MS),
    });
    if (res.status === 404) return { pass: null, at: Date.now() };
    if (!res.ok) return { pass: undefined, at: Date.now() };
    return { pass: (await res.json()) as PassDTO, at: Date.now() };
  } catch {
    return { pass: undefined, at: Date.now() };
  }
}

/** One read per request, shared by generateMetadata and the page. */
const readPassOnce = cache(readPass);

type SearchParams = Record<string, string | string[] | undefined>;

type Props = { params: Promise<{ token: string }>; searchParams: Promise<SearchParams> };

export default function Page({ params, searchParams }: Props) {
  return (
    <PageTransition>
      <PassRoute params={params} searchParams={searchParams} />
    </PageTransition>
  );
}

/** The checks and the first read, at request time. */
async function PassRoute({ params, searchParams }: Props) {
  const [{ token }, query] = await Promise.all([params, searchParams]);
  // A bad shape is answered with no request; a well-shaped token the API doesn't know, after one.
  const missing = !USE_MOCKS && !TOKEN_SHAPE.test(token);
  const read = USE_MOCKS || missing ? null : await readPassOnce(token);
  // notFound() runs in the client shell's render (`missing`), which renders this segment's not-found.tsx the same
  // way. Thrown from this async server component instead, React's development performance track logs a console
  // error ("cannot have a negative time stamp") under Cache Components.
  const from = typeof query.from === "string" ? query.from : null;
  return (
    <PassPage
      token={token}
      missing={missing || read?.pass === null}
      initial={read?.pass ?? null}
      from={from}
      serverNow={read?.at ?? null}
    />
  );
}
