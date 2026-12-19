"use client";

// /styleguide/flow/kit/live: WatchLine, ConfirmRing, DigitRoll, RelativeClock and TxidChip (flow spec §1.3,
// §1.4, §3.5, D5; job F3). Every section but the first uses sample data and calls no API. The first one is
// a WatchLine on the live network: it polls /api/health the way the pass page will, and a log built from
// the browser's own resource timing shows each request, so the 15 s cadence and the pauses can be checked.
// ?rm=1 forces reduced motion (PreviewFrame: MotionConfig "always", data-rm on <html> and the reduced-motion
// CSS); ?lang=ru|kk switches the words.

import { Suspense, useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Plus, RotateCcw, SkipForward } from "lucide-react";
import { NAV_BACK } from "@/components/flow/page-transition";
import { AmountHero } from "@/components/primitives/amount-hero";
import { ConfirmRing, useConfirmLabel } from "@/components/primitives/confirm-ring";
import { DigitRoll } from "@/components/primitives/digit-roll";
import { RelativeClock } from "@/components/primitives/relative-clock";
import { TxidChip } from "@/components/primitives/txid-chip";
import { WatchLine, type WatchState } from "@/components/primitives/watch-line";
import { PreviewFrame, usePreview } from "@/components/preview/preview-frame";
import { PublicShell } from "@/components/shell/public-shell";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { clockSpan, clockTickMs, TZ } from "@/lib/flow/time";
import { groupDigits } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { live } from "@/lib/i18n/flow/live";
import { cn } from "@/lib/utils";

/** The spec's sample height (§1.4) and the live testnet payout of Kepil deal №1 (README §6, docs/verify.md). */
const SAMPLE_HEIGHT = 4_762_994;
const PAYOUT_TXID = "e06a17d994250c6aed7d88694ef6a1628a8dd0cba65078877002fa1bb0481483";
/** Demo mode's in-memory wallet names its transactions "sim-" + 32 hex (packages/core/src/mem-zecd.ts). */
const SIM_TXID = "sim-4f1c9a2be07d5e63a8b1c0d9f27e6a45";
/** Re-quotes the price of one practice pass could get, one after another. */
const QUOTES = ["0.00641309", "0.00641877", "0.00639450", "0.00639452"];
/** The frozen clock of the fixture rows: 19 Dec 2026, 20:00 in Almaty. */
const FROZEN_NOW = Date.parse("2026-12-19T15:00:00Z");
const iso = (ms: number) => new Date(ms).toISOString();

type Theme = "dark" | "light";

export default function LiveKitPage() {
  return (
    <PublicShell width="landing" nav>
      <Suspense fallback={null}>
        <Frame />
      </Suspense>
    </PublicShell>
  );
}

/** The preview frame: ?rm=1 (reduced motion everywhere, CSS too), noindex and the preview label. No `now`:
 *  the clock rows bring their own frozen time, and the live section runs on the wall clock. */
function Frame() {
  const query = useSearchParams();
  return (
    <PreviewFrame area="kit" fixture="live" query={query}>
      <LiveKit />
    </PreviewFrame>
  );
}

function LiveKit() {
  const t = useT(live);
  const rm = usePreview()?.rm ?? false;

  return (
    <div className="mx-auto grid w-full max-w-landing min-w-0 grid-cols-1 gap-16 px-4 pt-12 pb-24 sm:px-6">
      <header className="grid max-w-[44rem] gap-3">
        <p className="text-label">{t("kit.eyebrow")}</p>
        <h1 className="text-h1">{t("kit.title")}</h1>
        <p className="prose-width text-lead">{t("kit.lead")}</p>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <Link
            href="/styleguide/flow"
            transitionTypes={NAV_BACK}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-chip text-small underline decoration-stroke-strong underline-offset-4 hover:text-ink sm:min-h-0"
          >
            <ArrowLeft aria-hidden className="size-3.5" />
            {t("kit.back")}
          </Link>
          <span className="text-label" data-rm={rm ? "1" : "0"}>
            {t(rm ? "kit.motion.reduced" : "kit.motion.full")}
          </span>
        </p>
      </header>
      <LiveSection />
      <StatesSection />
      <DigitsSection />
      <RingSection />
      <ClockSection />
      <TxidSection />
    </div>
  );
}

// ---------- 1. the live line and its request log

type LogEntry = { at: number; kind: "request" | "hidden" | "visible" };

