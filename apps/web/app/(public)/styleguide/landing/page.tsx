import type { Metadata } from "next";
import Link from "next/link";
import { ArrowDown, ArrowLeft } from "lucide-react";
import { SampleTag } from "@/components/landing/parts/sample-tag";
import { SceneSlot } from "@/components/landing/parts/scene-slot";
import { GlassCard } from "@/components/primitives/glass-card";
import { PublicShell } from "@/components/shell/public-shell";
import { DigitRollDemo } from "./digit-roll-demo";

export const metadata: Metadata = { title: "Landing parts" };

/**
 * The landing's shared parts (job J1, .loop/web/landing-spec.md §1.5 and §1.8) in their states. A static
 * page: the language comes from ?lang= through proxy.ts and the cookie, never from searchParams here.
 * The vault sits more than two and a half viewports down on purpose, so its stage is not mounted on load,
 * mounts when scrolled near, and unmounts again when scrolled back to the top. The page copy is English
 * (lang="en" on each block) in every language; only SampleTag follows ?lang=.
 */
export default function Page() {
  return (
    <PublicShell width="landing" nav>
      <div className="mx-auto grid w-full max-w-landing grid-cols-1 gap-16 px-4 pt-12 pb-24 sm:px-6">
        <header lang="en" className="grid gap-6">
          <p className="text-label">Style guide · landing</p>
          <h1 className="text-display-2">Landing parts</h1>
          <p className="prose-width text-lead">
            Three pieces every landing section shares: a number that rolls only the digit that changed, the chip on invented
            figures, and a slot that runs a coin scene only near the screen.
          </p>
          <p>
            <Link
              href="/styleguide"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-chip text-small sm:min-h-0 underline decoration-stroke-strong underline-offset-4 hover:text-ink"
            >
              <ArrowLeft aria-hidden className="size-3.5" />
              Style guide
            </Link>
          </p>
        </header>

        <section id="digit-roll" aria-labelledby="digit-roll-h" className="grid min-w-0 scroll-mt-24 gap-6 border-t border-stroke pt-12 lg:grid-cols-12">
          <header lang="en" className="grid content-start gap-2 lg:col-span-5">
            <h2 id="digit-roll-h" className="text-h2">
              DigitRoll
            </h2>
            <p className="prose-width text-small">
              Only the characters that changed roll: in from 8 px below, out 8 px above, 180 ms. Nothing moves on load, it never
              counts through values, and with reduced motion the swap is instant. The proof strip rolls the live block height
              with it.
            </p>
          </header>
          <GlassCard lang="en" variant="solid" spotlight={false} className="grid gap-4 p-4 sm:p-6 lg:col-span-7">
            <p className="text-label">Sample block height</p>
            <DigitRollDemo />
          </GlassCard>
        </section>

        <section id="sample-tag" aria-labelledby="sample-tag-h" className="grid min-w-0 scroll-mt-24 gap-6 border-t border-stroke pt-12 lg:grid-cols-12">
          <header lang="en" className="grid content-start gap-2 lg:col-span-5">
            <h2 id="sample-tag-h" className="text-h2">
              SampleTag
            </h2>
            <p className="prose-width text-small">
              The neutral chip beside every invented figure. It reads Sample, Пример or Үлгі with the page language (?lang=en,
              ru, kk), and it is never gold: gold means confirmed money.
            </p>
          </header>
          <GlassCard variant="solid" spotlight={false} className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-6 lg:col-span-7">
            <div lang="en" className="grid gap-1">
              <p className="text-h3">Almaty food notes</p>
              <p className="text-small">Pass no. 1042 · 30 days</p>
            </div>
            <SampleTag />
          </GlassCard>
        </section>

        <section id="scene-slot" aria-labelledby="scene-slot-h" className="grid min-w-0 scroll-mt-24 gap-6 border-t border-stroke pt-12">
          <header lang="en" className="grid content-start gap-2">
            <h2 id="scene-slot-h" className="text-h2">
              SceneSlot
            </h2>
            <p className="prose-width text-small">
              A coin scene that is live only near the screen. Its stage mounts when the box comes within one viewport and
              unmounts when it is more than one and a half away; before that, with reduced motion, or without WebGL2 it is a
              still. So the landing never runs more than the hero coin and one scene.
            </p>
          </header>

          {/* Distance on purpose: the vault starts more than two and a half viewports below the top of the page. */}
          <div className="relative h-[160vh]">
            <div aria-hidden className="absolute inset-y-0 left-1/2 border-l border-dashed border-stroke-strong" />
            <p lang="en" className="sticky top-1/2 mx-auto flex w-fit max-w-full items-center gap-2 rounded-full glass-strong px-4 py-2 text-small text-ink">
              <ArrowDown aria-hidden className="size-4 shrink-0" />
              Scroll on: the stage mounts one viewport ahead
            </p>
          </div>

          <figure lang="en" className="mx-auto grid w-full gap-3 lg:max-w-[792px]">
            <SceneSlot
              scene="vault"
              state="held"
              intro={false}
              still="/coin/stage/vault-held.webp"
              label="A coin held in the Kepil vault"
              className="relative aspect-[16/10] w-full"
            />
            <figcaption className="text-small">
              Vault, held: the coin turns slowly while Kepil holds it. Scroll back to the top and the canvas unmounts; the
              still takes its place.
            </figcaption>
          </figure>
        </section>
      </div>
    </PublicShell>
  );
}
