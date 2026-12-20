"use client";

// Section 04: the chain sees a payment, not the people (.loop/web/landing-spec.md §5). Our first live pass payment
// seen twice: on the left what the creator's server recorded, on the right what a public block explorer shows.
//
// Layout. 1024 and up: the two solid cards side by side (columns 1–6 and 7–12), equal height; the fee note under the
// right card; four fact cards (two by two, one row from 1280); the under-the-hood line and the docs link. Below 1024
// one column, centred at 680, heading included. Rows are 48 tall and ruled. The right card lists Amount before Receiver (the spec has Receiver first), so
// at 1024 and up each row faces its twin: Amount beside Amount, Paid to beside Receiver.
//
// The signature moment (§5.3): when the last hidden row (Receiver) is in view and clear of the bottom fifth of the
// viewport, the three "not shown" values draw a redaction bar each (scaleX 0 → 1 from the left, 200 ms, ease-q, 60 ms
// apart, top to bottom) and their EyeOff icons fade in (180 ms) with them. Once. (The spec said "card 40 % in view";
// this card is tall, so at 40 % the lower bars drew below the fold. Watching the last hidden row means all three
// bars draw on screen.) The server HTML has the bars at full width and the icons shown, so a no-JS reader or a
// full-page shot sees the final state. Only a scroll arms the card (`data-redact-armed`: bars at 0, icons hidden), and
// only while it is still below the fold and within half a viewport of it, so arming is never seen and a page nobody
// scrolled keeps the drawn bars; `data-redact-drawn` then plays the transition. A card already on screen, or passed in
// one jump, is never armed and stays as drawn. Under reduced motion it is never armed either: the bars stay drawn and
// nothing moves (§5.4). Only `scale` and `opacity` animate.
//
// Truth (these win over the spec, see lib/i18n/landing/two-views.ts): no Block row, because the block height is not
// in README §6; the lead says the sender and amount are hidden because this payment came from a shielded balance,
// and that a payment from a transparent address shows that address and the amount. Gold only on the left amount:
// that money really landed. The facts come from lib/proof.ts (README §6).

import { useEffect, useRef } from "react";
import { useInView } from "motion/react";
import { ArrowUpRight, EyeOff, Globe, Server, Shield } from "lucide-react";
import { CopyField } from "@/components/primitives/copy-field";
import { GlassCard } from "@/components/primitives/glass-card";
import { Money, Tenge } from "@/components/primitives/money";
import { Section } from "@/components/primitives/section";
import { Button } from "@/components/ui/button";
import { DOCS } from "@/components/content/links";
import { explorerTxUrl } from "@/lib/explorer";
import { useLang, useT } from "@/lib/i18n";
import { shared } from "@/lib/i18n/landing/shared";
import { twoViews } from "@/lib/i18n/landing/two-views";
import { PROOF, shortTxid } from "@/lib/proof";
import { cn } from "@/lib/utils";

/**
 * The plan pass 1001 was bought on: the live server's 2 000 ₸ plan (`qaqpa-insider-test` on /api/plans, checked
 * 19 and 20 Dec). README §6 states the price, not the name, so it lives here and not in lib/proof.ts.
 */
const PLAN_NAME = "Qaqpa Insider (test)";
/**
 * The explorer's fee for this transaction. README §3: each of our live transactions has "no transparent inputs or
 * outputs and a 10,000 zat fee". Not in README §6, so it is kept here and not in lib/proof.ts.
 */
const FEE_ZEC = "0.0001";

/** 60 ms between the three bars (§5.3). */
const STAGGER_MS = 60;
/** The explorer card is armed when its top is below the fold but within this many viewport heights of the top. */
const ARM_BAND = 1.5;
/**
 * The bars draw when 90 % of the Receiver row is inside the viewport less its bottom fifth. 90 %, not "all": a ratio
 * of exactly 1 can be missed on fractional pixel sizes, and the row is only 48 tall.
 */
const DRAW_WHEN = { once: true, amount: 0.9, margin: "0px 0px -20% 0px" } as const;

