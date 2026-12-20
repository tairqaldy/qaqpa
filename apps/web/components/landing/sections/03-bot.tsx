"use client";

// Section 03: one bot, both sides of the gate (.loop/web/landing-spec.md §4). Static, no motion, no signature
// moment: it reads in 20 seconds. At 1024 and up three zones share one row on the 12-column grid: Subscriber
// (columns 1–4), a sample Telegram chat in a phone frame (5–8), Creator (9–12). Below 1024 one column, centred
// at 680: the phone first, then Subscriber, then Creator. The phone comes first in the DOM too (it is an image
// with no focusable parts), so reading order matches the mobile layout and tab order is the same everywhere.
//
// The phone is one role="img" with a spoken summary; everything inside it is aria-hidden. It shows the one message
// the bot sends on a join request in its two states: first "pass.join_dm" with "Pay for access" and "Pay right here"
// (dimmed: the past), then a pill, then the same message edited into "pass.paid" with "Open channel" and "Pass page"
// (lib/i18n/landing/bot.ts keeps them in step with the bot's texts). "edited" ends the last line, as in Telegram.
// The Creator side ends with why a creator would switch (README §2): money to their own wallet, no cut of passes.
// No gold here: gold on the landing is the hero's "You’re in" and real money only (§12 #4).

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { SampleTag } from "@/components/landing/parts/sample-tag";
import { Button } from "@/components/ui/button";
import { useCoinUnit } from "@/components/primitives/network";
import { Section } from "@/components/primitives/section";
import { useLang, useT } from "@/lib/i18n";
import { bot } from "@/lib/i18n/landing/bot";
import { cn } from "@/lib/utils";

type Key = keyof typeof bot.en;

const SUB_STEPS = ["sub1", "sub2", "sub3", "sub4"] as const satisfies readonly Key[];
const CRE_STEPS = ["cre1", "cre2", "cre3", "cre4"] as const satisfies readonly Key[];

/**
 * KK body text falls back to RU (spec §1.9, open item O6). That text is marked lang="ru" so a screen reader
 * switches voice (WCAG 3.1.2), as the FAQ does.
 */
function useFallbackLang() {
  const { lang } = useLang();
  return (key: Key) => (lang === "kk" && !bot.kk[key] ? "ru" : undefined);
}

/** One inline button under a bubble, as Telegram draws it. */
function TgButton({ children }: { children: React.ReactNode }) {
  return (
    <span className="flex h-8 items-center justify-center truncate rounded-control border border-stroke px-3 text-small text-ink-2 lg:h-7 lg:text-[13px]">
      {children}
    </span>
  );
}

/** A bot bubble: the first line bold when `head` is set, "edited" floated to the end of the last line. */
function Bubble({ head, body, edited }: { head?: string; body: string; edited?: string }) {
  return (
    <div className="rounded-control rounded-bl-sm border border-stroke bg-surface-2 p-3 light:border-stroke-strong light:bg-surface-1 lg:px-3 lg:py-2.5">
      <p className="flow-root text-small whitespace-pre-wrap lg:text-[13px] lg:leading-[1.4]">
        {head && <span className="font-semibold text-ink">{head}</span>}
        {head ? `\n${body}` : body}
        {edited && <span className="float-right mt-1 ml-3 text-label">{edited}</span>}
      </p>
    </div>
  );
}

/**
 * A sample Telegram chat: the bot's one message in its two states, the pay message (a little dimmed, it is the past) with its
 * two buttons, a pill, then the same message edited into "Paid · You're in" with its two buttons, and a Sample chip.
 * 600 × 280 below 1024. From 1024 it is up to 340 wide (never wider than its column) and as tall as the screen
 * allows (420 to 540), so the whole section fits one laptop screen; the chat's top fades out, as a scrolled Telegram chat does, when the older message does not fit.
 */
