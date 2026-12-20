import type { Metadata } from "next";
import { Creators } from "@/components/content/creators";
import { contentMetadata } from "@/components/content/metadata";
import { PublicShell } from "@/components/shell/public-shell";

// Title, description and link preview in the reader's language (EN, RU, KK).
export function generateMetadata(): Promise<Metadata> {
  return contentMetadata("creators");
}

export default function CreatorsPage() {
  return (
    <PublicShell width="wide">
      <Creators />
    </PublicShell>
  );
}
