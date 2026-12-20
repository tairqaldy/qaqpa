import type { Metadata } from "next";
import { LedgerPage } from "@/components/dashboard/ledger-page";
import { TabTransition } from "@/components/flow/page-transition";
import { common } from "@/lib/i18n/common";
import { getT } from "@/lib/i18n/server";

// Gated by sign-in: DashboardShell keeps this page in <Activity mode="hidden"> until a token is checked or the
// sample is on. <TabTransition> crossfades the tab on a nav-tab navigation (flow spec §1.5); the sidebar stays still.
export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT(common);
  return { title: t("dashboard.nav.ledger") };
}

export default function Page() {
  return (
    <TabTransition>
      <LedgerPage />
    </TabTransition>
  );
}
