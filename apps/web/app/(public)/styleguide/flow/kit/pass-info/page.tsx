"use client";

// /styleguide/flow/kit/pass-info (job P4, .loop/web/flow-spec.md §3.12–§3.14): the payments receipt, the pass facts
// and the renew tray, plus the §3.13 lines. Payments and facts sit on a dark and a light panel; the tray opens in
// the page theme (it is a portal). Sample data and a frozen clock; no API is called and there is no coin canvas.
// Query (read by PreviewFrame): ?lang=ru|kk switches every word (lib/i18n/flow/pass-info.ts, pass-pay.ts,
// pass-status.ts, live.ts); ?rm=1 forces reduced motion; ?tray=open (tray open, quote in), ?tray=loading (the
// quote never comes: the skeleton holds), ?tray=seen (a payment at 0 confirmations), ?tray=play (the whole renewal).

import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Play, RotateCcw } from "lucide-react";
import { MemberCard } from "@/components/pass/parts/member-card";
import { PassFacts } from "@/components/pass/parts/pass-facts";
import { LateRateNote, Payments } from "@/components/pass/parts/payments";
import { RenewTray } from "@/components/pass/parts/renew-tray";
import { zatToZecString } from "@/components/primitives/pay-panel";
import { PreviewFrame, useNow, usePreview } from "@/components/preview/preview-frame";
import { PublicShell } from "@/components/shell/public-shell";
import { Button } from "@/components/ui/button";
import type { PassDTO, PaymentDTO, PlanDTO, QuoteDTO } from "@/lib/dto";
import { useT } from "@/lib/i18n";
import { passInfo } from "@/lib/i18n/flow/pass-info";
import { cn } from "@/lib/utils";

/** 19 Dec 2026, 20:00 in Almaty: the frozen clock of everything here. */
const FROZEN_NOW = Date.parse("2026-12-19T15:00:00Z");
const DAY_MS = 86_400_000;
const HOLD_MS = (29 * 60 + 41) * 1000;
/** 110 characters: the length of the Orchard-only unified addresses the server makes for passes. Made up. */
const ADDRESS =
  "utest10fkr4nlej277252l3pyksm7ddduxfp5cxt46pzhv8dpavrd5jtvvaw02z72wjxasjheek70w2j4evlvqtl4y0mk7p2qm6rvwx904uacm";
const MEMO = "UGFzcyAxMDQy";
/** One 30-day period of the monthly plan, in zatoshi (2 000 ₸ at the sample rate). */
const PERIOD_ZAT = BigInt(632_766);
const HEIGHT = 4_762_994;
/** Timings of the kit's pretend server. */
const FIRST_QUOTE_MS = 900;
const REQUOTE_MS = 700;
const PLAY = { seen: 3500, renewed: 6000 } as const;

const iso = (ms: number) => new Date(ms).toISOString();

function quoteFor(periods: number): QuoteDTO {
  const zat = PERIOD_ZAT * BigInt(periods);
  const zec = zatToZecString(zat);
  return {
    zat: zat.toString(),
    zec,
    kzt: `${2000 * periods}.00`,
    periods,
    uri: `zcash:${ADDRESS}?amount=${zec}&memo=${MEMO}`,
    expiresAt: iso(FROZEN_NOW + HOLD_MS),
  };
}

function monthlyPlan(title: string): PlanDTO {
  return { slug: "insider", title, price: { tiyn: "200000", kzt: "2000.00" }, periodDays: 30, graceDays: 2, maxPeriods: 12, joinUrl: null };
}

function practicePlan(title: string): PlanDTO {
  return { slug: "practice", title, price: { tiyn: "10000", kzt: "100.00" }, periodDays: 1, graceDays: 0, maxPeriods: 1, joinUrl: null };
}

/** A pass renewed once (the second payment was a little over the price) with a third payment on its way. */
const RENEWED_PAYMENTS: PaymentDTO[] = [
  { at: "2026-11-19T11:31:00Z", zec: "0.00641309", kzt: "2000.00", confirmations: 6, simulated: false },
  { at: "2026-12-18T11:05:00Z", zec: "0.0066", kzt: "2058.12", confirmations: 3, simulated: false, transparent: true },
  { at: iso(FROZEN_NOW - 40_000), zec: "0.00632766", kzt: "1999.98", confirmations: 0, simulated: false },
];
/** Demo mode: one simulated payment, confirmed. */
const DEMO_PAYMENTS: PaymentDTO[] = [{ at: "2026-12-19T14:40:00Z", zec: "0.00031638", kzt: "100.00", confirmations: 1, simulated: true }];
/** The renewal payment the tray sees. */
const SEEN_PAYMENT = { at: iso(FROZEN_NOW - 40_000), zec: quoteFor(1).zec };

