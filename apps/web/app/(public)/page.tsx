import Link from "next/link";
import { PublicShell } from "@/components/shell/public-shell";

// Placeholder until the landing page (A5, #29).
export default function Home() {
  return (
    <PublicShell width="wide" flags={{ testnet: true }}>
      <h1 className="font-serif text-6xl leading-none">Private access. Provable income.</h1>
      <Link href="/styleguide" className="underline underline-offset-4">Style guide</Link>
    </PublicShell>
  );
}
