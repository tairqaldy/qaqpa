// /join/[slug]: a pass from a plan link (flow spec §5.1, D7, §7.3, §1.5; job J1).
//
// D7: this route only reads. It asks GET /api/plans/:slug server to server (the API origin, as
// components/primitives/network-server.ts does), never POST /api/passes: Telegram, link previews and crawlers
// fetch this URL, and a GET that made passes would mint one per preview. The pass is made by the tap on
// "Get a pass" in components/join/join-page.tsx.
// lib/api.ts (read-only for this build) has no single-plan call, so the read is a plain fetch here. With
// NEXT_PUBLIC_USE_MOCKS=1 the plan comes from the mock plan list.
//
// A slug that can't be a plan (the server's slug rule) is a 404 with no request; the API's 404 is a 404 too.
// Either way JoinPage calls notFound() as it renders, so this segment's not-found.tsx (the plan 404, §7.3) shows,
// the same way the pass route does it. If the API doesn't answer in time, the client reads the public plan list.
// noindex: the page is for people with the link, not for search.

import { cache } from "react";
import type { Metadata } from "next";
import { PageTransition } from "@/components/flow/page-transition";
import { JoinPage } from "@/components/join/join-page";
import { USE_MOCKS } from "@/lib/config";
import type { PlanDTO } from "@/lib/dto";
import { joinCopy } from "@/lib/i18n/flow/join";
import { notFoundCopy } from "@/lib/i18n/flow/not-found";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const [t, tn, { slug }] = await Promise.all([getT(joinCopy), getT(notFoundCopy), params]);
  // The plan 404 is titled like its heading (§7.3), not "Get a pass". The read is shared with the page (cache).
  const missing = !SLUG_SHAPE.test(slug) || (await readPlanOnce(slug)) === null;
  return { title: missing ? tn("kinds.plan.title") : t("meta.title"), robots: { index: false, follow: false } };
}

/** apps/server POST /api/admin/plans: lowercase letters, digits and dashes, up to 48 characters. */
const SLUG_SHAPE = /^[a-z0-9][a-z0-9-]{0,47}$/;

const API_ORIGIN = (process.env.API_ORIGIN || `http://${process.env.API_HOST || "127.0.0.1"}:${process.env.API_PORT || "3101"}`).replace(/\/+$/, "");
/** The API is local; past this the client asks itself rather than holding the page. */
const BUDGET_MS = 2500;

/** The plan; null for the API's 404; undefined when the API didn't answer (the client then reads). */
async function readPlan(slug: string): Promise<PlanDTO | null | undefined> {
  if (USE_MOCKS) {
    const { getPlans } = await import("@/lib/mock-server");
    return getPlans().find((p) => p.slug === slug) ?? null;
  }
  try {
    const res = await fetch(`${API_ORIGIN}/api/plans/${encodeURIComponent(slug)}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(BUDGET_MS),
    });
    if (res.status === 404) return null;
    if (!res.ok) return undefined;
    const plan = (await res.json()) as PlanDTO;
    return plan && plan.slug === slug && plan.price ? plan : undefined;
  } catch {
    return undefined;
  }
}

/** One read per request: generateMetadata and the page ask for the same plan. */
const readPlanOnce = cache(readPlan);

type Props = { params: Promise<{ slug: string }> };

export default function Page({ params }: Props) {
  return (
    <PageTransition>
      <JoinRoute params={params} />
    </PageTransition>
  );
}

/** The slug check and the one read, at request time. */
async function JoinRoute({ params }: Props) {
  const { slug } = await params;
  const missing = !SLUG_SHAPE.test(slug);
  const plan = missing ? null : await readPlanOnce(slug);
  return <JoinPage slug={slug} missing={missing || plan === null} initial={plan ?? null} />;
}
