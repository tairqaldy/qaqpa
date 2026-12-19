import type { Metadata } from "next";
import { DealsPage } from "@/components/dashboard/deals-page";

// Gated by sign-in: DashboardShell keeps this page in <Activity mode="hidden"> until a token is checked.
export const instant = false;

export const metadata: Metadata = { title: "Deals" };

export default function Page() {
  return <DealsPage />;
}
