import type { Metadata } from "next";
import { Suspense } from "react";
import { OrderPage } from "@/components/esep-public/order-page";
import { PageSkeleton } from "@/components/primitives/page-skeleton";

export const metadata: Metadata = {
  title: "Esep report",
  // The token is a secret link to someone's income: keep it out of search engines and referrers.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

async function Loader({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <OrderPage token={token} />;
}

export default function Page({ params }: { params: Promise<{ token: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Loader params={params} />
    </Suspense>
  );
}
