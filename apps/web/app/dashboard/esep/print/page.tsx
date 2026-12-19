import type { Metadata } from "next";
import { Suspense } from "react";
import { EsepPrint } from "@/components/dashboard/esep-print";

export const metadata: Metadata = { title: "Esep report · print", robots: { index: false, follow: false } };

export default function Page() {
  // The footer prints the current time, so this renders at request time.
  return (
    <Suspense>
      <EsepPrint />
    </Suspense>
  );
}
