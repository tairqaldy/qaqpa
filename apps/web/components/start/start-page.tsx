"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowRight, Check, ExternalLink, RotateCcw } from "lucide-react";

import { BOT_URL } from "@/components/content/links";
import { GlassCard } from "@/components/primitives/glass-card";
import { StatusChip } from "@/components/primitives/status-chip";
import { PublicShell } from "@/components/shell/public-shell";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import type { CoinHandle } from "@/lib/coin/coin";
import { useT } from "@/lib/i18n";
import { start } from "@/lib/i18n/start";
import { cn } from "@/lib/utils";
import { AfterSection, EXPLORER } from "./after-section";
import { CoinsStep } from "./coins-step";
import { Glossary } from "./glossary";
import { PayStep } from "./pay-step";
import { currentStep, readProgress, stepsDone, useReducedMotionSafe, useStartProgress, type StartProgress, type StepId } from "./progress";
import { ShieldExplainer } from "./shield-explainer";
import { StepCard } from "./step";
import { WalletStep } from "./wallet-step";
import { ZecCoinLive } from "./zec-coin";

const SECTIONS = ["shielded", "step-1", "step-2", "step-3", "after", "glossary"] as const;
type SectionId = (typeof SECTIONS)[number];

/**
 * /start: "Your first shielded payment" (.loop/web/start-brief.md). One page: a hero with the gold ZEC
 * coin, the transparent-vs-shielded explainer, three steps (wallet, test coins, a real practice payment),
 * what happens when you pay, and a glossary. On wide screens everything shares one column with a sticky
 * "On this page" rail that lights the section in view. Progress lives in localStorage (progress.ts).
 */
