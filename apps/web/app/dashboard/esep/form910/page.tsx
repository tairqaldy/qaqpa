import type { Metadata } from "next";
import { Suspense } from "react";
import { Form910Page } from "@/components/dashboard/form910";

export const metadata: Metadata = { title: "Form 910.00 · draft", robots: { index: false, follow: false } };

export default function Page() {
  return (
    <Suspense>
      <Form910Page />
    </Suspense>
  );
}
