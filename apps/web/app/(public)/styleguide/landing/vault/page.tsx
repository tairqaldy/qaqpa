"use client";

// Style guide: the Kepil vault panel (components/landing/parts/vault-panel.tsx, job J10, landing-spec §7.1, §7.3,
// §7.4, §7.6). One live panel in the section's columns 6–12 (662 × 414 at 1440, 358 × 224 at 390) and a four-way
// switch that drives its state, the way the Kepil section's timeline will. One panel only, so the page never runs
// more than one coin scene (two live canvases at most, the readout below counts them). Dev chrome is English
// (lang="en"); the panel follows ?lang= like every page.

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { VAULT_STATES, VaultPanel, type VaultState } from "@/components/landing/parts/vault-panel";
import { PublicShell } from "@/components/shell/public-shell";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useLang, useT } from "@/lib/i18n";
import { vault } from "@/lib/i18n/landing/vault";

const NAME: Record<VaultState, string> = {
  buyer: "Buyer",
  held: "Held",
  released: "Released",
  refunded: "Refunded",
};

/** What each state shows, as the Kepil section's steps set it (§7.5). */
const WHAT: Record<VaultState, string> = {
  buyer: "Step 1, terms agreed: the gold coin waits on the left, with the buyer.",
  held: "Steps 2 and 3: the coin hops into the vault through its slot and turns slowly inside the glass while Kepil holds it.",
  released: "Step 4, handed over: the coin turns face-on and leaves for the seller on the right.",
  refunded: "Step 4, not handed over: the coin goes back to the buyer on the left.",
};

export default function Page() {
  const t = useT(vault);
  const { lang } = useLang();
  const [state, setState] = useState<VaultState>("buyer");

  return (
    // The landing's own frame: the shell's <main> is 1200 wide and the page pads it 24 (16 below 640) like every
    // landing <Section>, so the content box lines up with the header's (1152 at 1440, 358 at 390) and the panel is
    // what ships: 662 × 414 in columns 6–12.
    <PublicShell width="landing" nav>
      <div className="px-4 pt-8 pb-24 sm:px-6">
        <div className="mx-auto grid w-full max-w-landing gap-8">
          <header lang="en" className="grid gap-3">
            <p className="text-label">Style guide · landing</p>
            <h1 className="text-h1">Vault panel</h1>
            <p className="prose-width text-small">
              Kepil’s signature moment: the gold coin goes into the glass vault, waits, then leaves for the seller or
              goes back to the buyer. Under it, the sample deal’s numbers: price, Kepil’s 1% fee and what the seller
              gets.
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
          </header>

          {/* Below 1024: the switch, the panel, then the readout. From 1024: the switch and the readout in columns
            1–5, the panel in 6–12 (662 wide), as in the Kepil section. */}
          <section
            aria-labelledby="vault-live-h"
            className="grid min-w-0 gap-8 border-t border-stroke pt-8 lg:grid-cols-12 lg:grid-rows-[auto_1fr] lg:gap-x-6"
          >
            <div lang="en" className="grid min-w-0 content-start gap-6 lg:col-span-5 lg:col-start-1 lg:row-start-1">
              <header className="grid gap-2">
                <h2 id="vault-live-h" className="text-h2">
                  One panel, four states
                </h2>
                <p className="prose-width text-small">
                  Each change plays the scene’s move from where the coin is. With reduced motion or without WebGL2 there is
                  no canvas: the still of the state crossfades in 180 ms.
                </p>
              </header>

              <div className="grid gap-2">
                <p id="vault-state-label" className="text-label">
                  State
                </p>
                <div className="-mx-4 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
                  <ToggleGroup
                    type="single"
                    value={state}
                    onValueChange={(v) => v && setState(v as VaultState)}
                    aria-labelledby="vault-state-label"
                  >
                    {VAULT_STATES.map((s) => (
                      <ToggleGroupItem key={s} value={s} className="h-11 px-4">
                        {NAME[s]}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                </div>
                <p className="min-h-[3lh] text-small sm:min-h-[2lh]">{WHAT[state]}</p>
              </div>
            </div>

            <VaultPanel
              state={state}
              className="min-w-0 content-start lg:col-span-7 lg:col-start-6 lg:row-span-2 lg:row-start-1"
            />

            <dl
              lang="en"
              className="grid min-w-0 content-start gap-3 border-t border-stroke pt-4 text-small lg:col-span-5 lg:col-start-1 lg:row-start-2"
            >
              <div className="grid gap-0.5">
                <dt className="text-label">Accessible name</dt>
                <dd lang={lang} className="text-ink">
                  {t(`scene.${state}`)}
                </dd>
              </div>
              <CanvasReadout />
            </dl>
          </section>
        </div>
      </div>
    </PublicShell>
  );
}

/**
 * Live canvases on the page and whether the vault's stage is mounted, read from the DOM as it changes (the stage
 * mounts near the viewport and fades in on its first frame; SceneSlot marks its box with data-live).
 */
function CanvasReadout() {
  const [seen, setSeen] = useState({ canvases: 0, live: false });

  useEffect(() => {
    const read = () =>
      setSeen({
        canvases: document.querySelectorAll("canvas").length,
        live: !!document.querySelector("[data-vault-state] [data-live]"),
      });
    read();
    const mo = new MutationObserver(read);
    mo.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-live"],
    });
    return () => mo.disconnect();
  }, []);

  return (
    <>
      <div className="grid gap-0.5">
        <dt className="text-label">Scene</dt>
        <dd className="text-ink">{seen.live ? "Live stage (WebGL)" : "Still image"}</dd>
      </div>
      <div className="grid gap-0.5">
        <dt className="text-label">Canvases on this page</dt>
        <dd className="text-ink tabular-nums" data-canvas-count={seen.canvases}>
          {seen.canvases} (2 at most)
        </dd>
      </div>
    </>
  );
}
