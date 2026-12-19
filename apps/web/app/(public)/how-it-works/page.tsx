import type { Metadata } from "next";
import { HowItWorks } from "@/components/content/how-it-works";
import { PublicShell } from "@/components/shell/public-shell";

const description =
  "How passes, Kepil deals and Esep work: who holds the money at each step, what each party sees, and how long it takes on Zcash testnet.";

export const metadata: Metadata = {
  title: "How it works",
  description,
  openGraph: { title: "How Qaqpa works", description },
};

export default function HowItWorksPage() {
  return (
    <PublicShell width="wide">
      <HowItWorks />
    </PublicShell>
  );
}
