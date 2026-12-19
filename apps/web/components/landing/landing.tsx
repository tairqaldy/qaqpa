"use client";

import { useState, type CSSProperties } from "react";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { Coin } from "@/components/coin/coin";
import { GlassHero } from "@/components/primitives/glass-hero";
import { Section } from "@/components/primitives/section";
import { PublicShell } from "@/components/shell/public-shell";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { USE_MOCKS } from "@/lib/config";
import { useT } from "@/lib/i18n";
import { content } from "@/lib/i18n/content";
import { landing } from "@/lib/i18n/landing";
import { cn } from "@/lib/utils";
import { Cases } from "./cases";
import { DecryptedText } from "./decrypted-text";
import { Ferrofluid } from "./ferrofluid";
import "./landing.css";

const PARTS = [
  { key: "pass", href: "/how-it-works#passes" },
  { key: "deal", href: "/how-it-works#kepil" },
  { key: "esep", href: "/how-it-works#esep" },
] as const;
const PRICES = [
  { key: "pass", href: "/creators" },
  { key: "deal", href: "/how-it-works#kepil" },
  { key: "esep", href: "/how-it-works#esep" },
] as const;
const FAQ = ["anon", "account", "custody", "tax", "real"] as const;

// The demo pass exists on sample data only; with the real server the button explains the flow instead.
const PAY_HREF = USE_MOCKS ? "/p/demo" : "/how-it-works#passes";

/** The landing page: giant word and live coin, three parts around a coin flower, pricing, the case carousel, privacy, FAQ. */
export function Landing() {
  return (
    <PublicShell width="landing" mainClassName="max-w-none">
      <Hero />
      <Parts />
      <Pricing />
      <Cases />
      <Privacy />
      <Questions />
      <End />
    </PublicShell>
  );
}

function Hero() {
  const t = useT(landing);
  return (
    <section className="ld-hero px-4 sm:px-6">
      <Ferrofluid />
      <div className="mx-auto max-w-landing pt-10 pb-16 md:pt-14 md:pb-20">
        <h1>
          <span className="mb-6 block text-[clamp(1.125rem,0.9rem+1vw,1.75rem)] leading-tight font-medium tracking-tight md:mb-9">
            <DecryptedText text={t("hero.line")} />
          </span>
          <span className="ld-word">QAQPA</span>
        </h1>
        <div className="relative mt-[-13vw] grid justify-items-center gap-8 md:mt-[-5.5rem] md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:items-end md:gap-0">
          <Coin className="ld-coin z-10 md:order-2 md:-mx-10" float pointerTilt={0.35} />
          <div className="grid gap-6 self-end md:order-1 md:pb-6">
            <p className="max-w-[36ch] text-lead text-ink">{t("hero.lead")}</p>
            <div className="flex flex-wrap gap-2.5">
              <Button asChild size="xl">
                <Link href={PAY_HREF}>
                  {t("hero.pay")} <ArrowRight aria-hidden />
                </Link>
              </Button>
              <Button asChild size="xl" variant="secondary">
                <Link href="/creators">{t("hero.creators")}</Link>
              </Button>
            </div>
          </div>
          <GlassHero className="z-20 grid w-full max-w-[340px] gap-4 p-5 md:order-3 md:mb-6 md:justify-self-end">
            <p className="text-body text-ink">{t("hero.note")}</p>
            <Link href="/how-it-works" className="inline-flex min-h-11 items-center gap-2 justify-self-start font-medium underline underline-offset-4">
              {t("hero.how")} <ArrowRight className="size-4" aria-hidden />
            </Link>
          </GlassHero>
        </div>
      </div>
    </section>
  );
}

