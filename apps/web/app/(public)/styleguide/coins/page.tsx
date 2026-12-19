import type { Metadata } from "next";
import { CoinLab } from "./coin-lab";

export const metadata: Metadata = { title: "Coin lab" };

export default function Page() {
  return <CoinLab />;
}
