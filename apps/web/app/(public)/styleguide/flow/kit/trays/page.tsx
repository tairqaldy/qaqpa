"use client";

// /styleguide/flow/kit/trays (job F4, .loop/web/flow-spec.md §1.4, §1.3 `tray`, §3.15, §4.13): Tray,
// StatefulButton, EmptyState, Delayed and WhoSees on the dark and the light theme. All copy comes from
// lib/i18n/flow/trays.ts (and content.ts for the parties), so ?lang=ru and ?lang=kk read fully translated.
// No API is called. For screenshots, ?open=tray | pass | after | deal opens that tray on load.

import { Suspense, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertCircle, ArrowLeft, ArrowUpRight, Check, Lock, PanelBottom, RefreshCw } from "lucide-react";
import { BOT_URL } from "@/components/content/links";
import { NAV_BACK, NAV_FORWARD } from "@/components/flow/page-transition";
import { Delayed } from "@/components/primitives/delayed";
import { EmptyState } from "@/components/primitives/empty-state";
import { StatefulButton } from "@/components/primitives/stateful-button";
import { Tray } from "@/components/primitives/tray";
import { WhoSees } from "@/components/primitives/who-sees";
import { PreviewFrame } from "@/components/preview/preview-frame";
import { PublicShell } from "@/components/shell/public-shell";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useT } from "@/lib/i18n";
import { trays } from "@/lib/i18n/flow/trays";
import { cn } from "@/lib/utils";

type Theme = "dark" | "light";
type OpenParam = "" | "tray" | "pass" | "after" | "deal";

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** ?open= read after hydration (the server and the first client render see ""). */
function useOpenParam(): OpenParam {
  const v = useSyncExternalStore(
    () => () => {},
    () => new URLSearchParams(window.location.search).get("open") ?? "",
    () => "",
  );
  return v === "tray" || v === "pass" || v === "after" || v === "deal" ? v : "";
}

export default function TraysKitPage() {
  return (
    <PublicShell width="landing" nav>
      <Suspense fallback={null}>
        <Frame />
      </Suspense>
    </PublicShell>
  );
}

/** The preview frame: ?rm=1 (reduced motion everywhere, CSS too), noindex and the preview label. */
function Frame() {
  const query = useSearchParams();
  return (
    <PreviewFrame area="kit" fixture="trays" query={query}>
      <TraysKit />
    </PreviewFrame>
  );
}

function TraysKit() {
  const t = useT(trays);
  const open = useOpenParam();

  return (
    <div className="mx-auto grid w-full max-w-landing min-w-0 grid-cols-1 gap-16 px-4 pt-12 pb-24 sm:px-6">
      <header className="grid max-w-[44rem] gap-3">
        <p className="text-label">{t("kit.eyebrow")}</p>
        <h1 className="text-h1">{t("kit.title")}</h1>
        <p className="prose-width text-lead">{t("kit.lead")}</p>
        <p>
          <Link
            href="/styleguide/flow"
            transitionTypes={NAV_BACK}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-chip text-small underline decoration-stroke-strong underline-offset-4 hover:text-ink sm:min-h-0"
          >
            <ArrowLeft aria-hidden className="size-3.5" />
            {t("kit.back")}
          </Link>
        </p>
      </header>

      <section id="tray" aria-labelledby="tray-h" className="grid min-w-0 scroll-mt-24 gap-6 border-t border-stroke pt-12 lg:grid-cols-12">
        <SectionHead id="tray" title={t("kit.tray.title")} note={t("kit.tray.note")} />
        <div className="surface grid min-w-0 content-start justify-items-start gap-4 p-5 lg:col-span-8">
          <SampleTray key={open} defaultOpen={open === "tray"} />
        </div>
      </section>

      <KitSection id="button" title={t("kit.button.title")} note={t("kit.button.note")}>
        {() => <ButtonDemo />}
      </KitSection>

      <KitSection id="empty" title={t("kit.empty.title")} note={t("kit.empty.note")}>
        {() => (
          <EmptyState
            icon={Lock}
            level={3}
            title={t("kit.empty.sampleTitle")}
            body={t("kit.empty.sampleBody")}
            action={
              <Button asChild>
                <a href={BOT_URL} target="_blank" rel="noopener noreferrer">
                  {t("kit.empty.openBot")}
                  <ArrowUpRight aria-hidden />
                </a>
              </Button>
            }
            secondary={
              <Button asChild variant="secondary">
                <Link href="/how-it-works#kepil" transitionTypes={NAV_FORWARD}>
                  {t("kit.empty.howKepil")}
                </Link>
              </Button>
            }
          />
        )}
      </KitSection>

      <DelayedSection />

      <KitSection id="who" title={t("kit.who.title")} note={t("kit.who.note")}>
        {(theme) => (
          <ul className="grid gap-5">
            <WhoRow caption={t("kit.who.pass")}>
              <WhoSees key={`pass-${open}`} kind="pass" defaultOpen={theme === "dark" && open === "pass"} />
            </WhoRow>
            <WhoRow caption={t("kit.who.passAfter")}>
              <WhoSees key={`after-${open}`} kind="pass" after defaultOpen={theme === "dark" && open === "after"} />
            </WhoRow>
            <WhoRow caption={t("kit.who.deal")}>
              <WhoSees key={`deal-${open}`} kind="deal" defaultOpen={theme === "dark" && open === "deal"} />
            </WhoRow>
          </ul>
        )}
      </KitSection>
    </div>
  );
}

