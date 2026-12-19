import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Esep } from "@/components/landing/sections/07-esep";
import { PublicShell } from "@/components/shell/public-shell";

export const metadata: Metadata = { title: "Landing Esep section" };

/**
 * Preview of the landing's section 07, Esep: the tax draft and what the AI is sent (job J11,
 * .loop/web/landing-spec.md §8), until the landing composes it. The section follows ?lang= (en, ru, kk) like every
 * page; this dev chrome stays English.
 */
export default function Page() {
  return (
    <PublicShell width="landing" nav>
      <div lang="en" className="mx-auto grid w-full max-w-landing gap-3 px-4 pt-12 sm:px-6">
        <p className="text-label">Style guide · landing</p>
        <h1 className="text-h1">Section 07: Esep, the tax draft and what the AI sees</h1>
        <p className="prose-width text-small">
          A sample December in tenge under three tax regimes, Form 910 first. Switching the regime crossfades the rate and
          tax rows, the note and the sample explanation with a 4 px rise; the card keeps its height, and in Ledger only one
          muted line takes the rate and tax rows&apos; place. Nothing moves by itself. Beside it, three of the rows the AI is
          sent, the month&apos;s totals, and below a dashed line the five things it never gets.
        </p>
        <p>
          <Link
            href="/styleguide/landing"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-chip text-small underline decoration-stroke-strong underline-offset-4 hover:text-ink lg:min-h-0"
          >
            <ArrowLeft aria-hidden className="size-3.5" />
            Landing parts
          </Link>
        </p>
      </div>
      <Esep />
      <div lang="en" className="mx-auto w-full max-w-landing px-4 pb-24 sm:px-6">
        <p className="border-t border-stroke pt-6 text-small">End of the preview. On the landing section 08 (FAQ) follows here.</p>
      </div>
    </PublicShell>
  );
}
