import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Bot } from "@/components/landing/sections/03-bot";
import { PublicShell } from "@/components/shell/public-shell";

export const metadata: Metadata = { title: "Landing bot section" };

/**
 * Preview of the landing's section 03, one bot on both sides of the gate (job J5, .loop/web/landing-spec.md §4),
 * until the landing composes it. The section follows ?lang= (en, ru, kk) like every page; this dev chrome stays
 * English.
 */
export default function Page() {
  return (
    <PublicShell width="landing" nav>
      <div lang="en" className="mx-auto grid w-full max-w-landing gap-3 px-4 pt-12 sm:px-6">
        <p className="text-label">Style guide · landing</p>
        <h1 className="text-h1">Section 03: One bot, both sides of the gate</h1>
        <p className="prose-width text-small">
          Static: the subscriber’s four steps, a sample chat with the bot’s final message after payment, and the
          creator’s four steps. The bubble is the bot’s own “pass.paid” text with sample values.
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
      <Bot />
      <div lang="en" className="mx-auto w-full max-w-landing px-4 pb-24 sm:px-6">
        <p className="border-t border-stroke pt-6 text-small">End of the preview. On the landing section 04 follows here.</p>
      </div>
    </PublicShell>
  );
}
