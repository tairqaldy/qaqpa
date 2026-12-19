import type { Metadata } from "next";
import Link from "next/link";
import { ArrowDown, ArrowLeft } from "lucide-react";
import { Hero } from "@/components/landing/sections/01-hero";
import { PublicShell } from "@/components/shell/public-shell";

export const metadata: Metadata = { title: "Landing hero" };

/**
 * Preview of the landing's section 01, the hero (job J2, .loop/web/landing-spec.md §2), until the landing composes
 * it. The hero comes first, right under the shell's header, exactly where the landing puts it, so the first
 * screen reads as it will on /. The hero follows ?lang= (en, ru, kk) like every page; this dev chrome below it
 * stays English. The room at the end lets the coin scroll more than one and a half viewports away, where its
 * canvas gives way to the still.
 */
export default function Page() {
  return (
    <PublicShell width="landing" nav>
      <Hero />
      <div lang="en" className="mx-auto grid w-full max-w-landing gap-3 border-t border-stroke px-4 pt-12 pb-24 sm:px-6">
        <p className="text-label">Style guide · landing</p>
        <h2 className="text-h1">Section 01: Hero</h2>
        <p className="prose-width text-small">
          On load the sample pass waits for payment, sees it at 1.2 s and lets you in at 2.6 s: the coin turns face-on and
          opens, the amount and chip turn gold, one sheen crosses the amount. At 5.6 s it holds and Replay appears (seen
          at 1.4 s, “You’re in” at 2.8 s, no sheen). The section’s <code className="text-mono">data-phase</code> follows
          the card. With reduced motion it opens on “You’re in”, with a still coin and no Replay.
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
        <p className="mt-6 flex items-center gap-2 border-t border-stroke pt-6 text-small">
          <ArrowDown aria-hidden className="size-4 shrink-0" />
          Scroll on: past one and a half viewports the coin’s canvas is replaced by its still; back up, it returns
          settled, without opening again.
        </p>
        <div aria-hidden className="h-[250vh]" />
        <p className="border-t border-stroke pt-6 text-small">End of the preview. On the landing the proof strip follows the hero.</p>
      </div>
    </PublicShell>
  );
}
