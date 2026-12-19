import type { Metadata } from "next";
import { Suspense } from "react";
import { DealPage } from "@/components/deal/deal-page";
import { PageSkeleton } from "@/components/primitives/page-skeleton";

export const metadata: Metadata = {
  title: "Kepil deal",
  // Each side's link is a secret token: keep it out of search engines and referrers.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

async function Loader({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <DealPage token={token} />;
}

export default function Page({ params }: { params: Promise<{ token: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Loader params={params} />
    </Suspense>
  );
}