function Parts() {
  const t = useT(landing);
  const [focus, setFocus] = useState<number | null>(null);
  return (
    <div className="ld-beam">
      <Section id="parts" align="center" title={t("parts.title")} lead={t("parts.lead")}>
        {/* Six chrome coins in a flower; each part owns the two that face each other. */}
        <div aria-hidden className="ld-flower">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={i}
              src="/coin/turn-00.png"
              alt=""
              loading="lazy"
              draggable={false}
              style={{ "--a": `${i * 60}deg` } as CSSProperties}
              data-on={focus === null ? undefined : focus === i % 3}
            />
          ))}
        </div>
        <ul className="grid gap-2 md:grid-cols-3 md:gap-3">
          {PARTS.map(({ key, href }, i) => (
            <li key={key}>
              <Link
                href={href}
                onPointerEnter={() => setFocus(i)}
                onPointerLeave={() => setFocus(null)}
                onFocus={() => setFocus(i)}
                onBlur={() => setFocus(null)}
                className={cn(
                  "grid h-full content-start gap-1.5 rounded-card border border-transparent p-5 text-center transition-colors duration-(--dur-ui) ease-q",
                  focus === i && "border-stroke-strong bg-glass-strong",
                )}
              >
                <span className="text-h2">{t(`parts.${key}.name`)}</span>
                <span className="text-body text-ink-2">{t(`parts.${key}.what`)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

function Pricing() {
  const t = useT(landing);
  return (
    <section id="pricing" aria-labelledby="pricing-title" className="section-y scroll-mt-20 px-4 sm:px-6">
      <div className="mx-auto max-w-landing">
        <h2 id="pricing-title">
          <span className="sr-only">{t("price.title")}</span>
          <span aria-hidden className="ld-price-word">
            {t("price.word")}
          </span>
        </h2>
        <ul className="relative grid gap-3 md:grid-cols-3">
          {PRICES.map(({ key, href }) => (
            <li key={key} className="glass ld-price flex flex-col gap-6 p-6 md:p-7">
              <div className="grid gap-2 border-b border-stroke pb-6">
                <h3 className="text-body font-medium">{t(`price.${key}.name`)}</h3>
                <p className="flex flex-wrap items-baseline gap-x-2.5">
                  <span className="num text-display-2 whitespace-nowrap">{t(`price.${key}.value`)}</span>
                  <span className="text-body text-ink-2">{t(`price.${key}.unit`)}</span>
                </p>
              </div>
              <ul className="grid gap-3.5 text-body text-ink-2">
                {(["a", "b", "c"] as const).map((l) => (
                  <li key={l} className="flex gap-3">
                    <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-glass-strong text-ink">
                      <Check className="size-3" aria-hidden />
                    </span>
                    {t(`price.${key}.${l}`)}
                  </li>
                ))}
              </ul>
              <Button asChild size="xl" variant={key === "deal" ? "primary" : "secondary"} className="mt-auto w-full">
                <Link href={href}>{t(`price.${key}.cta`)}</Link>
              </Button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Privacy() {
  const t = useT(landing);
  const c = useT(content);
  // Three short rows in the privacy page's own words, so the two pages can't disagree.
  const rows = [
    {
      name: c("privacy.parties.chain.name"),
      note: c("privacy.parties.chain.summary"),
      sees: [c("privacy.parties.chain.sees.tx"), c("privacy.parties.chain.sees.fee")],
      never: [c("privacy.parties.chain.never.sender"), c("privacy.parties.chain.never.receiver"), c("privacy.parties.chain.never.amount")],
    },
    {
      name: c("privacy.parties.creator.name"),
      note: c("privacy.parties.creator.summary"),
      sees: [c("privacy.parties.creator.sees.members"), c("privacy.parties.creator.sees.payments"), c("privacy.parties.creator.sees.totals")],
      never: [c("privacy.parties.creator.never.wallet"), c("privacy.parties.creator.never.tg"), c("privacy.parties.creator.never.memo")],
    },
    {
      name: c("privacy.parties.ai.name"),
      note: null,
      sees: [c("privacy.parties.ai.sees.rows"), c("privacy.parties.ai.sees.plan"), c("privacy.parties.ai.sees.totals"), c("privacy.parties.ai.sees.text")],
      never: [c("privacy.parties.ai.never.address"), c("privacy.parties.ai.never.txid"), c("privacy.parties.ai.never.memo"), c("privacy.parties.ai.never.tg")],
    },
  ];
  return (
    <Section id="privacy" title={t("privacy.title")} lead={t("privacy.lead")}>
      <ul className="border-t border-stroke">
        {rows.map((r) => (
          <li key={r.name} className="grid gap-4 border-b border-stroke py-6 md:grid-cols-3 md:gap-8">
            <div className="grid content-start gap-1.5">
              <h3 className="text-h3">{r.name}</h3>
              {r.note && <p className="text-small">{r.note}</p>}
            </div>
            {(
              [
                ["shared.sees", r.sees],
                ["shared.never", r.never],
              ] as const
            ).map(([label, items]) => (
              <div key={label} className="grid content-start gap-1.5">
                <p className="text-label">{c(label)}</p>
                <ul className={cn("grid gap-1 text-body", label === "shared.never" && "text-ink-2")}>
                  {items.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </div>
            ))}
          </li>
        ))}
      </ul>
      <Link href="/privacy" className="inline-flex min-h-11 items-center gap-2 justify-self-start font-medium underline underline-offset-4">
        {t("privacy.more")} <ArrowRight className="size-4" aria-hidden />
      </Link>
    </Section>
  );
}

function Questions() {
  const t = useT(landing);
  return (
    <Section id="faq" title={t("faq.title")} width="read" className="pt-0!">
      <Accordion type="single" collapsible className="border-t border-stroke">
        {FAQ.map((k) => (
          <AccordionItem key={k} value={k}>
            <AccordionTrigger className="text-base">{t(`faq.${k}.q`)}</AccordionTrigger>
            <AccordionContent className="text-body text-ink-2">{t(`faq.${k}.a`)}</AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </Section>
  );
}

function End() {
  const t = useT(landing);
  return (
    <section aria-labelledby="end-title" className="ld-beam px-4 sm:px-6">
      <div className="mx-auto grid max-w-landing justify-items-center gap-8 pt-12 pb-28 text-center">
        <h2 id="end-title" className="max-w-[14ch] text-display-1">
          {t("end.title")}
        </h2>
        <div className="flex flex-wrap justify-center gap-2.5">
          <Button asChild size="xl">
            <Link href="/start">{t("end.start")}</Link>
          </Button>
          <Button asChild size="xl" variant="secondary">
            <Link href="/creators">{t("hero.creators")}</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