function Phone() {
  const t = useT(bot);
  const [head, ...body] = t("bubble").split("\n");
  return (
    <div
      role="img"
      aria-label={t("phoneAria")}
      className={cn(
        "mx-auto flex h-[600px] w-[280px] flex-col gap-3 rounded-hero border border-stroke-strong bg-surface-1 p-3",
        "shadow-(--glass-shadow)",
        "lg:h-[clamp(420px,calc(100svh-22rem),540px)] lg:w-full lg:max-w-[340px]",
      )}
    >
      <div aria-hidden className="flex h-8 shrink-0 items-center justify-center border-b border-stroke">
        <p className="truncate text-label">{t("phoneBar")}</p>
      </div>
      <div aria-hidden className="flex min-h-0 flex-1 flex-col items-start justify-end gap-2 overflow-hidden rounded-card bg-background p-3 lg:mask-[linear-gradient(to_bottom,transparent,black_2.5rem)] lg:p-2.5">
        {/* 85%, not less: the buttons' text-2 stays at 4.5:1 or more on the light page (4.99:1; 80% gave 4.42). */}
        <div className="grid w-full max-w-[248px] gap-1 opacity-85 lg:max-w-[312px]">
          <Bubble body={t("payMsg")} />
          <TgButton>{t("btnPay")}</TgButton>
          <TgButton>{t("btnPayInChat")}</TgButton>
        </div>
        <p className="self-center rounded-full border border-stroke bg-surface-1 px-3 py-0.5 text-label">{t("editedPill")}</p>
        <div className="grid w-full max-w-[248px] gap-1 lg:max-w-[312px]">
          <Bubble head={head} body={body.join("\n")} edited={t("edited")} />
          <TgButton>{t("btnOpen")}</TgButton>
          <TgButton>{t("btnPage")}</TgButton>
        </div>
        <SampleTag />
      </div>
    </div>
  );
}

/** One side of the gate: an h3, four numbered steps, a link to the page that tells the rest. */
function Side({
  id,
  title,
  steps,
  link,
  notes,
  className,
}: {
  id: string;
  title: Key;
  steps: readonly Key[];
  link: { href: string; label: Key };
  /** Lines under the steps: the first in body text, the rest muted. */
  notes?: readonly Key[];
  className?: string;
}) {
  const t = useT(bot);
  const fallback = useFallbackLang();
  const unit = useCoinUnit();
  return (
    <div className={cn("grid min-w-0 content-start", className)}>
      <h3 id={id} className="text-h2">
        {t(title)}
      </h3>
      {/* role="list": Safari and VoiceOver drop list semantics when list-style is none, as preflight sets it. */}
      <ol role="list" aria-labelledby={id} className="mt-4 grid gap-4 lg:gap-3">
        {steps.map((key, i) => (
          <li key={key} className="flex items-start gap-3">
            <span
              aria-hidden
              className="flex size-6 shrink-0 items-center justify-center rounded-full border border-stroke-strong text-label text-ink tabular-nums"
            >
              {i + 1}
            </span>
            <span lang={fallback(key)} className="min-w-0 text-body text-ink-2">
              {t(key, { unit })}
            </span>
          </li>
        ))}
      </ol>
      {notes?.map((key, i) => (
        <p
          key={key}
          lang={fallback(key)}
          className={cn(i === 0 ? "mt-5 text-body text-ink" : "mt-2 text-small text-ink-3", "text-pretty")}
        >
          {t(key)}
        </p>
      ))}
      <Button asChild variant="link" className="mt-3 min-h-11 w-fit gap-1.5 text-small font-normal lg:mt-6 lg:min-h-0">
        <Link href={link.href}>
          {t(link.label)}
          <ArrowRight aria-hidden className="size-3.5" />
        </Link>
      </Button>
    </div>
  );
}

export function Bot() {
  const t = useT(bot);
  const fallback = useFallbackLang();
  return (
    <Section
      id="bot"
      className="lg:py-10! [&>div]:lg:gap-8"
      headClassName="lg:max-w-none [&>p:last-child]:lg:max-w-[56rem]"
      label={t("label")}
      title={t("h2")}
      lead={<span lang={fallback("lead")}>{t("lead")}</span>}
    >
      <div className="mx-auto grid w-full max-w-read grid-cols-1 gap-8 lg:max-w-none lg:grid-cols-12 lg:items-start lg:gap-x-6">
        <div className="lg:col-span-4 lg:col-start-5 lg:row-start-1">
          <Phone />
        </div>
        <Side
          id="bot-subscriber"
          title="subH"
          steps={SUB_STEPS}
          link={{ href: "/how-it-works#passes", label: "subLink" }}
          className="lg:col-span-4 lg:col-start-1 lg:row-start-1"
        />
        <Side
          id="bot-creator"
          title="creH"
          steps={CRE_STEPS}
          link={{ href: "/creators", label: "creLink" }}
          notes={["creNote", "creCompare"]}
          className="lg:col-span-4 lg:col-start-9 lg:row-start-1"
        />
      </div>
    </Section>
  );
}
