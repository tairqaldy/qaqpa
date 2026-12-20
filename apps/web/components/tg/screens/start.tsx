"use client";

import { useCallback, useEffect, useRef } from "react";
import { Check, KeyRound } from "lucide-react";

import { CoinsStep } from "@/components/start/coins-step";
import { PayStep } from "@/components/start/pay-step";
import { currentStep, readProgress, stepsDone, useStartProgress } from "@/components/start/progress";
import { StepCard } from "@/components/start/step";
import { WalletStep } from "@/components/start/wallet-step";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import { start } from "@/lib/i18n/start";
import { tgStart } from "@/lib/i18n/tg-start";
import { cn } from "@/lib/utils";

/**
 * "Get started" inside the Mini App: the site's three /start steps (a testnet wallet, test coins, a real practice
 * payment) without leaving Telegram. The steps are the same components and progress (localStorage) as /start.
 * Every link inside goes through Telegram's openLink (`onOpenLink`), so wallet downloads, the faucet and the
 * payment page open on top and the Mini App is still here when the person comes back; the practice pass's status
 * updates when they do. We never create a wallet here: keys stay in a real wallet app.
 */
export function StartScreen({ onOpenLink, onDone }: { onOpenLink: (url: string) => void; onDone: () => void }) {
  const t = useT(tgStart);
  const ts = useT(start);
  const { progress, update, hydrated } = useStartProgress();
  const done = stepsDone(progress);
  const current = currentStep(progress);
  const paid = hydrated && done[3];

  // Ticking a step done scrolls to the next open one, after the fold animation (as on /start).
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const advance = useCallback((after: () => void) => {
    after();
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const n = currentStep(readProgress());
      document.getElementById(n === 4 ? "tg-start-done" : `step-${n}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 420);
  }, []);

  // A plain <a> or Next <Link> in a Telegram web view would replace the Mini App or open nowhere: hand it to Telegram.
  const onClickCapture = (e: React.MouseEvent) => {
    const a = (e.target as HTMLElement).closest("a[href]");
    const href = a?.getAttribute("href");
    if (!href || href.startsWith("#")) return;
    e.preventDefault();
    e.stopPropagation();
    onOpenLink(new URL(href, window.location.origin).toString());
  };

  const step = current === 4 ? 3 : current;

  return (
    <div className="grid min-w-0 gap-6" onClickCapture={onClickCapture}>
      <header className="grid gap-3">
        <h1 className="text-h2 text-ink">{t("title")}</h1>
        <p className="text-small text-ink-2">{t("lead")}</p>
        <div className="grid gap-2">
          <div aria-hidden className="grid grid-cols-3 gap-1.5">
            {([1, 2, 3] as const).map((n) => (
              <span
                key={n}
                className={cn(
                  "h-1 rounded-full bg-stroke-strong transition-colors duration-300",
                  hydrated && done[n] && "bg-ink",
                  hydrated && !done[n] && n === current && "bg-ink/45",
                )}
              />
            ))}
          </div>
          <p className="text-small text-ink-2" aria-live="polite">
            {hydrated ? (paid ? t("allDone") : t("progress", { n: step })) : "\u00A0"}
          </p>
        </div>
      </header>

      <ol className="grid gap-4" aria-label={ts("steps.label")}>
        <StepCard n={1} title={ts("wallet.title")} done={hydrated && done[1]} current={hydrated && current === 1}>
          <WalletStep
            checked={done[1]}
            onCheck={(v) => (v ? advance(() => update({ wallet: true })) : update({ wallet: false, addressOk: false }))}
          />
        </StepCard>
        <StepCard n={2} title={ts("coins.title")} done={hydrated && done[2]} current={hydrated && current === 2}>
          <CoinsStep
            checked={done[2]}
            onCheck={(v) => (v ? advance(() => update({ coins: true })) : update({ coins: false }))}
            onValidAddress={() => !progress.addressOk && update({ addressOk: true })}
          />
        </StepCard>
        <StepCard n={3} title={ts("pay.title")} done={paid} current={hydrated && current === 3} foldWhenDone={false}>
          <PayStep
            progress={progress}
            update={update}
            onCreated={(token) => onOpenLink(new URL(`/p/${encodeURIComponent(token)}?from=start`, window.location.origin).toString())}
          />
        </StepCard>
      </ol>

      {paid && (
        <section id="tg-start-done" aria-labelledby="tg-start-done-title" className="grid scroll-mt-6 gap-3 rounded-control border border-stroke-strong p-4">
          <span aria-hidden className="grid size-10 place-items-center rounded-full bg-ink text-surface-1">
            <Check className="size-5" strokeWidth={2.25} />
          </span>
          <h2 id="tg-start-done-title" className="text-h3 text-ink">
            {t("doneTitle")}
          </h2>
          <p className="text-small text-ink-2">{t("doneBody")}</p>
          <Button size="lg" className="w-full" onClick={onDone}>
            {t("doneHome")}
          </Button>
        </section>
      )}

      <p className="flex items-start gap-2.5 text-small text-ink-2">
        <KeyRound aria-hidden className="mt-0.5 size-3.5 shrink-0" />
        {t("keys")}
      </p>
    </div>
  );
}
