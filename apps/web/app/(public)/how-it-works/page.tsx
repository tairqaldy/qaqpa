import type { Metadata } from "next";
import { HowItWorks } from "@/components/content/how-it-works";
import { contentMetadata } from "@/components/content/metadata";
import { PublicShell } from "@/components/shell/public-shell";

// Title, description and link preview in the reader's language (EN, RU, KK).
export function generateMetadata(): Promise<Metadata> {
  return contentMetadata("how");
}

export default function HowItWorksPage() {
  return (
    <PublicShell width="wide">
      <HowItWorks />
    </PublicShell>
  );
}