// The redaction states, as selectors on the explorer card (the wrapper <div> in ExplorerCard). The attribute names
// are this section's own, so another wrapper's data attributes can't reach the bars:
// - no attribute (server HTML, no JS, reduced motion): bars drawn, icons shown, no transition;
// - `data-redact-armed` without `data-redact-drawn` (scrolled near, rows not yet in view): bars at scaleX 0, icons
//   hidden, no transition, so arming never animates the bars away;
// - `data-redact-drawn`: bars at full width and icons shown, with the transition, so they draw in.
// The stagger (--stagger, set per row) is a transition delay only once drawn: a delay on its own would hold back the
// arming too, since `transition-property` defaults to `all`.
const BAR = cn(
  "[[data-redact-armed]:not([data-redact-drawn])_&]:scale-x-0",
  "[[data-redact-drawn]_&]:transition-transform [[data-redact-drawn]_&]:duration-200 [[data-redact-drawn]_&]:ease-q [[data-redact-drawn]_&]:delay-(--stagger)",
);
const ICON = cn(
  "[[data-redact-armed]:not([data-redact-drawn])_&]:opacity-0",
  "[[data-redact-drawn]_&]:transition-opacity [[data-redact-drawn]_&]:duration-180 [[data-redact-drawn]_&]:ease-q [[data-redact-drawn]_&]:delay-(--stagger)",
);

type BodyKey = "lead" | "serverNote" | "foot" | "hood" | "f1.b" | "f2.b" | "f3.b" | "f4.b";

/**
 * KK body text falls back to RU (spec §1.9, open item O6). That text is marked lang="ru" so a screen reader switches
 * voice (WCAG 3.1.2), as sections 03 and 08 do.
 */
function useFallbackLang() {
  const { lang } = useLang();
  return (key: BodyKey) => {
    if (lang !== "kk") return undefined;
    const [head, tail] = key.split(".") as [string, string | undefined];
    const kk = twoViews.kk as Record<string, unknown>;
    const v = tail ? (kk[head] as Record<string, unknown> | undefined)?.[tail] : kk[head];
    return typeof v === "string" ? undefined : "ru";
  };
}

/** "…lists {fee} leaving…" with a React node where `{key}` stands. */
function fill(template: string, key: string, node: React.ReactNode): React.ReactNode {
  const at = template.indexOf(`{${key}}`);
  if (at < 0) return template;
  return (
    <>
      {template.slice(0, at)}
      {node}
      {template.slice(at + key.length + 2)}
    </>
  );
}

/** One ruled row, 48 tall: the label on the left, the value flush right, on one baseline. */
function Row({
  label,
  children,
  ref,
}: {
  label: string;
  children: React.ReactNode;
  ref?: React.Ref<HTMLDivElement>;
}) {
  return (
    <div ref={ref} className="flex min-h-12 items-baseline justify-between gap-4 border-b border-stroke py-3">
      <dt className="shrink-0 text-small text-ink-3">{label}</dt>
      <dd className="min-w-0 text-right text-body text-pretty text-ink tabular-nums">{children}</dd>
    </div>
  );
}

/**
 * A value the explorer does not show: EyeOff, "not shown" (always readable), then the 72 × 10 redaction bar (48 wide
 * below 360), hatched and outlined so it reads as masked, not as a loading skeleton.
 */
function NotShown({ index }: { index: number }) {
  const t = useT(twoViews);
  return (
    <span
      className="inline-flex items-center gap-2 text-ink-2"
      style={{ "--stagger": `${index * STAGGER_MS}ms` } as React.CSSProperties}
    >
      <EyeOff aria-hidden strokeWidth={1.75} className={cn("size-3.5 shrink-0", ICON)} />
      {/* self-baseline: the row aligns on the text, not on the icon's bottom edge (a flex box's baseline otherwise
          comes from its first item, the svg), so these rows stay 48 tall like the server card's. */}
      <span className="self-baseline">{t("v.notShown")}</span>
      <span
        aria-hidden
        data-slot="redaction-bar"
        className={cn(
          // 48 wide below 360: at 320 the KK row ("Алушы", "көрсетілмейді") with a 72 bar is wider than the card.
          "block h-2.5 w-12 shrink-0 origin-left rounded-[4px] bg-[repeating-linear-gradient(135deg,var(--stroke-strong)_0_2px,transparent_2px_5px)] ring-1 ring-stroke-strong ring-inset min-[360px]:w-18",
          BAR,
        )}
      />
    </span>
  );
}

