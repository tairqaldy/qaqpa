"use client";

// Section 08: the FAQ, grouped by who asks (.loop/web/landing-spec.md §9). At 1024 and up the left column
// (label, title, group nav, ask the bot) sticks under the header while four groups of questions scroll
// past; the nav marks the group under the reading line. Below 1024: one column, the nav as a chip row that
// scrolls sideways (not sticky), and an ask card with a full-width bot button at the end.
// Accordion: 180 ms height on Radix's content-height variable, the Plus turns 45° in 140 ms; with reduced
// motion the height snaps and the icon swaps without turning.

import { Fragment, useEffect, useState } from "react";
import Link from "next/link";
import { Accordion as AccordionPrimitive } from "radix-ui";
import { ArrowUpRight, Plus, Send } from "lucide-react";
import { BOT_URL } from "@/components/content/links";
import { GlassCard } from "@/components/primitives/glass-card";
import { Money } from "@/components/primitives/money";
import { Section } from "@/components/primitives/section";
import { Accordion, AccordionContent, AccordionItem } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { useLang, useT } from "@/lib/i18n";
import { common } from "@/lib/i18n/common";
import { faq } from "@/lib/i18n/landing/faq";
import { shared } from "@/lib/i18n/landing/shared";
import { cn } from "@/lib/utils";

type QKey = keyof typeof faq.en.q;
type GroupId = keyof typeof faq.en.g;

const GROUPS: readonly { id: GroupId; items: readonly QKey[] }[] = [
  { id: "paying", items: ["realMoney", "lawKz", "wallet", "speed", "short", "ends"] },
  { id: "creators", items: ["spend", "run", "esep"] },
  { id: "deals", items: ["custody", "noDelivery", "fee"] },
  { id: "privacy", items: ["whoKnows", "links"] },
];
const GROUP_IDS = GROUPS.map((g) => g.id);

/** Accordion values in kebab case: realMoney → "real-money". */
const value = (k: QKey) => k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);

/** The group heading's id, the nav's anchor. */
const anchor = (id: GroupId) => `faq-${id}`;

/**
 * The reading line, in px from the top of the viewport: the 64 px header, the 96 px a jump leaves above a
 * heading (scroll-mt-24), and some slack. The active group is the last one whose heading is above it.
 */
const LINE = 160;

/**
 * Which group is being read. An IntersectionObserver watches the headings cross LINE: its root runs from far above
 * the page down to LINE, so every heading above the line counts as intersecting and any jump across it (scrollbar
 * drag, find in page, an instant scrollTo) fires, not only a scroll that lands a heading inside a thin band.
 */
function useActiveGroup(): GroupId {
  const [active, setActive] = useState<GroupId>(GROUP_IDS[0]);
  useEffect(() => {
    const heads = GROUP_IDS.map((id) => document.getElementById(anchor(id))).filter((el): el is HTMLElement => el !== null);
    if (heads.length === 0 || typeof IntersectionObserver === "undefined") return;
    const pick = () => {
      let cur = GROUP_IDS[0];
      GROUP_IDS.forEach((id, i) => {
        if (heads[i] && heads[i].getBoundingClientRect().top <= LINE) cur = id;
      });
      setActive(cur);
    };
    let io: IntersectionObserver | null = null;
    const watch = () => {
      io?.disconnect();
      io = new IntersectionObserver(pick, { rootMargin: `100000px 0px ${Math.min(0, LINE - window.innerHeight)}px 0px` });
      heads.forEach((h) => io?.observe(h));
    };
    watch();
    window.addEventListener("resize", watch);
    return () => {
      io?.disconnect();
      window.removeEventListener("resize", watch);
    };
  }, []);
  return active;
}

/** "… at least {min}, …" with each {token} replaced by a node. Unknown tokens stay as text. */
function rich(text: string, parts: Partial<Record<string, React.ReactNode>>) {
  return text.split(/(\{\w+\})/).map((piece, i) => {
    const m = /^\{(\w+)\}$/.exec(piece);
    const node = m ? parts[m[1]] : undefined;
    return <Fragment key={i}>{node ?? piece}</Fragment>;
  });
}

/**
 * The question row: 56 px or taller, the question in body 500, a Plus that turns into a cross. -mx-3 px-3 keeps
 * the text aligned and gives the focus ring 12 px of room; the inset offset keeps it off the row dividers.
 */
function Question({ children }: { children: React.ReactNode }) {
  return (
    // h4: the group titles are h3 under the section's h2.
    <AccordionPrimitive.Header asChild>
      <h4 className="flex">
        <AccordionPrimitive.Trigger className="group/q -mx-3 flex min-h-14 flex-1 items-center justify-between gap-4 rounded-chip px-3 py-3 text-left text-body font-medium text-ink focus-visible:-outline-offset-4">
          <span className="min-w-0">{children}</span>
          <Plus
            aria-hidden
            className="size-4 shrink-0 text-ink-2 transition-[rotate,color] duration-[140ms] ease-q group-hover/q:text-ink group-data-[state=open]/q:rotate-45 group-data-[state=open]/q:text-ink motion-reduce:transition-none"
          />
        </AccordionPrimitive.Trigger>
      </h4>
    </AccordionPrimitive.Header>
  );
}

