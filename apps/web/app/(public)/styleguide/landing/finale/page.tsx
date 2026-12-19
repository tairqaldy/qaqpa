import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Finale } from "@/components/landing/sections/09-finale";
import { PublicShell } from "@/components/shell/public-shell";

export const metadata: Metadata = { title: "Landing finale section" };

/**
 * Preview of the landing's section 09, the finale (job J13, .loop/web/landing-spec.md §10 as reworked on 19 Dec),
 * until the landing composes it. The section follows ?lang= (en, ru, kk) like every page; this dev chrome stays
 * English. The tall space after the section lets the coin go out of range: it unmounts once it is more than one and
 * a half viewports away, and the still takes its place.
 */
export default function Page() {
  return (
    <PublicShell width="landing" nav>
      <div lang="en" className="mx-auto grid w-full max-w-landing gap-3 px-4 pt-12 sm:px-6">
        <p className="text-label">Style guide · landing</p>
        <h1 className="text-h1">Section 09: Open the gate</h1>
        <p className="prose-width text-small">
          One chrome gate coin, face-on and still. From 1024 px the section is 160vh tall with its content in a sticky
          box, and scrolling through it opens the coin’s doors; scrolling back closes them. Below 1024 px the doors open
          once, 400 ms after the coin is fully in view and showing, and hold. On light pages a soft ink pool under the
          coin follows the doors, so the doorway light shows. With reduced motion: the closed-gate still and no sticky
          box.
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
      <Finale />
      <div lang="en" className="mx-auto grid w-full max-w-landing gap-3 px-4 pb-24 sm:px-6">
        <p className="border-t border-stroke pt-6 text-small">
          End of the preview. On the landing the footer follows here; the space below lets the coin unmount.
        </p>
        <div aria-hidden className="h-[250vh]" />
      </div>
    </PublicShell>
  );
}
