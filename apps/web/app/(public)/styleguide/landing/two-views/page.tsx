import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { TwoViews } from "@/components/landing/sections/04-two-views";
import { PublicShell } from "@/components/shell/public-shell";

export const metadata: Metadata = { title: "Landing two views" };

/**
 * Preview of the landing's section 04, the chain sees a payment, not the people (job J6,
 * .loop/web/landing-spec.md §5), until the landing composes it. The section follows ?lang= (en, ru, kk) like every
 * page; this dev chrome stays English. The redaction bars draw once, on scroll, when the explorer's last hidden row
 * is in view. They arm only while the card is below the fold, so a half-screen spacer pushes the section down: at
 * 1440 × 900 the card starts below the fold and the draw can be seen. With JavaScript off, or with reduced motion,
 * they are drawn, as the server sends them.
 */
export default function Page() {
  return (
    <PublicShell width="landing" nav>
      <div lang="en" className="mx-auto grid w-full max-w-landing gap-3 px-4 pt-12 sm:px-6">
        <p className="text-label">Style guide · landing</p>
        <h1 className="text-h1">Section 04: The chain sees a payment, not the people</h1>
        <p className="prose-width text-small">
          Our first live pass payment twice: the creator’s server record beside a public block explorer. Scroll down:
          when the explorer’s hidden rows are in view, they draw a redaction bar each, once; with reduced motion, or
          without JavaScript, the bars are simply there.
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
      {/* Puts the explorer card below the fold at load, so a scroll arms it (see the comment above). */}
      <div aria-hidden className="h-[50svh]" />
      <TwoViews />
      <div lang="en" className="mx-auto w-full max-w-landing px-4 pb-24 sm:px-6">
        <p className="border-t border-stroke pt-6 text-small">
          End of the preview. On the landing section 05, who sees what, follows here.
        </p>
      </div>
    </PublicShell>
  );
}
