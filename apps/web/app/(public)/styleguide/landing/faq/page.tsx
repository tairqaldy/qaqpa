import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Faq } from "@/components/landing/sections/08-faq";
import { PublicShell } from "@/components/shell/public-shell";

export const metadata: Metadata = { title: "Landing FAQ" };

/**
 * Preview of the landing's section 08, the FAQ (job J12, .loop/web/landing-spec.md §9), until the landing
 * composes it. The section follows ?lang= (en, ru, kk) like every page; this dev chrome stays English.
 * Room below the section lets the last groups reach the top, so the sticky column and the active nav item
 * can be checked at 1440.
 */
export default function Page() {
  return (
    <PublicShell width="landing" nav>
      <div className="mx-auto grid w-full max-w-landing gap-3 px-4 pt-12 sm:px-6">
        <p className="text-label">Style guide · landing</p>
        <h1 className="text-h1">Section 08: FAQ</h1>
        <p>
          <Link
            href="/styleguide/landing"
            className="inline-flex items-center gap-1.5 rounded-chip text-small underline decoration-stroke-strong underline-offset-4 hover:text-ink"
          >
            <ArrowLeft aria-hidden className="size-3.5" />
            Landing parts
          </Link>
        </p>
      </div>
      <Faq />
      <div className="mx-auto w-full max-w-landing px-4 pb-[50vh] sm:px-6">
        <p className="border-t border-stroke pt-6 text-small">End of the preview. On the landing the finale follows here.</p>
      </div>
    </PublicShell>
  );
}
