// /d/[token]: the Kepil deal page's route (flow spec §4, §4.1, §7.3, §1.5; job D10).
//
// Each side's link is a bearer key (privacy.md "Links are keys"): noindex, and no Referer leaves the page. The route
// checks the token's shape (the server's newToken(): randomBytes(16) as base64url, 22 URL-safe characters); anything
// else is the deal 404 with no request. A well-shaped token is read once here, server to server (the API origin, as
// the pass route does); the API's 404 is the deal 404 too. Either way DealPage calls notFound() as it renders, so this
// segment's not-found.tsx (the deal 404) renders with noindex. Its HTTP status is 200 unless proxy.ts answers first:
// the shell (loading.tsx) is already streaming when the page runs (node_modules/next/dist/docs/app/guides/streaming.md,
// "The HTTP contract").
// The DTO goes to the client as the first data, so the deal shows with no second round trip; the data shell
// (components/deal/deal-page.tsx) polls from there. If the API doesn't answer within the budget, the client reads.
// With NEXT_PUBLIC_USE_MOCKS=1 there is no API to ask and the mock tokens ("demo-buyer", …) don't have the shape, so
// both checks are skipped and the client answers from the mocks.
//
// The page is wrapped in <PageTransition> (§1.5). The state card, the vault, the timers and everything polled live
// inside the client screen, which no ViewTransition animates on a poll (a poll carries no transition type).

import type { Metadata } from "next";
import { DealPage } from "@/components/deal/deal-page";
import { PageTransition } from "@/components/flow/page-transition";
import { USE_MOCKS } from "@/lib/config";
import type { DealDTO } from "@/lib/dto";
import { defineDict } from "@/lib/i18n/core";
import { getT } from "@/lib/i18n/server";

const titles = defineDict({
  en: { title: "Kepil deal" },
  ru: { title: "Сделка Kepil" },
  kk: { title: "Kepil мәмілесі" },
});

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT(titles);
  return {
    title: t("title"),
    // Each side's link is a secret token: keep it out of search engines and referrers.
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
}

/** packages/core newToken(): randomBytes(16).toString("base64url"), always 22 characters. */
const TOKEN_SHAPE = /^[A-Za-z0-9_-]{22}$/;

const API_ORIGIN = (process.env.API_ORIGIN || `http://${process.env.API_HOST || "127.0.0.1"}:${process.env.API_PORT || "3101"}`).replace(/\/+$/, "");
/** The API is local; past this the client asks itself rather than holding the page. */
const BUDGET_MS = 2500;

interface Read {
  /** The deal; null for the API's 404; undefined when the API didn't answer (the client then reads). */
  deal: DealDTO | null | undefined;
  /** The server's clock when the answer came, for the client's clock-skew check (deal-page.tsx). */
  at: number;
}

async function readDeal(token: string): Promise<Read> {
  try {
    const res = await fetch(`${API_ORIGIN}/api/deals/${encodeURIComponent(token)}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(BUDGET_MS),
    });
    if (res.status === 404) return { deal: null, at: Date.now() };
    if (!res.ok) return { deal: undefined, at: Date.now() };
    return { deal: (await res.json()) as DealDTO, at: Date.now() };
  } catch {
    return { deal: undefined, at: Date.now() };
  }
}

type Props = { params: Promise<{ token: string }> };

export default function Page({ params }: Props) {
  return (
    <PageTransition>
      <DealRoute params={params} />
    </PageTransition>
  );
}

/** The checks and the first read, at request time. */
async function DealRoute({ params }: Props) {
  const { token } = await params;
  // A bad shape is answered with no request; a well-shaped token the API doesn't know, after one.
  const missing = !USE_MOCKS && !TOKEN_SHAPE.test(token);
  const read = USE_MOCKS || missing ? null : await readDeal(token);
  // notFound() runs in the client shell's render (`missing`), which renders this segment's not-found.tsx the same
  // way. Thrown from this async server component instead, React's development performance track logs a console
  // error ("cannot have a negative time stamp") under Cache Components.
  return <DealPage token={token} missing={missing || read?.deal === null} initial={read?.deal ?? null} serverNow={read?.at ?? null} />;
}