/** A card's head: a 16 px icon, level with the title's first line when the title wraps (RU at 390), and the title. */
function CardHead({ id, icon: Icon, children }: { id: string; icon: typeof Server; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2">
      <span aria-hidden className="flex h-[1lh] shrink-0 items-center text-h3">
        <Icon className="size-4 text-ink-2" />
      </span>
      <h3 id={id} className="text-h3">
        {children}
      </h3>
    </div>
  );
}

/**
 * The creator's server: what it recorded for pass 1001. The rows stay at the top, level with the explorer card's;
 * the short txid in the last row is the same transaction as the explorer's full one (README §3: txids stay for the
 * books). The note on what else the server keeps, and what it never sees, follows the rows.
 */
function ServerCard() {
  const t = useT(twoViews);
  const fallback = useFallbackLang();
  return (
    <GlassCard
      as="article"
      variant="solid"
      spotlight={false}
      aria-labelledby="zcash-server"
      className="flex min-w-0 flex-col gap-4 p-4 lg:p-6"
    >
      <CardHead id="zcash-server" icon={Server}>
        {t("leftH")}
      </CardHead>
      <dl className="border-t border-stroke">
        <Row label={t("r.pass")}>{PROOF.pass.number}</Row>
        <Row label={t("r.plan")}>
          {PLAN_NAME} · <Tenge kzt={PROOF.pass.kzt} />
        </Row>
        <Row label={t("r.amount")}>
          {/* Gold: this money really landed (contract §Money). The only gold in the section. */}
          <Money zec={PROOF.pass.zec} unit="TAZ" confirmed />
        </Row>
        <Row label={t("r.paidTo")}>{t("v.paidTo", { number: PROOF.pass.number })}</Row>
        <Row label={t("r.seen")}>{t("v.seen")}</Row>
        <Row label={t("r.txShort")}>
          <span className="text-mono">{shortTxid(PROOF.pass.txid)}</span>
        </Row>
      </dl>
      <p lang={fallback("serverNote")} className="text-small text-pretty text-ink-3">
        {t("serverNote")}
      </p>
    </GlassCard>
  );
}

/**
 * The txid in groups of 4 for reading (contract §Type: mono values break into groups of 4 for display only). The gaps
 * are margins and the break points <wbr>, not characters, so a hand selection still copies the raw 64 characters.
 */
function GroupedTxid({ txid }: { txid: string }) {
  const groups = txid.match(/.{1,4}/g) ?? [txid];
  return (
    <>
      {groups.map((g, i) => (
        <span key={i}>
          <span className={i < groups.length - 1 ? "mr-[0.4ch]" : undefined}>{g}</span>
          {i < groups.length - 1 && <wbr />}
        </span>
      ))}
    </>
  );
}

/** The public explorer: the same transaction, shielded. Arms its redaction bars and draws them once in view. */
function ExplorerCard() {
  const t = useT(twoViews);
  const s = useT(shared);
  const ref = useRef<HTMLDivElement>(null);
  const lastHidden = useRef<HTMLDivElement>(null);
  const inView = useInView(lastHidden, DRAW_WHEN);
  const href = explorerTxUrl(PROOF.pass.txid, "testnet");

  // Decide once, on scroll: arm while the card is out of sight within half a viewport below the fold; give up for
  // good once it is on screen (it stays drawn). Nothing happens at load, so a page nobody scrolls, a full-page shot
  // included, shows the drawn bars. Never under reduced motion. The attribute is set on the DOM, not in state: React
  // never touches it, and nothing re-renders.
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const stop = () => window.removeEventListener("scroll", onScroll);
    function onScroll() {
      const top = el!.getBoundingClientRect().top;
      const vh = window.innerHeight;
      if (top < vh) return stop();
      if (top < vh * ARM_BAND) {
        el!.setAttribute("data-redact-armed", "");
        stop();
      }
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    return stop;
  }, []);

  return (
    <div ref={ref} data-redact-drawn={inView ? "" : undefined} className="grid min-w-0">
      <GlassCard
        as="article"
        variant="solid"
        spotlight={false}
        aria-labelledby="zcash-explorer"
        className="flex min-w-0 flex-col gap-4 p-4 lg:p-6"
      >
        <CardHead id="zcash-explorer" icon={Globe}>
          {t("rightH")}
        </CardHead>
        <dl className="border-t border-stroke">
          <Row label={t("r.type")}>
            <span className="inline-flex items-center gap-1.5">
              <Shield aria-hidden strokeWidth={1.75} className="size-3.5 shrink-0 text-ink-2" />
              <span className="self-baseline">{t("v.shielded")}</span>
            </span>
          </Row>
          <Row label={t("r.sender")}>
            <NotShown index={0} />
          </Row>
          <Row label={t("r.amount")}>
            <NotShown index={1} />
          </Row>
          <Row ref={lastHidden} label={t("r.receiver")}>
            <NotShown index={2} />
          </Row>
          <Row label={t("r.fee")}>
            <Money zec={FEE_ZEC} unit="TAZ" size="inherit" />
          </Row>
          {/* README §3: version 6, an Ironwood bundle of 2 actions, as for every live transaction of 19 Dec. */}
          <Row label={t("r.pool")}>{t("v.pool")}</Row>
        </dl>
        <CopyField label={t("r.tx")} value={PROOF.pass.txid} kind="text" display={<GroupedTxid txid={PROOF.pass.txid} />} />
        {href && (
          <Button asChild variant="secondary" className="h-11 w-full gap-1.5 sm:h-11">
            <a href={href} target="_blank" rel="noopener noreferrer">
              {t("check")}
              <ArrowUpRight aria-hidden className="size-3.5" />
              <span className="sr-only"> ({s("newTab")})</span>
            </a>
          </Button>
        )}
      </GlassCard>
    </div>
  );
}