/** Every /api/health request this page made (resource timing, buffered) and every visibility change. */
function useHealthLog() {
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const add = (more: LogEntry[]) => setEntries((prev) => [...prev, ...more].sort((a, b) => a.at - b.at));
    let obs: PerformanceObserver | null = null;
    try {
      obs = new PerformanceObserver((list) => {
        const found = list
          .getEntries()
          .filter((e) => new URL(e.name, location.href).pathname === "/api/health")
          .map((e): LogEntry => ({ at: Math.round(performance.timeOrigin + e.startTime), kind: "request" }));
        if (found.length) add(found);
      });
      obs.observe({ type: "resource", buffered: true });
    } catch {
      obs = null;
    }
    const onVisibility = () => {
      setHidden(document.hidden);
      add([{ at: Date.now(), kind: document.hidden ? "hidden" : "visible" }]);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      obs?.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);
  return { entries, hidden };
}

/** Each request with the time since the request before it. */
function withGaps(entries: LogEntry[]): (LogEntry & { gap: number | null })[] {
  const out: (LogEntry & { gap: number | null })[] = [];
  let last: number | null = null;
  for (const e of entries) {
    out.push({ ...e, gap: e.kind === "request" && last !== null ? e.at - last : null });
    if (e.kind === "request") last = e.at;
  }
  return out;
}

let secondsFmt: Intl.DateTimeFormat | null = null;
/** "21:04:15" in Almaty. */
function clockSeconds(ms: number) {
  secondsFmt ??= new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
  return secondsFmt.format(new Date(ms));
}

