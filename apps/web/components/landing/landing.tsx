// The landing at / (.loop/web/landing-spec.md §0.1 and §1.1): the shell's header, banners and footer around nine
// sections in the order of the demo video, and nothing else. Each section owns its id, copy and motion:
//   01 #top hero · 02 #proof proof strip · 02b #film the 58-second launch film · 03 #bot one bot, both sides ·
//   04 #zcash two views of our payment · 05 #privacy who sees what · 06 #kepil vault and timeline · 07 #esep tax draft ·
//   07b #demo the full silent demo · 08 #faq · 09 #start finale.
// At most two WebGL canvases are ever mounted (the hero coin plus one scene, §1.4); the sections enforce that.

import { Hero } from "@/components/landing/sections/01-hero";
import { HeroWordmark } from "@/components/landing/sections/01-hero-wordmark";
import { Proof } from "@/components/landing/sections/02-proof";
import { Demo, Film } from "@/components/landing/sections/02b-film";
import { Bot } from "@/components/landing/sections/03-bot";
import { TwoViews } from "@/components/landing/sections/04-two-views";
import { WhoSees } from "@/components/landing/sections/05-who-sees";
import { Kepil } from "@/components/landing/sections/06-kepil";
import { Esep } from "@/components/landing/sections/07-esep";
import { Faq } from "@/components/landing/sections/08-faq";
import { Finale } from "@/components/landing/sections/09-finale";
import { PublicShell } from "@/components/shell/public-shell";

// Rhythm (§1.2): 128 between two sections from 768, 80 below (--section-y). Section pads both its top and its
// bottom with --section-y, so on this page every section after the first drops its top padding and the space
// between two sections is the upper one's bottom padding alone. The FAQ's hairline (Section divider) splits that
// space in two: half above the line (the Esep section's bottom) and half below it (the FAQ's top). The proof strip
// sits right under the hero (it drops its top padding itself, §3.3), and the finale's desktop scroll stage already
// has no padding of its own. The styleguide renders each section alone, with both paddings.
// With no padding above a heading, a jump to a section's anchor would park its label 16 px under the 64 px header
// (Section's scroll-mt-20); 112 leaves the 48 the section's inner gap uses.
const RHYTHM = [
  "[&>section+section]:pt-0",
  "[&>section+section]:scroll-mt-28",
  "[&>section:has(+#faq)]:pb-[calc(var(--section-y)/2)]",
  "[&>#faq]:pt-[calc(var(--section-y)/2)]",
].join(" ");

/**
 * `hero`: "pass" (default, the live sample pass and the gate coin, §2) or "wordmark" (Amina's giant QAQPA over liquid
 * chrome, components/landing/sections/01-hero-wordmark.tsx). The wordmark version is shown in full at
 * /styleguide/landing/with-wordmark so the two can be compared before one is chosen for /.
 */
export function Landing({ hero = "pass" }: { hero?: "pass" | "wordmark" } = {}) {
  return (
    <PublicShell width="landing" mainClassName={RHYTHM}>
      {hero === "wordmark" ? <HeroWordmark /> : <Hero />}
      <Proof />
      <Film />
      <Bot />
      <TwoViews />
      <WhoSees />
      <Kepil />
      <Esep />
      <Demo />
      <Faq />
      <Finale />
    </PublicShell>
  );
}
