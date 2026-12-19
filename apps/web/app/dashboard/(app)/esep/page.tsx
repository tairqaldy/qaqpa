import type { Metadata } from "next";
import { EsepPage } from "@/components/dashboard/esep-page";

export const metadata: Metadata = { title: "Esep" };

export default function Page() {
  return <EsepPage />;
}
