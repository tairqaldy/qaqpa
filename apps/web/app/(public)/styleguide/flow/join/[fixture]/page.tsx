"use client";

// /styleguide/flow/join/<fixture> (flow spec §5.6, §1.6, D9; job J1): the plan link page's pure screen
// (JoinScreen in components/join/join-page.tsx) inside the real PublicShell, fed by lib/fixtures/join.ts.
// No network: a tap waits as long as a create would and then opens the pass preview with the `pay-card` morph,
// or answers with the fixture's error. plan-404 renders the plan 404 of §7.3, as notFound() does live.
//
// Query (read by PreviewFrame, lib/flow/preview.ts): ?rm=1 reduced motion · ?lang=ru|kk the language ·
// ?error=rateLimited|gone|network|generic shows that inline error from the first render and makes a tap
// answer with it (e.g. /styleguide/flow/join/monthly?error=gone: the plan was taken off sale).

import { Suspense, use, useCallback } from "react";
import { notFound, useRouter } from "next/navigation";
import { NotFoundView } from "@/components/content/not-found-view";
import { NAV_FORWARD } from "@/components/flow/page-transition";
import { JoinScreen, type JoinError } from "@/components/join/join-page";
import { PreviewFrame, usePreview } from "@/components/preview/preview-frame";
import { PublicShell } from "@/components/shell/public-shell";
import { ApiError } from "@/lib/api";
import { isJoinFixtureName, JOIN_FIXTURES, type JoinFixture } from "@/lib/fixtures/join";

type SearchParams = Record<string, string | string[] | undefined>;
type Props = { params: Promise<{ fixture: string }>; searchParams: Promise<SearchParams> };

/** About as long as POST /api/passes takes live (a new address and a quote). */
const CREATE_MS = 600;

const JOIN_ERRORS: readonly JoinError[] = ["rateLimited", "gone", "network", "generic"];
const asJoinError = (v: string | undefined): JoinError | null =>
  v && (JOIN_ERRORS as readonly string[]).includes(v) ? (v as JoinError) : null;

/** The ApiError lib/api.ts would throw for each error. */
function apiErrorFor(e: JoinError): ApiError {
  switch (e) {
    case "rateLimited":
      return new ApiError("rate_limited", "Too many requests, try again in a minute", 429);
    case "gone":
      return new ApiError("not_found", "Plan not found", 404);
    case "network":
      return new ApiError("unavailable", "Can't reach the server. Check your connection.", 0);
    default:
      return new ApiError("unavailable", "Request failed (500).", 500);
  }
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export default function JoinFixturePage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={null}>
      <Preview params={params} searchParams={searchParams} />
    </Suspense>
  );
}

function Preview({ params, searchParams }: Props) {
  const { fixture } = use(params);
  const query = use(searchParams);
  if (!isJoinFixtureName(fixture)) notFound();
  const f = JOIN_FIXTURES[fixture];
  return (
    <PublicShell width={f.plan ? "pay" : "wide"} flags={{ testnet: true, demo: false }}>
      <PreviewFrame area="join" fixture={fixture} query={query}>
        {f.plan ? <FixtureScreen f={f} /> : <NotFoundView kind="plan" />}
      </PreviewFrame>
    </PublicShell>
  );
}

function FixtureScreen({ f }: { f: JoinFixture }) {
  const router = useRouter();
  const forced = asJoinError(usePreview()?.params.error);
  const tap: JoinFixture["tap"] = forced ?? f.tap;
  const onGet = useCallback(async () => {
    await wait(CREATE_MS);
    if (tap !== "ok") throw apiErrorFor(tap);
    router.push(f.next, { transitionTypes: NAV_FORWARD });
    await wait(10_000);
  }, [router, tap, f.next]);
  if (!f.plan) return null;
  return <JoinScreen plan={f.plan} onGet={onGet} initialError={forced ?? f.error ?? null} />;
}
