import type { Metadata } from "next";
import { contentMetadata } from "@/components/content/metadata";
import { Terms } from "@/components/content/terms";
import { PublicShell } from "@/components/shell/public-shell";

// Title, description and link preview in the reader's language (EN, RU, KK).
export function generateMetadata(): Promise<Metadata> {
  return contentMetadata("terms");
}

export default function TermsPage() {
  return (
    <PublicShell width="wide">
      <Terms />
    </PublicShell>
  );
}
