import type { Metadata } from "next";
import { PlansPage } from "@/components/dashboard/plans-page";

// Gated by sign-in: DashboardShell keeps this page in <Activity mode="hidden"> until a token is checked.
export const instant = false;

export const metadata: Metadata = { title: "Plans" };

export default function Page() {
  return <PlansPage />;
}