function activePass(title: string): PassDTO {
  return {
    testnet: true,
    demo: false,
    number: 1042,
    status: "active",
    plan: monthlyPlan(title),
    lifetime: false,
    expiresAt: "2027-01-18T11:31:00Z",
    address: ADDRESS,
    quote: quoteFor(1),
    remaining: null,
    payments: RENEWED_PAYMENTS.slice(0, 2),
    telegramUrl: "https://t.me/atd_zcash_bot",
  };
}

type Theme = "dark" | "light";

export default function PassInfoKitPage() {
  return (
    <PublicShell width="landing" nav>
      <Suspense fallback={null}>
        <Frame />
      </Suspense>
    </PublicShell>
  );
}

function Frame() {
  const query = useSearchParams();
  return (
    <PreviewFrame area="kit" fixture="pass-info" query={query} now={FROZEN_NOW}>
      <Kit />
    </PreviewFrame>
  );
}

function Kit() {
  const t = useT(passInfo);
  const rm = usePreview()?.rm ?? false;
  return (
    <div className="mx-auto grid w-full max-w-landing min-w-0 grid-cols-1 gap-16 px-4 pt-12 pb-24 sm:px-6">
      <header className="grid max-w-[44rem] min-w-0 gap-3">
        <p className="text-label">{t("kit.eyebrow")}</p>
        <h1 className="text-h1 text-balance">{t("kit.title")}</h1>
        <p className="prose-width text-lead text-pretty">{t("kit.lead")}</p>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <Link
            href="/styleguide/flow"
            transitionTypes={["nav-back"]}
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
      <PaymentsSection />
      <FactsSection />
      <RenewSection />
      <CasesSection />
    </div>
  );
}

// ---------- Payments receipt (§3.14, §3.13 credit)

function PaymentsSection() {
  const t = useT(passInfo);
  const now = useNow();
  return (
    <KitSection id="payments" code="Payments" title={t("kit.payments.title")} note={t("kit.payments.note")}>
      {() => (
        <div className="grid min-w-0 gap-8">
          <div className="grid min-w-0 gap-3">
            <p className="text-label">{t("kit.payments.renewed")}</p>
            <Payments payments={RENEWED_PAYMENTS} note="credit" now={now} headingAs="h3" />
          </div>
          <div className="grid min-w-0 gap-3">
            <p className="text-label">{t("kit.payments.demo")}</p>
            <Payments payments={DEMO_PAYMENTS} now={now} headingAs="h3" />
          </div>
        </div>
      )}
    </KitSection>
  );
}

// ---------- Pass facts (§3.14)

function FactsSection() {
  const t = useT(passInfo);
  const monthly = { plan: monthlyPlan(t("kit.sample.plan")), number: 1042, lifetime: false, testnet: true };
  const practice = { plan: practicePlan(t("kit.sample.practice")), number: 1043, lifetime: false, testnet: true };
  return (
    <KitSection id="facts" code="PassFacts" title={t("kit.facts.title")} note={t("kit.facts.note")}>
      {() => (
        <div className="grid min-w-0 gap-8">
          <div className="grid min-w-0 gap-3">
            <p className="text-label">{t("kit.facts.monthly")}</p>
            <PassFacts pass={monthly} headingAs="h3" />
          </div>
          <div className="grid min-w-0 gap-3">
            <p className="text-label">{t("kit.facts.practice")}</p>
            <PassFacts pass={practice} headingAs="h3" />
          </div>
        </div>
      )}
    </KitSection>
  );
}

// ---------- Renew tray (§3.12)

type TrayParam = "open" | "loading" | "seen" | "play" | null;

function readTrayParam(v: string | undefined): TrayParam {
  return v === "open" || v === "loading" || v === "seen" || v === "play" ? v : null;
}

