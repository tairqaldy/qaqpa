import type { Metadata } from "next";
import { DashboardShell } from "@/components/shell/dashboard-shell";
import { common } from "@/lib/i18n/common";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT(common);
  return {
    title: { default: t("nav.dashboard"), template: `%s · Qaqpa` },
    robots: { index: false, follow: false },
  };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return <DashboardShell>{children}</DashboardShell>;
}
