import type { Metadata } from "next";
import { Suspense } from "react";
import { PassPage } from "@/components/pass/pass-page";
import { PageSkeleton } from "@/components/primitives/page-skeleton";

export const metadata: Metadata = {
  title: "Your pass",
  // The token is a secret link (F-PASS-4): keep it out of search engines and referrers.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

async function Loader({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <PassPage token={token} />;
}

export default function Page({ params }: { params: Promise<{ token: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Loader params={params} />
    </Suspense>
  );
}
