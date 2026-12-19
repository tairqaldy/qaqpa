// /styleguide/flow/states/<fixture> (flow spec §7.3, §7.4, §1.6; job S1): the shared states inside the public
// shell, as the live routes render them (the wide shell for 404-page, the pay shell for the rest).
//   404-page   app/not-found.tsx              404-pass  /p/[token]/not-found.tsx
//   404-deal   /d/[token]/not-found.tsx       404-plan  /join/[slug]/not-found.tsx
//   error      app/error.tsx (ErrorScreen, a sample error ID; "Try again" reloads)
//   load-error LoadError over a polled list after three failed reloads (the rows dimmed to 60%)
// ?rm=1 turns the flip coin into its still; ?lang=ru|kk translates every word (lib/i18n/flow/not-found.ts).

import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ErrorScreen } from "@/components/content/error-view";
import { NotFoundView, type NotFoundKind } from "@/components/content/not-found-view";
import { LoadErrorPreview } from "@/components/flow/load-error";
import { PreviewFrame } from "@/components/preview/preview-frame";
import { PublicShell } from "@/components/shell/public-shell";

export const metadata: Metadata = { title: "State preview", robots: { index: false, follow: false } };

const FIXTURES = ["404-page", "404-pass", "404-deal", "404-plan", "error", "load-error"] as const;
type Fixture = (typeof FIXTURES)[number];
const isFixture = (s: string): s is Fixture => (FIXTURES as readonly string[]).includes(s);

/** A digest in the shape Next gives server errors (a decimal hash), so the error ID row shows. */
const SAMPLE_DIGEST = "2147581063";

type SearchParams = Record<string, string | string[] | undefined>;
type Props = { params: Promise<{ fixture: string }>; searchParams: Promise<SearchParams> };

export default function Page(props: Props) {
  return (
    <Suspense fallback={null}>
      <StatesPreview {...props} />
    </Suspense>
  );
}

async function StatesPreview({ params, searchParams }: Props) {
  const [{ fixture }, query] = await Promise.all([params, searchParams]);
  if (!isFixture(fixture)) notFound();
  const kind = fixture.startsWith("404-") ? (fixture.slice(4) as NotFoundKind) : null;
  return (
    <PublicShell width={kind === "page" ? "wide" : "pay"}>
      <PreviewFrame area="states" fixture={fixture} query={query}>
        {kind ? <NotFoundView kind={kind} /> : fixture === "error" ? <ErrorScreen digest={SAMPLE_DIGEST} /> : <LoadErrorPreview />}
      </PreviewFrame>
    </PublicShell>
  );
}
