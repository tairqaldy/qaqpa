import type { Metadata } from "next";
import { Landing } from "@/components/landing/landing";

// The whole landing with the second hero (Amina's wordmark over liquid chrome) in place of the sample-pass hero, so
// the two pages can be compared side by side: / and /styleguide/landing/with-wordmark. Same sections, same order.
export const metadata: Metadata = { title: "Landing with the wordmark hero", robots: { index: false, follow: false } };

export default function Page() {
  return <Landing hero="wordmark" />;
}
