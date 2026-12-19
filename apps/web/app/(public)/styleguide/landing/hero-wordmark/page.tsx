import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { HeroWordmark } from "@/components/landing/sections/01-hero-wordmark";
import { PublicShell } from "@/components/shell/public-shell";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Landing hero B: the wordmark" };

type SearchParams = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/**
 * Preview of the wordmark hero (components/landing/sections/01-hero-wordmark.tsx), the second hero variant after
 * Amina's "peak" mockup, so the two heroes can be compared. The hero sits first, full bleed, as on the landing;
 * the tall block below it lets the scroll effects play out and the coin and the field unmount (more than one and
 * a half viewports away).
 *
 * Query: ?rm=1 forces reduced motion, ?rm=0 forces full motion (default: the system setting); ?lang=en|ru|kk
 * switches the language through proxy.ts like every page. This dev chrome stays English.
 */
export default function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <PublicShell width="landing" nav mainClassName="max-w-none">
      <Suspense fallback={null}>
        <Preview searchParams={searchParams} />
      </Suspense>
    </PublicShell>
  );
}

async function Preview({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const q = await searchParams;
  const rmParam = one(q.rm);
  const rm = rmParam === "1" ? true : rmParam === "0" ? false : undefined;
  const lang = one(q.lang);
  const href = (next: { rm?: string | null; lang?: string | null }) => {
    const p = new URLSearchParams();
    const r = next.rm === undefined ? rmParam : next.rm;
    const l = next.lang === undefined ? lang : next.lang;
    if (r) p.set("rm", r);
    if (l) p.set("lang", l);
    const s = p.toString();
    return s ? `?${s}` : "?";
  };
  const chip = (active: boolean) =>
    cn(
      "inline-flex min-h-11 items-center rounded-chip px-3 text-small underline-offset-4 sm:min-h-9",
      active ? "bg-glass-strong text-ink" : "underline decoration-stroke-strong hover:text-ink",
    );

  return (
    <>
      <HeroWordmark key={String(rm)} reducedMotion={rm} />

      <div lang="en" className="mx-auto grid w-full max-w-landing gap-6 px-4 pt-16 pb-24 sm:px-6">
        <p className="text-label">Style guide · landing</p>
        <h2 className="text-display-2">Hero B: the wordmark</h2>
        <p className="prose-width text-lead">
          QAQPA across the whole frame, a chrome gate coin on its edge in front of it, liquid chrome behind. Scroll back
          and forth to see the field sink and defocus, the letters open around the coin, and the coin turn face-on and
          roll away behind the glass card. Move the pointer over the field for its light and ripple.
        </p>

        <nav aria-label="Preview options" className="grid gap-3 border-y border-stroke py-4">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="w-28 text-label">Motion</span>
            <Link href={href({ rm: null })} className={chip(rm === undefined)} aria-current={rm === undefined ? "true" : undefined}>
              System
            </Link>
            <Link href={href({ rm: "1" })} className={chip(rm === true)} aria-current={rm === true ? "true" : undefined}>
              Reduced
            </Link>
            <Link href={href({ rm: "0" })} className={chip(rm === false)} aria-current={rm === false ? "true" : undefined}>
              Full
            </Link>
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="w-28 text-label">Language</span>
            {(["en", "ru", "kk"] as const).map((l) => (
              // A full load, so proxy.ts sets the language cookie as on any page.
              <a key={l} href={href({ lang: l })} className={chip(lang === l)} aria-current={lang === l ? "true" : undefined}>
                {l.toUpperCase()}
              </a>
            ))}
          </div>
        </nav>

        <p>
          <Link
            href="/styleguide/landing"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-chip text-small underline decoration-stroke-strong underline-offset-4 hover:text-ink sm:min-h-0"
          >
            <ArrowLeft aria-hidden className="size-3.5" />
            Landing parts
          </Link>
        </p>

        <div aria-hidden className="h-[240vh] rounded-card border border-dashed border-stroke" />
        <p className="text-small">End of the preview. Scrolled this far, the coin and the field have unmounted.</p>
      </div>
    </>
  );
}
