import type { Metadata } from "next";
import { Privacy } from "@/components/content/privacy";
import { contentMetadata } from "@/components/content/metadata";
import { PublicShell } from "@/components/shell/public-shell";

// Title, description and link preview in the reader's language (EN, RU, KK).
export function generateMetadata(): Promise<Metadata> {
  return contentMetadata("privacy");
}

export default function PrivacyPage() {
  return (
    <PublicShell width="wide">
      <Privacy />
    </PublicShell>
  );
}
