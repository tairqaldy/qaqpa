"use client";

// Style guide: the landing's privacy labels (components/landing/parts/privacy-labels.tsx, landing-spec §6).
// A viewer switch to check the crossfade, then every card at once. Dev chrome is English; the cards follow
// ?lang= like every page.

import { useState } from "react";
import { PublicShell } from "@/components/shell/public-shell";
import { Section } from "@/components/primitives/section";
import { KepilLabels, PrivacyChip, ViewerLabel, VIEWERS, type Viewer } from "@/components/landing/parts/privacy-labels";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useT } from "@/lib/i18n";
import { labels } from "@/lib/i18n/landing/labels";

export default function Page() {
  const t = useT(labels);
  const [viewer, setViewer] = useState<Viewer>("telegram");

  return (
    <PublicShell width="landing">
      <Section>
        <header className="grid max-w-[44rem] gap-3">
          <p className="text-label">Style guide · Landing</p>
          <h1 className="text-h1">Privacy labels</h1>
          <p className="text-lead prose-width">
            ViewerLabel, KepilLabels and PrivacyChip for the “Who sees what” section. The default viewer is Telegram.
          </p>
        </header>

        <section aria-labelledby="sg-switch" className="grid gap-4">
          <h2 id="sg-switch" className="text-h2">
            One card, switching viewers
          </h2>
          <div className="grid gap-4 lg:grid-cols-12 lg:gap-6">
            <div className="grid content-start gap-2 lg:col-span-7">
              <p id="sg-view-as" className="text-label">
                View as
              </p>
              <div className="-mx-4 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
                <ToggleGroup
                  type="single"
                  value={viewer}
                  onValueChange={(v) => v && setViewer(v as Viewer)}
                  aria-labelledby="sg-view-as"
                >
                  {VIEWERS.map((v) => (
                    <ToggleGroupItem key={v} value={v} className="h-11 px-4">
                      {t(`name.${v}`)}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>
            </div>
            <ViewerLabel viewer={viewer} className="lg:col-span-5" />
          </div>
        </section>

        <section aria-labelledby="sg-all" className="grid gap-4">
          <h2 id="sg-all" className="text-h2">
            All five viewers
          </h2>
          <div className="grid items-start gap-4 md:grid-cols-2 lg:grid-cols-3 lg:gap-6">
            {VIEWERS.map((v) => (
              <ViewerLabel key={v} viewer={v} heading />
            ))}
          </div>
        </section>

        <section aria-labelledby="sg-kepil" className="grid gap-4">
          <h2 id="sg-kepil" className="text-h2">
            Kepil cards
          </h2>
          <KepilLabels />
        </section>

        <section aria-labelledby="sg-chip" className="grid gap-4">
          <h2 id="sg-chip" className="text-h2">
            PrivacyChip
          </h2>
          <div className="flex flex-wrap gap-2">
            <PrivacyChip kind="sees" srKind>
              {t("chain.sees.fee")}
            </PrivacyChip>
            <PrivacyChip kind="never" srKind>
              {t("ai.never.memos")}
            </PrivacyChip>
          </div>
        </section>
      </Section>
    </PublicShell>
  );
}