/** The sample tray: its own words about what it does, and one button to close it. */
function SampleTray({ defaultOpen }: { defaultOpen: boolean }) {
  const t = useT(trays);
  const [open, setOpen] = useState(defaultOpen);
  return (
    <>
      <Button variant="secondary" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
        <PanelBottom aria-hidden />
        {t("kit.tray.open")}
      </Button>
      <Tray
        open={open}
        onOpenChange={setOpen}
        title={t("kit.tray.sampleTitle")}
        footer={
          <Button variant="secondary" onClick={() => setOpen(false)}>
            {t("kit.tray.sampleAction")}
          </Button>
        }
      >
        <div className="grid gap-3 text-body text-ink-2">
          <p>{t("kit.tray.sampleBody")}</p>
          <p>{t("kit.tray.sampleBody2")}</p>
        </div>
      </Tray>
    </>
  );
}

/** A StatefulButton that succeeds and one that fails, with the measured width of the first. */
function ButtonDemo() {
  const t = useT(trays);
  const [failed, setFailed] = useState(false);
  const [width, setWidth] = useState<number | null>(null);
  const observer = useRef<ResizeObserver | null>(null);

  const measure = (el: HTMLSpanElement | null) => {
    observer.current?.disconnect();
    observer.current = null;
    const btn = el?.querySelector("button");
    if (!btn) return;
    const ro = new ResizeObserver(() => setWidth(Math.round(btn.getBoundingClientRect().width)));
    ro.observe(btn);
    observer.current = ro;
  };

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <span ref={measure} className="inline-flex">
          <StatefulButton
            icon={<RefreshCw aria-hidden />}
            label={t("kit.button.label")}
            doneLabel={t("kit.button.done")}
            onAction={() => wait(900)}
          />
        </span>
        <StatefulButton
          variant="secondary"
          label={t("kit.button.failLabel")}
          doneLabel={t("kit.button.failDone")}
          onAction={async () => {
            setFailed(false);
            await wait(700);
            throw new Error("offline");
          }}
          onError={() => setFailed(true)}
        />
      </div>
      {failed && (
        <p role="alert" className="flex items-start gap-2 text-small text-danger">
          <AlertCircle aria-hidden className="mt-0.5 size-4 shrink-0" />
          {t("kit.button.failError")}
        </p>
      )}
      <p className="text-small tabular-nums">{width === null ? "\u00a0" : t("kit.button.width", { w: width })}</p>
    </div>
  );
}

type Run = { started: number; answered: number | null; shown: number | null; hidden: number | null };

