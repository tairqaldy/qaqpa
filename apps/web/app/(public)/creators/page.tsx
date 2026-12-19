import type { Metadata } from "next";
import { Creators } from "@/components/content/creators";
import { PublicShell } from "@/components/shell/public-shell";

const description =
  "Sell access to your private Telegram channel for shielded ZEC: passes, renewals, an Esep tax draft and Kepil deals for selling a channel. Testnet.";

export const metadata: Metadata = {
  title: "For creators",
  description,
  openGraph: { title: "Qaqpa for creators", description },
};

export default function CreatorsPage() {
  return (
    <PublicShell width="wide">
      <Creators />
    </PublicShell>
  );
}
