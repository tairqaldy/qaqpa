import type { Metadata } from "next";
import { Terms } from "@/components/content/terms";
import { PublicShell } from "@/components/shell/public-shell";

const description =
  "Qaqpa runs on Zcash testnet: test coins have no value, Kepil is custodial and testnet only, and nothing here is financial or tax advice.";

export const metadata: Metadata = {
  title: "Terms",
  description,
  openGraph: { title: "Qaqpa terms", description },
};

export default function TermsPage() {
  return (
    <PublicShell width="wide">
      <Terms />
    </PublicShell>
  );
}
