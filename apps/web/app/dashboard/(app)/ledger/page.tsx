import type { Metadata } from "next";
import { LedgerPage } from "@/components/dashboard/ledger-page";

// Gated by sign-in: DashboardShell keeps this page in <Activity mode="hidden"> until a token is checked.
export const instant = false;

export const metadata: Metadata = { title: "Ledger" };

export default function Page() {
  return <LedgerPage />;
}
