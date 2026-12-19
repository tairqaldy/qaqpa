import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { WhoSees } from "@/components/landing/sections/05-who-sees";
import { PublicShell } from "@/components/shell/public-shell";

export const metadata: Metadata = { title: "Landing who-sees section" };

/**
 * Preview of the landing's section 05, who sees what: the receipt X-ray (job J7, .loop/web/landing-spec.md §6),
 * until the landing composes it. The section follows ?lang= (en, ru, kk) like every page; this dev chrome stays
 * English.
 */
export default function Page() {
  return (
    <PublicShell width="landing" nav>
      <div lang="en" className="mx-auto grid w-full max-w-landing gap-3 px-4 pt-12 sm:px-6">
        <p className="text-label">Style guide · landing</p>
        <h1 className="text-h1">Section 05: Who sees what, the receipt X-ray</h1>
        <p className="prose-width text-small">
          One sample pass payment and five viewers. Telegram is selected first; switching blurs and bars the rows that
          viewer can’t see, 20 ms apart. The label card beside it and the Kepil cards come from privacy-labels.tsx.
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
      <WhoSees />
      <div lang="en" className="mx-auto w-full max-w-landing px-4 pb-24 sm:px-6">
        <p className="border-t border-stroke pt-6 text-small">End of the preview. On the landing section 06 (Kepil) follows here.</p>
      </div>
    </PublicShell>
  );
}
