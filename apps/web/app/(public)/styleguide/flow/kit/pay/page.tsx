"use client";

// /styleguide/flow/kit/pay: PayPanel, the pass pay card and the partial card (flow spec §1.4, §3.4, §3.7,
// §2.2 b3; job P2). Sample data only: the address is a made-up string in the testnet format (its checksum is
// wrong, so a wallet refuses it) and no API is called. The clock is simulated from a fixed start, so the
// server and the browser render the same; picking a period "quotes" after 700 ms. ?rm=1 forces reduced
// motion; ?lang=ru|kk switches the words (every string here is in lib/i18n/flow/pass-pay.ts).

import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { MotionConfig } from "motion/react";
import { ArrowLeft } from "lucide-react";
import { PartialCard } from "@/components/pass/parts/partial-card";
import { PayCard } from "@/components/pass/parts/pay-card";
import { useCoinUnit } from "@/components/primitives/network";
import { PayPanel, PriceFooter, zatToZecString } from "@/components/primitives/pay-panel";
import { PublicShell } from "@/components/shell/public-shell";
import type { PassDTO, PlanDTO } from "@/lib/dto";
import { durationLabel, formatZec } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n";
import { passPay } from "@/lib/i18n/flow/pass-pay";

/** 110 characters: the length of the Orchard-only unified addresses the server makes for passes today. */
const ADDRESS =
  "utest10fkr4nlej277252l3pyksm7ddduxfp5cxt46pzhv8dpavrd5jtvvaw02z72wjxasjheek70w2j4evlvqtl4y0mk7p2qm6rvwx904uacm";
const MEMO = "UGFzcyAxMDQy";
/** One 30-day period of the monthly plan, in zatoshi (2 000 ₸ at the sample rate). */
const PERIOD_ZAT = BigInt(632_766);
/** The simulated clock starts here (20 Dec 2026, 20:00 Astana) and ticks once a second after hydration. */
const BASE = Date.UTC(2026, 11, 20, 15, 0, 0);
const HOLD_MS = (29 * 60 + 41) * 1000;
const QUOTE_MS = 700;
const iso = (ms: number) => new Date(ms).toISOString();
const uriFor = (zec: string) => `zcash:${ADDRESS}?amount=${zec}&memo=${MEMO}`;

function monthlyPlan(title: string): PlanDTO {
  return {
    slug: "insider",
    title,
    price: { tiyn: "200000", kzt: "2000.00" },
    periodDays: 30,
    graceDays: 2,
    maxPeriods: 12,
    joinUrl: null,
  };
}

function quoteFor(periods: number, expiresAt: string) {
  const zat = PERIOD_ZAT * BigInt(periods);
  const zec = zatToZecString(zat);
  return { zat: zat.toString(), zec, kzt: `${2000 * periods}.00`, periods, uri: uriFor(zec), expiresAt };
}

function basePass(plan: PlanDTO): PassDTO {
  return {
    testnet: true,
    demo: false,
    number: 1042,
    status: "awaiting",
    plan,
    lifetime: false,
    expiresAt: null,
    address: ADDRESS,
    quote: quoteFor(1, iso(BASE + HOLD_MS)),
    remaining: null,
    payments: [],
    telegramUrl: null,
  };
}

export default function PayKitPage() {
  return (
    <PublicShell width="pay">
      <meta name="robots" content="noindex" />
      <Suspense fallback={null}>
        <PayKit />
      </Suspense>
    </PublicShell>
  );
}

function useRm(): boolean {
  const rm = useSearchParams().get("rm") === "1";
  useEffect(() => {
    if (!rm) return;
    const html = document.documentElement;
    html.dataset.rm = "1";
    return () => {
      delete html.dataset.rm;
    };
  }, [rm]);
  return rm;
}

function Block({ id, title, code, note, children }: { id: string; title: string; code?: string; note: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="grid min-w-0 scroll-mt-24 gap-5 border-t border-stroke pt-8">
      <header className="grid gap-1.5">
        {code && <code className="font-mono text-label">{code}</code>}
        <h2 id={`${id}-h`} className="text-h2">
          {title}
        </h2>
        <p className="prose-width text-small text-pretty">{note}</p>
      </header>
      {children}
    </section>
  );
}

