import type { Metadata } from "next";
import { DealsPage } from "@/components/dashboard/deals-page";

export const metadata: Metadata = { title: "Deals" };

export default function Page() {
  return <DealsPage />;
}
