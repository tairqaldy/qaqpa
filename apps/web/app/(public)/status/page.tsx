import type { Metadata } from "next";
import { contentMetadata } from "@/components/content/metadata";
import { StatusBoard } from "@/components/content/status-board";
import { PublicShell } from "@/components/shell/public-shell";

// Title, description and link preview in the reader's language (EN, RU, KK).
export function generateMetadata(): Promise<Metadata> {
  return contentMetadata("status");
}

export default function StatusPage() {
  return (
    <PublicShell width="wide">
      <StatusBoard />
    </PublicShell>
  );
}