function LiveSection() {
  const t = useT(live);
  const [state, setState] = useState<WatchState>("waiting");
  const { entries, hidden } = useHealthLog();
  const requests = entries.filter((e) => e.kind === "request");
  // The gap since the previous request, so the 15 s cadence reads at a glance; the last 8 lines show.
  const shown = withGaps(entries).slice(-8);
  const polling = state === "seen" ? "kit.live.polling.seen" : hidden ? "kit.live.polling.hidden" : "kit.live.polling.on";

  return (
    <section id="live" aria-labelledby="live-h" className="grid min-w-0 grid-cols-1 scroll-mt-24 gap-6 border-t border-stroke pt-12 lg:grid-cols-12">
      <header className="grid content-start gap-2 lg:col-span-4">
        <code className="font-mono text-label">WatchLine</code>
        <h2 id="live-h" className="text-h2">
          {t("kit.live.title")}
        </h2>
        <p className="prose-width text-small">{t("kit.live.note")}</p>
      </header>
      <div className="grid min-w-0 content-start gap-5 lg:col-span-8">
        <ToggleGroup
          type="single"
          value={state}
          onValueChange={(v) => v && setState(v as WatchState)}
          aria-label={t("kit.live.stateLabel")}
          className="w-fit max-w-full"
        >
          {(["waiting", "seen", "offline"] as const).map((s) => (
            <ToggleGroupItem key={s} value={s} className="min-h-11">
              {t(`kit.live.state.${s}`)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <div className="surface grid gap-3 rounded-card p-5 sm:p-6">
          <WatchLine state={state} height={null} confirmations={{ have: 0, need: 1 }} />
          <p className="text-label" data-testid="polling">
            {t(polling)}
          </p>
        </div>
        <div className="grid gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h3 className="text-h3">{t("kit.live.logTitle")}</h3>
            <span className="text-label tabular-nums" data-testid="health-count">
              {t(requests.length === 1 ? "kit.live.count.one" : "kit.live.count.many", { n: requests.length })}
            </span>
          </div>
          {shown.length === 0 ? (
            <p className="text-small">{t("kit.live.logEmpty")}</p>
          ) : (
            <ol className="surface grid rounded-card px-4 py-1" data-testid="health-log">
              {shown.map((e, i) => (
                <li key={`${e.kind}:${e.at}:${i}`} className={cn("flex items-baseline gap-3 py-2 text-small", i > 0 && "border-t border-stroke")}>
                  <span className="text-ink tabular-nums">{clockSeconds(e.at)}</span>
                  <span className={cn("min-w-0 flex-1", e.kind === "request" ? "font-mono text-label text-ink-2" : "text-ink")}>
                    {e.kind === "request" ? t("kit.live.logRequest") : t(e.kind === "hidden" ? "kit.live.logHidden" : "kit.live.logVisible")}
                  </span>
                  {e.gap !== null && <span className="text-label tabular-nums">+{clockSpan(Math.round(e.gap / 1000), t.lang)}</span>}
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </section>
  );
}

// ---------- 2. every state, dark and light

function StatesSection() {
  const t = useT(live);
  const [height, setHeight] = useState(SAMPLE_HEIGHT);
  return (
    <KitSection
      id="states"
      code="WatchLine"
      title={t("kit.states.title")}
      note={t("kit.states.note")}
      action={
        <Button type="button" variant="secondary" onClick={() => setHeight((h) => h + 1)}>
          <SkipForward aria-hidden />
          {t("kit.states.next")}
        </Button>
      }
    >
      {() => (
        <Rows>
          <Row caption={t("kit.states.waiting")}>
            <WatchLine state="waiting" height={height} poll={false} />
          </Row>
          <Row caption={t("kit.states.noHeight")}>
            <WatchLine state="waiting" height={null} poll={false} />
          </Row>
          <Row caption={t("kit.states.seenPass")}>
            <WatchLine state="seen" height={height} confirmations={{ have: 0, need: 1 }} poll={false} />
          </Row>
          <Row caption={t("kit.states.seenDeal")}>
            <WatchLine state="seen" height={height} confirmations={{ have: 1, need: 3 }} poll={false} />
          </Row>
          <Row caption={t("kit.states.offline")}>
            <WatchLine state="offline" height={height} poll={false} />
          </Row>
        </Rows>
      )}
    </KitSection>
  );
}

// ---------- 3. DigitRoll

function DigitsSection() {
  const t = useT(live);
  const [height, setHeight] = useState(SAMPLE_HEIGHT);
  const [q, setQ] = useState(0);
  const quote = QUOTES[q % QUOTES.length];
  return (
    <KitSection
      id="digits"
      code="DigitRoll"
      title={t("kit.digits.title")}
      note={t("kit.digits.note")}
      action={
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={() => setHeight((h) => h + 1)}>
            <SkipForward aria-hidden />
            {t("kit.digits.next")}
          </Button>
          <Button type="button" variant="secondary" onClick={() => setHeight((h) => h + 10)}>
            {t("kit.digits.jump")}
          </Button>
          <Button type="button" variant="secondary" onClick={() => setQ((n) => n + 1)}>
            <RotateCcw aria-hidden />
            {t("kit.digits.requote")}
          </Button>
        </div>
      }
    >
      {() => (
        <div className="grid gap-6">
          <div className="grid gap-1.5">
            <p className="text-label">{t("kit.digits.height")}</p>
            <p className="text-h1 text-ink" data-testid="height-roll">
              <DigitRoll text={groupDigits(String(height))} />
            </p>
          </div>
          <AmountHero label={t("kit.digits.quote")} zec={quote} exact renderDigits={(text) => <DigitRoll text={text} />} />
        </div>
      )}
    </KitSection>
  );
}

// ---------- 4. ConfirmRing

function RingSection() {
  const t = useT(live);
  const labelOf = useConfirmLabel();
  const [have, setHave] = useState(0);
  const channel = Math.min(3, have);
  const payout = Math.min(10, have);
  const rings = (h: number, n: number) => (
    <span className="flex items-center gap-3">
      <ConfirmRing have={h} need={n} size={20} />
      <ConfirmRing have={h} need={n} size={28} />
      <span className="text-small tabular-nums">{labelOf(h, n)}</span>
    </span>
  );
  return (
    <KitSection
      id="ring"
      code="ConfirmRing"
      title={t("kit.ring.title")}
      note={t("kit.ring.note")}
      action={
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={() => setHave((n) => Math.min(10, n + 1))} disabled={have >= 10}>
            <Plus aria-hidden />
            {t("kit.ring.add")}
          </Button>
          <Button type="button" variant="ghost" onClick={() => setHave(0)}>
            <RotateCcw aria-hidden />
            {t("kit.ring.reset")}
          </Button>
        </div>
      }
    >
      {() => (
        <Rows>
          <Row caption={t("kit.ring.pass")}>
            <span className="grid gap-3">
              {rings(0, 1)}
              {rings(1, 1)}
            </span>
          </Row>
          <Row caption={t("kit.ring.channel")}>{rings(channel, 3)}</Row>
          <Row caption={t("kit.ring.payout")}>{rings(payout, 10)}</Row>
        </Rows>
      )}
    </KitSection>
  );
}

// ---------- 5. RelativeClock

/** When this page's script ran in the browser; null on the server, so nothing live renders there. */
const OPENED = typeof window === "undefined" ? 0 : Date.now();
const noSubscribe = () => () => {};

// One shared 1 s clock for the cadence captions (the clocks themselves don't use it).
let captionMs = 0;
let captionTimer: ReturnType<typeof setInterval> | null = null;
const captionListeners = new Set<() => void>();
function subscribeCaption(cb: () => void) {
  captionListeners.add(cb);
  if (!captionTimer) {
    captionMs = Date.now();
    captionTimer = setInterval(() => {
      captionMs = Date.now();
      captionListeners.forEach((l) => l());
    }, 1000);
  }
  return () => {
    captionListeners.delete(cb);
    if (!captionListeners.size && captionTimer) {
      clearInterval(captionTimer);
      captionTimer = null;
    }
  };
}

/** "re-renders every second" or "every minute", for the cadence a live clock to `to` has right now. */
function Cadence({ to }: { to: number }) {
  const t = useT(live);
  const tick = useSyncExternalStore(
    subscribeCaption,
    () => clockTickMs(to, captionMs || Date.now()),
    () => null,
  );
  if (tick === null) return null;
  return <>{t(tick === 1000 ? "kit.clock.tickSecond" : "kit.clock.tickMinute")}</>;
}

function ClockSection() {
  const t = useT(live);
  const opened = useSyncExternalStore(noSubscribe, () => OPENED, () => null);
  const liveRows = opened
    ? ([
        ["kit.clock.soon", opened + 50_000],
        ["kit.clock.later", opened + (14 * 60 + 30) * 1000],
        ["kit.clock.past", opened - (3 * 60 + 5) * 1000],
      ] as const)
    : [];
  const frozenRows = [
    ["kit.clock.days", FROZEN_NOW + (86_400 + 23 * 3600) * 1000],
    ["kit.clock.later", FROZEN_NOW + 14 * 60_000],
    ["kit.clock.seconds", FROZEN_NOW + 40_000],
    ["kit.clock.past", FROZEN_NOW - 180_000],
  ] as const;
  return (
    <KitSection id="clock" code="RelativeClock" title={t("kit.clock.title")} note={t("kit.clock.note")}>
      {() => (
        <div className="grid gap-5">
          <div className="grid gap-2">
            <p className="text-label">{t("kit.clock.live")}</p>
            <Rows>
              {liveRows.map(([key, to]) => (
                <Row key={key} caption={t(key)}>
                  <span className="grid gap-0.5">
                    <RelativeClock to={iso(to)} className="text-body text-ink" />
                    <span className="text-label">
                      <Cadence to={to} />
                    </span>
                  </span>
                </Row>
              ))}
            </Rows>
          </div>
          <div className="grid gap-2">
            <p className="text-label">{t("kit.clock.frozen")}</p>
            <Rows>
              {frozenRows.map(([key, to]) => (
                <Row key={key} caption={t(key)}>
                  <span className="grid gap-0.5">
                    <RelativeClock to={iso(to)} now={FROZEN_NOW} className="text-body text-ink" />
                    <span className="text-label">{t("kit.clock.frozenTick")}</span>
                  </span>
                </Row>
              ))}
            </Rows>
          </div>
        </div>
      )}
    </KitSection>
  );
}

// ---------- 6. TxidChip

function TxidSection() {
  const t = useT(live);
  return (
    <KitSection id="txid" code="TxidChip" title={t("kit.txid.title")} note={t("kit.txid.note")}>
      {() => (
        <div className="grid gap-6">
          <div className="grid gap-2">
            <p className="text-label">{t("kit.txid.real")}</p>
            <TxidChip txid={PAYOUT_TXID} network="testnet" />
          </div>
          <div className="grid gap-2">
            <p className="text-label">{t("kit.txid.simulated")}</p>
            <TxidChip txid={SIM_TXID} network="testnet" />
          </div>
        </div>
      )}
    </KitSection>
  );
}

// ---------- layout

/** A section: title and note on the left (desktop), the same content on a dark and a light panel. */
function KitSection({
  id,
  code,
  title,
  note,
  action,
  children,
}: {
  id: string;
  code: string;
  title: string;
  note: string;
  action?: React.ReactNode;
  children: (theme: Theme) => React.ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="grid min-w-0 grid-cols-1 scroll-mt-24 gap-6 border-t border-stroke pt-12 lg:grid-cols-12">
      <header className="grid content-start gap-2 lg:col-span-4">
        <code className="font-mono text-label">{code}</code>
        <h2 id={`${id}-h`} className="text-h2">
          {title}
        </h2>
        <p className="prose-width text-small">{note}</p>
        {action && <div className="mt-2">{action}</div>}
      </header>
      <div className="grid min-w-0 gap-4 md:grid-cols-2 lg:col-span-8">
        <ThemePanel theme="dark">{children("dark")}</ThemePanel>
        <ThemePanel theme="light">{children("light")}</ThemePanel>
      </div>
    </section>
  );
}

/** The tokens are CSS variables set by `.dark` and `.light`, so a panel renders in its theme on either page theme. */
function ThemePanel({ theme, children }: { theme: Theme; children: React.ReactNode }) {
  const t = useT(live);
  return (
    <div data-theme-panel={theme} className={cn(theme, "@container grid min-w-0 content-start gap-4 rounded-card border border-stroke bg-bg-2 p-4 text-ink sm:p-5")}>
      <p className="text-label">{t(theme === "dark" ? "kit.dark" : "kit.light")}</p>
      {children}
    </div>
  );
}

function Rows({ children }: { children: React.ReactNode }) {
  return <ul className="grid gap-4">{children}</ul>;
}

function Row({ caption, children }: { caption: string; children: React.ReactNode }) {
  return (
    <li className="grid min-w-0 gap-1.5">
      <span className="text-label">{caption}</span>
      <div className="min-w-0">{children}</div>
    </li>
  );
}