function RenewSection() {
  const t = useT(passInfo);
  const now = useNow();
  const param = readTrayParam(usePreview()?.params.tray);

  const [pass, setPass] = useState<PassDTO>(() => activePass(t("kit.sample.plan")));
  const [open, setOpen] = useState(param !== null);
  const [quote, setQuote] = useState<QuoteDTO | null>(param === "open" || param === "seen" ? quoteFor(1) : null);
  const [quoting, setQuoting] = useState(false);
  const [seen, setSeen] = useState<typeof SEEN_PAYMENT | null>(param === "seen" ? SEEN_PAYMENT : null);
  const [openedExp, setOpenedExp] = useState<string | null>(pass.expiresAt);
  const [requests, setRequests] = useState(0);

  // Every pretend-server timer, cleared on a restart. After unmount a timer does nothing; clearing them in the
  // unmount cleanup would also drop the ones Strict Mode's rehearsal unmount leaves behind.
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const later = (ms: number, fn: () => void) => {
    timers.current.push(
      setTimeout(() => {
        if (alive.current) fn();
      }, ms),
    );
  };
  const clearTimers = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };

  const onQuote = (periods: number) => {
    setRequests((n) => n + 1);
    if (param === "loading") return; // the skeleton holds
    if (quote === null) {
      later(FIRST_QUOTE_MS, () => setQuote(quoteFor(periods)));
      return;
    }
    if (quote.periods === periods && !quoting) return; // the quote on screen already answers it
    setQuoting(true);
    later(REQUOTE_MS, () => {
      setQuote(quoteFor(periods));
      setQuoting(false);
    });
  };

  const openTray = () => {
    clearTimers();
    setQuote(null);
    setQuoting(false);
    setSeen(null);
    setOpenedExp(pass.expiresAt);
    setOpen(true);
  };

  const renew = () => {
    setSeen(null);
    setPass((p) => ({
      ...p,
      expiresAt: iso(Date.parse(p.expiresAt ?? iso(FROZEN_NOW)) + 30 * DAY_MS),
      payments: [...p.payments, { at: SEEN_PAYMENT.at, zec: SEEN_PAYMENT.zec, kzt: "1999.98", confirmations: 1, simulated: false }],
    }));
  };

  const play = () => {
    openTray();
    later(PLAY.seen, () => setSeen(SEEN_PAYMENT));
    later(PLAY.renewed, renew);
  };

  const reset = () => {
    clearTimers();
    setOpen(false);
    setQuote(null);
    setQuoting(false);
    setSeen(null);
    setRequests(0);
    setPass(activePass(t("kit.sample.plan")));
  };

  // ?tray=play runs the whole renewal once on load.
  const autoplayed = useRef(false);
  useEffect(() => {
    if (param !== "play" || autoplayed.current) return;
    autoplayed.current = true;
    later(PLAY.seen, () => setSeen(SEEN_PAYMENT));
    later(PLAY.renewed, renew);
  }, [param]); // once on mount for ?tray=play; `later` and `renew` only schedule state updates

  const state: keyof typeof STATE_KEYS = !open
    ? "closed"
    : pass.expiresAt !== openedExp
      ? "done"
      : seen
        ? "seen"
        : quote
          ? "pay"
          : "loading";

  return (
    <section id="renew" aria-labelledby="renew-h" className="grid min-w-0 scroll-mt-24 gap-6 border-t border-stroke pt-12">
      <header className="grid max-w-[44rem] min-w-0 content-start gap-2">
        <code className="font-mono text-label">RenewTray</code>
        <h2 id="renew-h" className="text-h2">
          {t("kit.renew.title")}
        </h2>
        <p className="prose-width text-small">{t("kit.renew.note")}</p>
        <p className="prose-width text-small">{t("kit.renew.steps")}</p>
        <p className="prose-width text-small text-ink">{t("kit.renew.open")}</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" onClick={play}>
            <Play aria-hidden />
            {t("kit.renew.play")}
          </Button>
          <Button type="button" variant="ghost" onClick={reset}>
            <RotateCcw aria-hidden />
            {t("kit.renew.reset")}
          </Button>
        </div>
        <p className="prose-width text-small">{t("kit.renew.playNote")}</p>
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-label tabular-nums" aria-live="polite">
          <span data-testid="tray-state" data-state={state}>
            {t("kit.renew.state", { state: t(STATE_KEYS[state]) })}
          </span>
          <span data-testid="quotes">{t("kit.renew.quotes", { n: requests })}</span>
        </p>
      </header>
      <div className="w-full max-w-pay min-w-0">
        <MemberCard card="member" pass={pass} onRenew={openTray} now={now} headingAs="h3" />
      </div>
      <RenewTray
        open={open}
        onOpenChange={setOpen}
        pass={pass}
        quote={quote}
        quoting={quoting}
        onQuote={onQuote}
        seenPayment={seen}
        height={HEIGHT}
        pollHealth={false}
        now={now}
        accessOpen
      />
    </section>
  );
}

