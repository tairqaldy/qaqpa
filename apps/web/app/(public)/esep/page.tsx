import type { Metadata } from "next";
import { Suspense } from "react";
import { UploadPage } from "@/components/esep-public/upload-page";
import { PageSkeleton } from "@/components/primitives/page-skeleton";

const description =
  "Esep for hire: upload the ZEC payments you received, pay one small shielded price, get a tax draft for your accountant in Kazakh, Russian or English. A draft, not tax advice.";

export const metadata: Metadata = {
  title: "Esep for hire",
  description,
  openGraph: { title: "Esep for hire · Qaqpa", description },
};

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <UploadPage />
    </Suspense>
  );
}
