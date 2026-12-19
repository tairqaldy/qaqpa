import type { Metadata } from "next";
import Link from "next/link";
import { ArrowDown, ArrowLeft } from "lucide-react";
import { Proof } from "@/components/landing/sections/02-proof";
import { PublicShell } from "@/components/shell/public-shell";

export const metadata: Metadata = { title: "Landing proof strip" };

/**
 * Preview of the landing's section 02, the proof strip (job J4, .loop/web/landing-spec.md §3), until the
 * landing composes it. The strip follows ?lang= (en, ru, kk) like every page; this dev chrome stays English.
 * The room below lets the strip scroll out of view, where its /api/health polling stops.
 */
export default function Page() {
  return (
    <PublicShell width="landing" nav>
      <div lang="en" className="mx-auto grid w-full max-w-landing gap-3 px-4 pt-12 pb-12 sm:px-6">
        <p className="text-label">Style guide · landing</p>
        <h1 className="text-h1">Section 02: Proof strip</h1>
        <p className="prose-width text-small">
          Two real testnet transactions on a public explorer, the Esep run log, and the block the server is watching. The
          number comes with the page, then updates every 30 s while the strip is on screen and the tab is visible.
        </p>
        <p>
          <Link
            href="/styleguide/landing"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-chip text-small underline decoration-stroke-strong underline-offset-4 hover:text-ink sm:min-h-0"
          >
            <ArrowLeft aria-hidden className="size-3.5" />
            Landing parts
          </Link>
        </p>
      </div>
      <Proof />
      <div lang="en" className="mx-auto grid w-full max-w-landing gap-6 px-4 pb-24 sm:px-6">
        <p className="flex items-center gap-2 border-t border-stroke pt-6 text-small">
          <ArrowDown aria-hidden className="size-4 shrink-0" />
          Scroll on: with the strip off screen, no requests go to /api/health.
        </p>
        <div aria-hidden className="h-[150vh]" />
        <p className="border-t border-stroke pt-6 text-small">End of the preview. On the landing section 03 follows the strip.</p>
      </div>
    </PublicShell>
  );
}