const STATE_KEYS = {
  closed: "kit.renew.states.closed",
  loading: "kit.renew.states.loading",
  pay: "kit.renew.states.pay",
  seen: "kit.renew.states.seen",
  done: "kit.renew.states.done",
} as const;

// ---------- Late, short, double and extra payments (§3.13)

function CasesSection() {
  const t = useT(passInfo);
  const cases: { id: string; title: string; codes: string[]; more?: string; where?: string; line: ReactNode }[] = [
    { id: "late", title: t("kit.cases.late.title"), codes: ["active"], line: <p className="text-small">{t("kit.cases.none")}</p> },
    { id: "short", title: t("kit.cases.short.title"), codes: ["partial"], where: t("kit.cases.short.where"), line: <LateRateNote /> },
    {
      id: "extra",
      title: t("kit.cases.extra.title"),
      codes: ["active"],
      more: t("kit.cases.extra.more"),
      where: t("kit.cases.extra.where"),
      line: <p className="prose-width text-small">{t("payments.credit")}</p>,
    },
    { id: "expired", title: t("kit.cases.expired.title"), codes: ["expired", "active"], line: <p className="prose-width text-small">{t("kit.cases.expired.line")}</p> },
  ];
  return (
    <section id="cases" aria-labelledby="cases-h" className="grid min-w-0 scroll-mt-24 gap-6 border-t border-stroke pt-12">
      <header className="grid max-w-[44rem] min-w-0 content-start gap-2">
        <code className="font-mono text-label">LateRateNote · Payments note=&quot;credit&quot;</code>
        <h2 id="cases-h" className="text-h2">
          {t("kit.cases.title")}
        </h2>
        <p className="prose-width text-small">{t("kit.cases.note")}</p>
      </header>
      <ul className="grid min-w-0 divide-y divide-stroke border-y border-stroke">
        {cases.map((c) => (
          <li key={c.id} data-case={c.id} className="grid min-w-0 gap-3 py-5 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-8">
            <div className="grid min-w-0 content-start gap-2">
              <h3 className="text-h3">{c.title}</h3>
              <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-small">
                <span>{t("kit.cases.api")}:</span>
                {c.codes.map((code, i) => (
                  <span key={code + i} className="inline-flex items-center gap-2">
                    {i > 0 && <span aria-hidden>→</span>}
                    <code className="rounded-chip border border-stroke px-1.5 py-0.5 font-mono text-label text-ink">{code}</code>
                  </span>
                ))}
                {c.more && <span>· {c.more}</span>}
              </p>
            </div>
            <div className="grid min-w-0 content-start gap-1.5">
              <p className="text-label">
                {t("kit.cases.line")}
                {c.where ? ` · ${c.where}` : ""}
              </p>
              {c.line}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---------- layout

/** A section: its notes on top, then the same content on a dark and a light panel. */
function KitSection({
  id,
  code,
  title,
  note,
  children,
}: {
  id: string;
  code: string;
  title: string;
  note: string;
  children: (theme: Theme) => ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="grid min-w-0 scroll-mt-24 gap-6 border-t border-stroke pt-12">
      <header className="grid max-w-[44rem] min-w-0 content-start gap-2">
        <code className="font-mono text-label">{code}</code>
        <h2 id={`${id}-h`} className="text-h2">
          {title}
        </h2>
        <p className="prose-width text-small">{note}</p>
      </header>
      <div className="grid min-w-0 gap-4 md:grid-cols-2">
        <ThemePanel theme="dark">{children("dark")}</ThemePanel>
        <ThemePanel theme="light">{children("light")}</ThemePanel>
      </div>
    </section>
  );
}

/** The tokens are CSS variables set by `.dark` and `.light`, so a panel renders in its theme on either page theme. */
function ThemePanel({ theme, children }: { theme: Theme; children: ReactNode }) {
  const t = useT(passInfo);
  return (
    <div data-theme-panel={theme} className={cn(theme, "grid min-w-0 content-start gap-4 rounded-card border border-stroke bg-bg-2 p-4 text-ink sm:p-6")}>
      <p className="text-label">{t(theme === "dark" ? "kit.dark" : "kit.light")}</p>
      {children}
    </div>
  );
}