function PayKit() {
  const t = useT(passPay);
  const { lang } = useLang();
  const unit = useCoinUnit();
  const rm = useRm();

  // One simulated clock for every price hold on the page.
  const [clock, setClock] = useState(BASE);
  useEffect(() => {
    const id = setInterval(() => setClock((c) => c + 1000), 1000);
    return () => clearInterval(id);
  }, []);

  // The monthly pass: a period pick "quotes" after 700 ms; a hold that runs out gets a fresh 30 minutes.
  const plan = monthlyPlan(t("kit.sample.plan"));
  const [pass, setPass] = useState<PassDTO>(() => basePass(plan));
  const [quoting, setQuoting] = useState(false);
  const [requests, setRequests] = useState(0);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (pending.current) clearTimeout(pending.current);
    },
    [],
  );
  const requote = (periods: number, at: number) => {
    if (pending.current) clearTimeout(pending.current);
    setQuoting(true);
    setRequests((n) => n + 1);
    pending.current = setTimeout(() => {
      pending.current = null;
      setPass((p) => ({ ...p, quote: quoteFor(periods, iso(at + QUOTE_MS + 30 * 60_000)) }));
      setQuoting(false);
    }, QUOTE_MS);
  };
  const monthly: PassDTO = { ...pass, plan };

  // Partly paid: 0.004 arrived (1 confirmation) of 0.00632766; 0.00232766 is still to pay.
  const partial: PassDTO = {
    ...basePass(plan),
    status: "partial",
    remaining: { zat: "232766", zec: "0.00232766", uri: uriFor("0.00232766") },
    payments: [{ at: iso(BASE - 6 * 60_000), zec: "0.004", kzt: "1264.31", confirmations: 1, simulated: false }],
  };

  // The practice plan: 100 ₸, one day, one period.
  const practice: PassDTO = {
    ...basePass({
      slug: "practice",
      title: t("kit.sample.practice"),
      price: { tiyn: "10000", kzt: "100.00" },
      periodDays: 1,
      graceDays: 0,
      maxPeriods: 1,
      joinUrl: null,
    }),
    number: 1043,
    quote: { zat: "31638", zec: "0.00031638", kzt: "100.00", periods: 1, uri: uriFor("0.00031638"), expiresAt: iso(BASE + HOLD_MS) },
  };

  const noop = () => {};

  return (
    <MotionConfig reducedMotion={rm ? "always" : "user"}>
      <div className="grid min-w-0 gap-12 pb-10 sm:pt-6">
        <header className="grid gap-3">
          <p className="text-label">{t("kit.label")}</p>
          <h1 className="text-h1 text-balance">{t("kit.title")}</h1>
          <p className="text-lead text-pretty text-ink-2">{t("kit.lead")}</p>
          <p>
            <Link
              href="/styleguide/flow"
              transitionTypes={["nav-back"]}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-chip text-small underline decoration-stroke-strong underline-offset-4 hover:text-ink sm:min-h-0"
            >
              <ArrowLeft aria-hidden className="size-3.5" />
              {t("kit.back")}
            </Link>
          </p>
        </header>

        <Block id="pay" title={t("kit.pay.title")} code="PayCard · PayPanel" note={t("kit.pay.note")}>
          <PayCard
            pass={monthly}
            quoting={quoting}
            onPeriods={(n) => requote(n, clock)}
            onQuoteExpire={() => requote(pass.quote.periods, clock)}
            now={clock}
            layoutId="kit-pay-amount"
          />
          <p className="text-small text-pretty">{t("kit.pay.quote")}</p>
          <div className="grid gap-1.5">
            <h3 className="text-h3">{t("kit.hint.title")}</h3>
            <p className="prose-width text-small text-pretty">{t("kit.hint.note")}</p>
          </div>
          <p className="text-label tabular-nums" aria-live="polite" data-testid="requotes">
            {t("kit.sample.requotes", { n: requests })}
          </p>
        </Block>

        <Block id="partial" title={t("kit.partial.title")} code="PartialCard · PartialBar" note={t("kit.partial.note")}>
          <PartialCard pass={partial} onQuoteExpire={noop} now={clock} layoutId="kit-partial-amount" withChip />
        </Block>

        <Block id="single" title={t("kit.single.title")} code="PayCard" note={t("kit.single.note")}>
          <PayCard pass={practice} onPeriods={noop} onQuoteExpire={noop} now={clock} layoutId="kit-single-amount" />
        </Block>

        <Block id="stacked" title={t("kit.stacked.title")} code={'PayPanel layout="stacked"'} note={t("kit.stacked.note")}>
          <div className="surface w-full max-w-[480px] justify-self-center rounded-hero p-5 md:p-6">
            <PayPanel
              layout="stacked"
              title={t("pay.title")}
              label={t("pay.label")}
              zec={practice.quote.zec}
              kzt={practice.quote.kzt}
              footer={
                <PriceFooter
                  words={durationLabel(1, lang)}
                  expiresAt={practice.quote.expiresAt}
                  onExpire={noop}
                  now={clock}
                />
              }
              uri={practice.quote.uri}
              address={ADDRESS}
              addressNote={t("pay.addressNote")}
              layoutId="kit-stacked-amount"
              buttonLabel={t("pay.button", { amount: formatZec(practice.quote.zec), unit })}
            />
          </div>
        </Block>
      </div>
    </MotionConfig>
  );
}
