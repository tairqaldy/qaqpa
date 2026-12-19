import type { Metadata } from "next";
import { EsepPage } from "@/components/dashboard/esep-page";

// Gated by sign-in: DashboardShell keeps this page in <Activity mode="hidden"> until a token is checked.
export const instant = false;

export const metadata: Metadata = { title: "Esep" };

export default function Page() {
  return <EsepPage />;
}