export function StartPage() {
  const t = useT(start);
  const { progress, update, reset, hydrated } = useStartProgress();
  const done = stepsDone(progress);
  const current = currentStep(progress);
  const reduced = useReducedMotionSafe();
  const paid = hydrated && done[3];
  const [confirmReset, setConfirmReset] = useState(false);

  // Scroll to a step (or "after") and move focus to its title, so keyboard and screen reader users follow.
  const goTo = useCallback(
    (n: StepId | 4) => {
      const el = document.getElementById(n === 4 ? "after" : `step-${n}`);
      if (!el) return;
      el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
      el.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
    },
    [reduced],
  );

  // Ticking a step done moves the reader on to the next open one, after the fold animation.
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const advance = useCallback(
    (after: () => void) => {
      after();
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => goTo(currentStep(readProgress())), 420);
    },
    [goTo],
  );

  const doReset = useCallback(() => {
    reset();
    window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
    document.getElementById("start-title")?.focus({ preventScroll: true });
  }, [reset, reduced]);

  const steps: { n: StepId; title: string }[] = [
    { n: 1, title: t("wallet.title") },
    { n: 2, title: t("coins.title") },
    { n: 3, title: t("pay.title") },
  ];
  const count = Number(done[1]) + Number(done[2]) + Number(done[3]);

  return (
    <PublicShell width="landing">
      <Hero
        count={count}
        current={current}
        hydrated={hydrated}
        paid={paid}
        pass={progress.pass}
        started={hydrated && (count > 0 || progress.pass !== null)}
        onGo={() => goTo(current)}
        onReset={() => (progress.pass ? setConfirmReset(true) : doReset())}
      />

      <AlertDialog open={confirmReset} onOpenChange={setConfirmReset}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("hero.restartTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("hero.restartBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("hero.restartCancel")}</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={doReset}>
              {t("hero.restartConfirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <div className="mx-auto mt-20 w-full max-w-landing px-gutter md:mt-28 lg:grid lg:grid-cols-[200px_minmax(0,680px)_200px] lg:justify-center lg:gap-x-12">
        <Rail steps={steps} done={done} hydrated={hydrated} paid={paid} />
        <div className="mx-auto grid w-full max-w-read min-w-0 grid-cols-[minmax(0,1fr)] gap-20 md:gap-28 lg:col-start-2 lg:row-start-1">
          <ShieldExplainer />

          <ol className="grid gap-4" aria-label={t("steps.label")}>
            <StepCard n={1} title={steps[0].title} done={hydrated && done[1]} current={hydrated && current === 1}>
              <WalletStep
                checked={done[1]}
                onCheck={(v) => (v ? advance(() => update({ wallet: true })) : update({ wallet: false, addressOk: false }))}
              />
            </StepCard>
            <StepCard n={2} title={steps[1].title} done={hydrated && done[2]} current={hydrated && current === 2}>
              <CoinsStep
                checked={done[2]}
                onCheck={(v) => (v ? advance(() => update({ coins: true })) : update({ coins: false }))}
                onValidAddress={() => !progress.addressOk && update({ addressOk: true })}
              />
            </StepCard>
            <StepCard n={3} title={steps[2].title} done={paid} current={hydrated && current === 3} foldWhenDone={false}>
              <PayStep progress={progress} update={update} />
            </StepCard>
          </ol>

          <AfterSection paid={paid} />
          <Glossary />

          <p className="-mt-10 mb-16 text-small md:-mt-16 md:mb-24">{t("foot.trademark")}</p>
        </div>
      </div>
    </PublicShell>
  );
}

function Hero({
  count,
  current,
  hydrated,
  paid,
  pass,
  started,
  onGo,
  onReset,
}: {
  count: number;
  current: StepId | 4;
  hydrated: boolean;
  paid: boolean;
  pass: StartProgress["pass"];
  started: boolean;
  onGo: () => void;
  onReset: () => void;
}) {
  const t = useT(start);
  const coin = useRef<CoinHandle | null>(null);
  const paidRef = useRef(paid);

  // Paid: the coin turns face-on and lights (gold here is confirmed money: contract). Scroll no longer drives it.
  useEffect(() => {
    paidRef.current = paid;
    const c = coin.current;
    if (!c) return;
    if (paid) {
      c.setDrive(null);
      if (c.state !== "confirmed") c.setState("confirmed");
    } else if (c.state !== "waiting") c.setState("waiting");
  }, [paid]);

  // Scrolling from the hero toward the explainer turns the waiting coin face-on (its own spring settles it).
  useEffect(() => {
    let raf = 0;
    const drive = () => {
      raf = 0;
      if (paidRef.current) return;
      const p = Math.min(1, Math.max(0, window.scrollY / 380));
      coin.current?.setDrive(p > 0.02 ? { faceOn: p } : null);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(drive);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  const onHandle = useCallback((c: CoinHandle | null) => {
    coin.current = c;
    if (!c) return;
    if (paidRef.current) c.setState("confirmed");
    else if (window.scrollY > 8) c.setDrive({ faceOn: Math.min(1, window.scrollY / 380) });
  }, []);

  const passHref = pass ? `/p/${encodeURIComponent(pass.token)}?from=start` : null;

  return (
    <section aria-labelledby="start-title" className="relative mx-auto grid w-full max-w-pay justify-items-center overflow-x-clip px-gutter pt-10 text-center md:pt-16">
      {/* A soft white glow behind the coin: dark theme only (on light it reads as rings). */}
      <div
        aria-hidden
        className="pointer-events-none absolute top-0 left-1/2 -z-10 hidden h-[420px] w-[min(620px,100vw)] -translate-x-1/2 bg-[radial-gradient(closest-side,rgba(255,255,255,0.07),transparent)] blur-2xl dark:block"
      />
      <ZecCoinLive size={208} onHandle={onHandle} />
      <p className="mt-4 text-label">{t("meta.eyebrow")}</p>
      <h1 id="start-title" tabIndex={-1} className="mt-3 rounded-chip text-display-1 hyphens-auto focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-4">
        {t("hero.title")}
      </h1>
      <p className="mt-4 text-lead">{t("hero.lead")}</p>

      {paid ? (
        <GlassCard variant="strong" className="mt-8 grid w-full max-w-[440px] animate-enter gap-3 p-5 text-left">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <p className="text-h3">{pass?.number ? t("hero.doneTitle", { n: pass.number }) : t("hero.doneTitleNoNumber")}</p>
            <StatusChip kind="pass" status="youreIn" />
          </div>
          <p className="text-small" aria-live="polite">
            {t("hero.doneBody")}
          </p>
          <div className="mt-1 flex flex-wrap gap-2">
            {passHref && (
              <Button asChild size="lg" className="max-sm:w-full">
                <Link href={passHref}>
                  {t("hero.openPass")}
                  <ArrowRight aria-hidden />
                </Link>
              </Button>
            )}
            <Button asChild variant="secondary" size="lg" className="max-sm:flex-1">
              <a href={EXPLORER} target="_blank" rel="noopener noreferrer">
                {t("hero.explorer")}
                <ExternalLink aria-hidden className="size-4 text-ink-3" />
                <span className="sr-only"> ({t("wallet.external")})</span>
              </a>
            </Button>
            <Button asChild variant="secondary" size="lg" className="max-sm:flex-1">
              <a href={BOT_URL} target="_blank" rel="noopener noreferrer">
                {t("hero.bot")}
                <ExternalLink aria-hidden className="size-4 text-ink-3" />
                <span className="sr-only"> ({t("wallet.external")})</span>
              </a>
            </Button>
          </div>
        </GlassCard>
      ) : (
        <div className={cn("mt-8 grid w-full max-w-[360px] gap-3 transition-opacity duration-(--dur-ui)", !hydrated && "opacity-0")}>
          <Meter count={count} />
          <p className="text-small" aria-live="polite">
            {t("hero.progress", { done: count })}
          </p>
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
        {current === 4 || paid ? (
          <Button variant="ghost" size="lg" onClick={onGo}>
            {t("rail.afterPaid")}
            <ArrowDown aria-hidden />
          </Button>
        ) : (
          <Button size="xl" onClick={onGo}>
            {started ? t("hero.resume", { n: current }) : t("hero.begin")}
            <ArrowDown aria-hidden />
          </Button>
        )}
        {started && (
          <Button variant="ghost" size="lg" onClick={onReset}>
            <RotateCcw aria-hidden />
            {t("hero.restart")}
          </Button>
        )}
      </div>
      <p className="mt-4 max-w-[44ch] text-small">{t("hero.saved")}</p>
    </section>
  );
}

function Meter({ count }: { count: number }) {
  return (
    <div className="grid grid-cols-3 gap-1.5" aria-hidden>
      {[0, 1, 2].map((i) => (
        <span key={i} className="h-1 overflow-hidden rounded-full bg-stroke-strong/60">
          <span
            className="block h-full origin-left rounded-full bg-ink transition-transform duration-(--dur-enter) ease-q"
            style={{ transform: `scaleX(${i < count ? 1 : 0})` }}
          />
        </span>
      ))}
    </div>
  );
}

/** Which section the reader is in: the last one to cross a band at 25 to 35% of the viewport height. */
function useSectionInView(): SectionId | null {
  const [active, setActive] = useState<SectionId | null>(null);
  useEffect(() => {
    const els = SECTIONS.map((id) => document.getElementById(id)).filter((e): e is HTMLElement => !!e);
    const io = new IntersectionObserver(
      (entries) => {
        const hit = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (hit) setActive(hit.target.id as SectionId);
      },
      { rootMargin: "-25% 0px -65% 0px" },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, []);
  return active;
}

/**
 * "On this page" (wide screens only): sticky for the whole page, lights the section in view, and shows
 * progress with check marks on the steps that are done.
 */
function Rail({
  steps,
  done,
  hydrated,
  paid,
}: {
  steps: { n: StepId; title: string }[];
  done: Record<StepId, boolean>;
  hydrated: boolean;
  paid: boolean;
}) {
  const t = useT(start);
  const active = useSectionInView();
  const items: { id: SectionId; label: string; step?: StepId }[] = [
    { id: "shielded", label: t("rail.explainer") },
    ...steps.map((s) => ({ id: `step-${s.n}` as SectionId, label: s.title, step: s.n })),
    { id: "after", label: paid ? t("rail.afterPaid") : t("rail.after") },
    { id: "glossary", label: t("rail.glossary") },
  ];

  return (
    <nav aria-label={t("rail.title")} className="hidden lg:col-start-1 lg:row-start-1 lg:block">
      <div className="sticky top-28">
        <p className="px-2 text-label">{t("rail.title")}</p>
        <ol className="mt-3 grid gap-0.5">
          {items.map((it) => {
            const isActive = active === it.id;
            const isDone = !!it.step && hydrated && done[it.step];
            return (
              <li key={it.id}>
                <a
                  href={`#${it.id}`}
                  aria-current={isActive ? "location" : undefined}
                  className={cn(
                    "flex min-h-9 items-start gap-2.5 rounded-control px-2 py-2 text-small transition-colors duration-(--dur-ui) hover:bg-glass-strong hover:text-ink",
                    isActive ? "bg-glass-strong text-ink" : "text-ink-2",
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "mt-px grid size-5 shrink-0 place-items-center rounded-full text-label tabular-nums",
                      it.step && (isDone ? "bg-ink text-ink-inverse" : "border border-stroke-strong text-ink-2"),
                    )}
                  >
                    {it.step ? isDone ? <Check className="size-3" strokeWidth={3} /> : it.step : <span className="size-1 rounded-full bg-current" />}
                  </span>
                  <span className="min-w-0">
                    {it.label}
                    {isDone && <span className="sr-only"> ({t("step.done")})</span>}
                  </span>
                </a>
              </li>
            );
          })}
        </ol>
      </div>
    </nav>
  );
}
