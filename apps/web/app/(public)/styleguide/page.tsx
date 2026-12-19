import type { Metadata } from "next";
import { Suspense } from "react";
import { Styleguide } from "./styleguide";

export const metadata: Metadata = { title: "Style guide" };

export default function Page() {
  // The countdown demo reads the clock, so it renders at request time (Cache Components rule).
  return (
    <Suspense>
      <Styleguide />
    </Suspense>
  );
}
