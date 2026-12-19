"use client";

import Link from "next/link";
import { ArrowRight, Blocks, ExternalLink, Eye, ScanEye, Send, Wallet } from "lucide-react";
import { GlassCard } from "@/components/primitives/glass-card";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import { start } from "@/lib/i18n/start";

/** Public testnet explorer (lib/explorer.ts: checked 19 Dec 2026 with a live testnet txid). */
export const EXPLORER = "https://testnet.zcashexplorer.app";

const ROWS = [
  { icon: Wallet, title: "after.r1", body: "after.r1Body", sees: "after.r1Sees" },
  { icon: Blocks, title: "after.r2", body: "after.r2Body", sees: "after.r2Sees" },
  { icon: ScanEye, title: "after.r3", body: "after.r3Body", sees: "after.r3Sees" },
  { icon: Send, title: "after.r4", body: "after.r4Body", sees: "after.r4Sees" },
] as const;

/**
 * "What happens when you pay" (before) / "What just happened" (once the practice pass is paid): the
 * payment's four stops and who can see what at each. The wording follows docs/privacy.md (pass table)
 * and docs/security.md; change them together.
 */
export function AfterSection({ paid }: { paid: boolean }) {
  const t = useT(start);
  return (
    <section id="after" aria-labelledby="after-title" className="scroll-mt-24">
      <div className="grid gap-3">
        <h2 id="after-title" tabIndex={-1} className="text-display-2 rounded-chip focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-4">
          {paid ? t("after.title") : t("after.titleBefore")}
        </h2>
        <p className="text-lead prose-width">{paid ? t("after.lead") : t("after.leadBefore")}</p>
      </div>

      <GlassCard variant={paid ? "strong" : "glass"} className="mt-8 p-5 sm:p-6">
        <ol className="relative grid gap-0">
          {ROWS.map((r, i) => {
            const Icon = r.icon;
            const last = i === ROWS.length - 1;
            return (
              <li key={r.title} className="relative grid grid-cols-[40px_1fr] gap-4 pb-7 last:pb-0">
                {!last && <span aria-hidden className="absolute top-11 bottom-1 left-[19.5px] w-px bg-stroke-strong" />}
                <span aria-hidden className="grid size-10 place-items-center rounded-full border border-stroke-strong bg-surface-2 text-ink">
                  <Icon className="size-[18px]" />
                </span>
                <div className="grid gap-2 pt-1.5">
                  <h3 className="text-h3">
                    <span className="mr-2 text-ink-3 tabular-nums">{i + 1}</span>
                    {t(r.title)}
                  </h3>
                  <p className="text-body text-ink-2">{t(r.body)}</p>
                  <p className="flex items-start gap-2 rounded-control bg-glass-strong px-3 py-2 text-body text-ink">
                    <Eye className="mt-1 size-3.5 shrink-0 text-ink-2" aria-hidden />
                    <span>
                      <span className="sr-only">{t("after.sees")}: </span>
                      {t(r.sees)}
                    </span>
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      </GlassCard>

      <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-3 rounded-card border border-stroke p-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <p className="text-small">{t("after.explorer")}</p>
        <Button asChild variant="secondary" size="sm" className="h-auto min-h-11 justify-self-start py-2 whitespace-normal sm:min-h-9">
          <a href={EXPLORER} target="_blank" rel="noopener noreferrer">
            {t("after.explorerLink")}
            <ExternalLink aria-hidden className="text-ink-3" />
            <span className="sr-only"> ({t("wallet.external")})</span>
          </a>
        </Button>
      </div>

      <div className="mt-3 flex flex-wrap gap-1">
        <Button asChild variant="ghost" size="sm">
          <Link href="/how-it-works">
            {t("after.how")}
            <ArrowRight aria-hidden />
          </Link>
        </Button>
        <Button asChild variant="ghost" size="sm">
          <Link href="/privacy">
            {t("after.privacy")}
            <ArrowRight aria-hidden />
          </Link>
        </Button>
      </div>
    </section>
  );
}
