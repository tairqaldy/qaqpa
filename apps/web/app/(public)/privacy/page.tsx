import type { Metadata } from "next";
import { Privacy } from "@/components/content/privacy";
import { PublicShell } from "@/components/shell/public-shell";

const description =
  "Privacy labels for Qaqpa: what the blockchain, Telegram, the creator, the Qaqpa server, the AI and Kepil can see, and how long data is kept.";

export const metadata: Metadata = {
  title: "Who sees what",
  description,
  openGraph: { title: "Who sees what · Qaqpa", description },
};

export default function PrivacyPage() {
  return (
    <PublicShell width="wide">
      <Privacy />
    </PublicShell>
  );
}
