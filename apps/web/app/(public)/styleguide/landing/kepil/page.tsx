import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Kepil } from "@/components/landing/sections/06-kepil";
import { PublicShell } from "@/components/shell/public-shell";

export const metadata: Metadata = { title: "Landing Kepil section" };

/**
 * Preview of the landing's section 06, Kepil: the vault and the deal timeline (job J9, .loop/web/landing-spec.md §7),
 * until the landing composes it. The section follows ?lang= (en, ru, kk) like every page; this dev chrome stays
 * English. At load the timeline sits below the fold, as on the landing: scroll until the deal is 40% in view and the
 * run plays once. The tall space after the section lets the vault go out of range: its stage unmounts once it is more
 * than one and a half viewports away, and the still takes its place.
 */
export default function Page() {
  return (
    <PublicShell width="landing" nav>
      <div lang="en" className="mx-auto grid w-full max-w-landing gap-3 px-4 pt-12 sm:px-6">
        <p className="text-label">Style guide · landing</p>
        <h1 className="text-h1">Section 06: Kepil, the vault and the deal timeline</h1>
        <p className="prose-width text-small">
          A sample channel sale in four steps beside the vault. When the deal is 40% in view the steps play once: terms
          agreed, paid to Kepil (the coin goes into the vault), channel handed over, paid to the seller (the coin
          leaves for the seller), then Replay appears. A click on any step stops the run and sets the vault to it;
          “Not handed over” swaps steps 3 and 4 for the refund. With reduced motion: every step done, step 4 current,
          no Replay, and the vault’s still.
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
      <Kepil />
      <div lang="en" className="mx-auto grid w-full max-w-landing gap-3 px-4 pb-24 sm:px-6">
        <p className="border-t border-stroke pt-6 text-small">
          End of the preview. On the landing section 07, Esep, follows here; the space below lets the vault unmount.
        </p>
        <div aria-hidden className="h-[250vh]" />
      </div>
    </PublicShell>
  );
}