/** "Open the bot": an external link with Send on the left and ArrowUpRight on the right. */
function BotButton({ className }: { className?: string }) {
  const t = useT(faq);
  const ts = useT(shared);
  return (
    <Button asChild variant="secondary" size="lg" className={className}>
      <a href={BOT_URL} target="_blank" rel="noopener noreferrer">
        <Send aria-hidden className="size-4" />
        {t("ctaBot")}
        <ArrowUpRight aria-hidden className="size-3.5 text-ink-2" />
        <span className="sr-only"> ({ts("newTab")})</span>
      </a>
    </Button>
  );
}

export function Faq() {
  const t = useT(faq);
  const tc = useT(common);
  const { lang } = useLang();
  const active = useActiveGroup();

  // KK answers fall back to RU: that text is marked lang="ru" so a screen reader switches voice (WCAG 3.1.2),
  // and the KK link names inside it are marked back as kk.
  const fellBack = (k: QKey) => lang === "kk" && !faq.kk.q?.[k]?.a;
  const kk = lang === "kk" ? "kk" : undefined;

  const parts: Partial<Record<QKey, Record<string, React.ReactNode>>> = {
    lawKz: { terms: <Link href="/terms" lang={kk}>{t("q.lawKz.terms")}</Link> },
    wallet: { start: <Link href="/start" lang={kk}>{tc("nav.start")}</Link> },
    spend: { deals: <a href={`#${anchor("deals")}`} lang={kk}>{t("g.deals")}</a> },
    fee: { min: <Money zec="0.0001" size="inherit" /> },
    whoKnows: { seeWho: <a href="#privacy">{t("q.whoKnows.seeWho")}</a> },
  };

  return (
    <Section id="faq" labelledBy="faq-title" divider>
      <div className="mx-auto grid w-full max-w-read min-w-0 grid-cols-1 gap-8 lg:max-w-none lg:grid-cols-12 lg:gap-6">
        {/* Left: sticks under the header from 1024 up. */}
        <div className="grid min-w-0 grid-cols-1 content-start lg:sticky lg:top-24 lg:col-span-4 lg:self-start">
          <p className="text-label">{t("label")}</p>
          <h2 id="faq-title" className="mt-3 text-display-2">
            {t("h2")}
          </h2>

          <nav aria-label={t("navLabel")} className="mt-6 min-w-0">
            <ul className="-mx-4 flex snap-x scroll-px-4 gap-2 overflow-x-auto px-4 py-1 sm:-mx-1 sm:scroll-px-1 sm:px-1 lg:m-0 lg:snap-none lg:flex-col lg:items-start lg:gap-0 lg:overflow-visible lg:p-0">
              {GROUPS.map(({ id }) => {
                const on = id === active;
                return (
                  <li key={id} className="shrink-0 snap-start">
                    <a
                      href={`#${anchor(id)}`}
                      aria-current={on ? "location" : undefined}
                      className={cn(
                        // Below 1024 the chips are a jump list, all alike; the active mark is for the sticky column.
                        "inline-flex h-11 items-center rounded-full border border-stroke px-4 text-small whitespace-nowrap text-ink-2 transition-colors duration-(--dur-ui) ease-q hover:text-ink",
                        "lg:-ml-2 lg:h-9 lg:rounded-chip lg:border-0 lg:px-2",
                        on ? "lg:text-ink" : "lg:text-ink-3",
                      )}
                    >
                      {t(`g.${id}`)}
                    </a>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="mt-8 hidden justify-items-start gap-3 lg:grid">
            <p className="text-body text-ink-2">{t("ask")}</p>
            <BotButton />
          </div>
        </div>

        {/* Right: the four groups. */}
        <div className="grid min-w-0 gap-12 lg:col-span-8">
          {GROUPS.map(({ id, items }, gi) => (
            <div key={id} className="grid gap-4">
              <h3 id={anchor(id)} className="scroll-mt-24 text-h3">
                {t(`g.${id}`)}
              </h3>
              <Accordion
                type="multiple"
                defaultValue={gi === 0 ? [value("realMoney")] : undefined}
                className={cn(
                  "border-y border-stroke",
                  "[&_[data-slot=accordion-content]]:duration-(--dur-ui) [&_[data-slot=accordion-content]]:ease-q",
                  "motion-reduce:[&_[data-slot=accordion-content]]:animate-none",
                )}
              >
                {items.map((k) => (
                  <AccordionItem key={k} value={value(k)}>
                    <Question>{t(`q.${k}.q`)}</Question>
                    <AccordionContent lang={fellBack(k) ? "ru" : undefined} className="max-w-160 pr-8 pb-4">
                      <p>{rich(t(`q.${k}.a`), parts[k] ?? {})}</p>
                    </AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </div>
          ))}

          <GlassCard variant="solid" spotlight={false} className="grid gap-3 p-4 sm:p-6 lg:hidden">
            <p className="text-body text-ink-2">{t("ask")}</p>
            <BotButton className="w-full" />
          </GlassCard>
        </div>
      </div>
    </Section>
  );
}
