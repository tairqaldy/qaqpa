import type { Metadata } from "next";
import { contentMetadata } from "@/components/content/metadata";
import { StartPage } from "@/components/start/start-page";

// Title, description and link preview in the reader's language (EN, RU, KK).
export function generateMetadata(): Promise<Metadata> {
  return contentMetadata("start");
}

export default function Page() {
  return <StartPage />;
}
