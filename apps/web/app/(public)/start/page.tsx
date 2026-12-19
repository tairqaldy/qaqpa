import type { Metadata } from "next";
import { StartPage } from "@/components/start/start-page";

const description = "Your first shielded Zcash payment in about 15 minutes: a testnet wallet, free test coins and one real payment you can watch land. No account.";

export const metadata: Metadata = {
  title: "Your first shielded payment",
  description,
  openGraph: { title: "Your first shielded payment · Qaqpa", description },
};

export default function Page() {
  return <StartPage />;
}
