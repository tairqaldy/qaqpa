import type { Metadata } from "next";
import { Overview } from "@/components/dashboard/overview";

// Gated by sign-in: DashboardShell keeps this page in <Activity mode="hidden"> until a token is checked.
export const instant = false;

export const metadata: Metadata = { title: "Overview" };

export default function Page() {
  return <Overview />;
}