const FACTS = ["f1", "f2", "f3", "f4"] as const;

export function TwoViews() {
  const t = useT(twoViews);
  const s = useT(shared);
  const fallback = useFallbackLang();

  return (
    <Section
      id="zcash"
      label={t("label")}
      title={t("h2")}
      lead={<span lang={fallback("lead")}>{t("lead")}</span>}
      // Below 1024 the cards are one 680 column, centred: the heading sits on the same column.
      headClassName="max-lg:mx-auto max-lg:w-full max-lg:max-w-read"
    >
      {/* Row A: the two cards, equal height; row B: the fee note under the explorer card. */}
      <div className="mx-auto grid w-full max-w-read gap-4 lg:max-w-none lg:grid-cols-2 lg:gap-x-6">
        <ServerCard />
        <ExplorerCard />
        {/* The unit takes the sentence's colour and weight: in a footnote the fee should not stand out. */}
        <p lang={fallback("foot")} className="text-small text-pretty text-ink-3 lg:col-start-2 [&_[data-slot=money]_span]:font-normal [&_[data-slot=money]_span]:text-inherit">
          {fill(t("foot"), "fee", <Money zec={FEE_ZEC} unit="TAZ" size="inherit" />)}
        </p>
      </div>

      {/* Row C: four facts; row D: the protocols under the hood and the docs. */}
      <div className="mx-auto grid w-full max-w-read gap-6 lg:max-w-none">
        {/* 1280 and up: one row, the bodies on one line across the cards (subgrid) even when a heading wraps. */}
        <ul role="list" className="grid gap-3 lg:grid-cols-2 lg:gap-6 xl:grid-cols-4 xl:grid-rows-[auto_1fr]">
          {FACTS.map((f) => (
            <GlassCard
              key={f}
              as="li"
              variant="solid"
              spotlight={false}
              className="grid content-start gap-2 p-4 lg:min-h-40 lg:p-6 xl:row-span-2 xl:grid-rows-subgrid"
            >
              <h3 className="text-h3">{t(`${f}.h`)}</h3>
              <p lang={fallback(`${f}.b`)} className="text-small">
                {t(`${f}.b`)}
              </p>
            </GlassCard>
          ))}
        </ul>
        <div className="grid justify-items-start gap-3">
          {/* Not mono: the contract keeps Geist Mono for addresses, txids, memos and code. */}
          <p lang={fallback("hood")} className="text-small text-ink-3">
            {t("hood")}
          </p>
          <Button asChild variant="link" className="min-h-11 gap-1.5 text-small font-normal lg:min-h-0">
            <a href={DOCS.zcash} target="_blank" rel="noopener noreferrer">
              {t("link")}
              <ArrowUpRight aria-hidden className="size-3.5" />
              <span className="sr-only"> ({s("newTab")})</span>
            </a>
          </Button>
        </div>
      </div>
    </Section>
  );
}
