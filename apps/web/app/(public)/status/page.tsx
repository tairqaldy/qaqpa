import type { Metadata } from "next";
import { StatusBoard } from "@/components/content/status-board";
import { PublicShell } from "@/components/shell/public-shell";

const description =
  "Live status of this Qaqpa server: network, block height, wallet checks and demo mode. Refreshes every 15 seconds.";

export const metadata: Metadata = {
  title: "Status",
  description,
  openGraph: { title: "Qaqpa status", description },
};

export default function StatusPage() {
  return (
    <PublicShell width="wide">
      <StatusBoard />
    </PublicShell>
  );
}
