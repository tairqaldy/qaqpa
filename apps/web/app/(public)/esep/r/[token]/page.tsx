// /esep/r/[token]: one Esep for hire order (components/esep-public/order-page.tsx).
//
// The token is a secret link to someone's income: noindex, and no Referer leaves the page. The route asks the API
// once, server to server (as /p/[token] does), whether it knows the token: for its 404 the page shows the dead-end
// card at once and the browser never requests the token, so no 404 lands in the console; the page title says the link
// doesn't work (generateMetadata shares the read through React cache()). When the API doesn't answer in time, the
// client asks itself. With NEXT_PUBLIC_USE_MOCKS=1 there is no API to ask, and the client answers from the mocks.

import { cache, Suspense } from "react";
import type { Metadata } from "next";
import { OrderPage, OrderSkeleton } from "@/components/esep-public/order-page";
import { USE_MOCKS } from "@/lib/config";
import { esepPublic } from "@/lib/i18n/esep-public";
import { getT } from "@/lib/i18n/server";

const API_ORIGIN = (process.env.API_ORIGIN || `http://${process.env.API_HOST || "127.0.0.1"}:${process.env.API_PORT || "3101"}`).replace(/\/+$/, "");
/** The API is local; past this the client asks itself rather than holding the page. */
const BUDGET_MS = 2500;

/** true: the API knows the token; false: its 404; undefined: no answer (the client then reads). */
async function known(token: string): Promise<boolean | undefined> {
  if (USE_MOCKS) return undefined;
  try {
    const res = await fetch(`${API_ORIGIN}/api/esep/orders/${encodeURIComponent(token)}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(BUDGET_MS),
    });
    await res.body?.cancel().catch(() => {});
    if (res.status === 404) return false;
    return res.ok ? true : undefined;
  } catch {
    return undefined;
  }
}

/** One read per request, shared by generateMetadata and the page. */
const knownOnce = cache(known);

type Props = { params: Promise<{ token: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [t, { token }] = await Promise.all([getT(esepPublic), params]);
  const missing = (await knownOnce(token)) === false;
  return {
    title: t(missing ? "meta.missing" : "meta.report"),
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
}

async function Loader({ params }: Props) {
  const { token } = await params;
  return <OrderPage token={token} missing={(await knownOnce(token)) === false} />;
}

export default function Page({ params }: Props) {
  return (
    <Suspense fallback={<OrderSkeleton />}>
      <Loader params={params} />
    </Suspense>
  );
}
