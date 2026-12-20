import type { Metadata } from "next";
import { Suspense } from "react";
import { UploadPage } from "@/components/esep-public/upload-page";
import { PageSkeleton } from "@/components/primitives/page-skeleton";
import { esepPublic } from "@/lib/i18n/esep-public";
import { getT } from "@/lib/i18n/server";

/** The tab title and the share card in the reader's language (the root layout adds " · Qaqpa" to the title). */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getT(esepPublic);
  const description = t("meta.description");
  return {
    title: t("meta.upload"),
    description,
    openGraph: { title: `${t("meta.upload")} · Qaqpa`, description },
  };
}

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <UploadPage />
    </Suspense>
  );
}