/** Delayed: one loading state drives both panels; the readout times the dark panel's skeleton. */
function DelayedSection() {
  const t = useT(trays);
  const [loading, setLoading] = useState(false);
  const [held, setHeld] = useState(false);
  const [run, setRun] = useState<Run | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const start = (ms: number | null) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const started = performance.now();
    setRun({ started, answered: null, shown: null, hidden: null });
    setLoading(true);
    setHeld(ms === null);
    if (ms !== null) {
      timer.current = setTimeout(() => {
        timer.current = null;
        setLoading(false);
        setRun((r) => (r ? { ...r, answered: performance.now() } : r));
      }, ms);
    }
  };
  const stop = () => {
    setLoading(false);
    setHeld(false);
    setRun((r) => (r ? { ...r, answered: performance.now() } : r));
  };

  const onSkeleton = (visible: boolean, at: number) =>
    setRun((r) => (r ? (visible ? { ...r, shown: at } : { ...r, hidden: at }) : r));

  let readout = "\u00a0";
  if (run) {
    const ms = (a: number) => Math.round(a - run.started);
    if (run.shown !== null && run.hidden !== null) readout = t("kit.delayed.shown", { from: ms(run.shown), for: Math.round(run.hidden - run.shown) });
    else if (run.answered !== null && run.shown === null) readout = t("kit.delayed.skipped", { ms: ms(run.answered) });
    else readout = t("kit.delayed.waiting");
  }

  return (
    <KitSection
      id="delayed"
      title={t("kit.delayed.title")}
      note={t("kit.delayed.note")}
      action={
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" onClick={() => start(150)}>
            {t("kit.delayed.fast")}
          </Button>
          <Button variant="secondary" onClick={() => start(900)}>
            {t("kit.delayed.slow")}
          </Button>
          <Button variant="secondary" aria-pressed={held} onClick={() => (held ? stop() : start(null))} className="aria-pressed:border-stroke-strong aria-pressed:text-ink">
            <span aria-hidden className={cn("grid size-4 place-items-center rounded-[4px] border border-stroke-strong", held && "bg-ink text-ink-inverse")}>
              {held && <Check className="size-3" strokeWidth={3} />}
            </span>
            {t("kit.delayed.hold")}
          </Button>
          <p aria-live="polite" className="w-full text-small tabular-nums">
            {readout}
          </p>
        </div>
      }
    >
      {(theme) => (
        <Delayed
          show={loading}
          onSkeletonChange={theme === "dark" ? onSkeleton : undefined}
          className="min-h-[132px]"
          ready={
            <div className="surface grid min-h-[132px] content-center gap-2 p-5">
              <p className="text-label">{t("kit.delayed.title")}</p>
              <p className="flex items-center gap-2 text-h3 text-ink">
                {run ? <Check aria-hidden className="size-4" /> : null}
                {run ? t("kit.delayed.loaded") : t("kit.delayed.idle")}
              </p>
            </div>
          }
        >
          <div className="surface grid min-h-[132px] content-center gap-3 p-5" aria-hidden>
            {/* surface-3: the Skeleton's own glass-strong fill doesn't show on a light solid card */}
            <Skeleton className="h-3 w-20 rounded-chip bg-surface-3" />
            <Skeleton className="h-7 w-3/5 bg-surface-3" />
            <Skeleton className="h-4 w-4/5 rounded-chip bg-surface-3" />
          </div>
        </Delayed>
      )}
    </KitSection>
  );
}

function WhoRow({ caption, children }: { caption: string; children: ReactNode }) {
  return (
    <li className="grid justify-items-start gap-2">
      <p className="text-label">{caption}</p>
      {children}
    </li>
  );
}

function SectionHead({ id, title, note, action }: { id: string; title: string; note: string; action?: ReactNode }) {
  return (
    <header className="grid content-start gap-2 lg:col-span-4">
      <h2 id={`${id}-h`} className="text-h2">
        {title}
      </h2>
      <p className="prose-width text-small">{note}</p>
      {action && <div className="mt-2">{action}</div>}
    </header>
  );
}

/** A section: title and note on the left (desktop), the same content on a dark and a light panel. */
function KitSection({
  id,
  title,
  note,
  action,
  children,
}: {
  id: string;
  title: string;
  note: string;
  action?: ReactNode;
  children: (theme: Theme) => ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="grid min-w-0 scroll-mt-24 gap-6 border-t border-stroke pt-12 lg:grid-cols-12">
      <SectionHead id={id} title={title} note={note} action={action} />
      <div className="grid min-w-0 gap-4 md:grid-cols-2 lg:col-span-8">
        <ThemePanel theme="dark">{children("dark")}</ThemePanel>
        <ThemePanel theme="light">{children("light")}</ThemePanel>
      </div>
    </section>
  );
}

/** `.dark` / `.light` set the tokens (app/globals.css), so each panel renders in its theme whatever the page's. */
function ThemePanel({ theme, children }: { theme: Theme; children: ReactNode }) {
  const t = useT(trays);
  return (
    <div data-theme-panel={theme} className={cn(theme, "@container grid min-w-0 content-start gap-4 rounded-card border border-stroke bg-bg-2 p-4 text-ink sm:p-5")}>
      <p className="text-label">{t(theme === "dark" ? "kit.dark" : "kit.light")}</p>
      {children}
    </div>
  );
}
