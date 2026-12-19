"use client";

// /styleguide/flow/kit/deal-held (job D5, .loop/web/flow-spec.md §4.6, §4.7, §4.8, W43): the cards of the deal page
// while Kepil holds the money: held (a service), hand-over (a channel sale, and a username sale), delivered, and a
// reported problem with every bot note, each on the dark and the light theme, plus the entry motion of §4.6.
// The samples are built from mocks/deal-*.json (read only) and run through the real deriveDeal(), so each card is
// the one the deal page would pick. Nothing here calls the API.
// Query (read by PreviewFrame): ?now= moves the frozen clock; ?rm=1 forces reduced motion; ?lang=ru|kk switches every
// word.

import { Suspense, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, RotateCcw } from "lucide-react";
import { DeliveredCard } from "@/components/deal/parts/delivered-card";
import { HandoverCard } from "@/components/deal/parts/handover-card";
import { HeldCard, type HeldPartProps } from "@/components/deal/parts/held-card";
import { PROBLEM_NOTES, ProblemCard, type ProblemNoteKey } from "@/components/deal/parts/problem-card";
import { PreviewFrame, useNow, usePreview } from "@/components/preview/preview-frame";
import { PublicShell } from "@/components/shell/public-shell";
import { Button } from "@/components/ui/button";
import type { DealDTO, DealEventDTO } from "@/lib/dto";
import { deriveDeal } from "@/lib/flow/deal-view";
import { useT } from "@/lib/i18n";
import { dealHeld } from "@/lib/i18n/flow/deal-held";
import { cn } from "@/lib/utils";
import channelMock from "@/mocks/deal-seller-awaiting-transfer.json";
import deliveredMock from "@/mocks/deal-buyer-delivered.json";
import disputedMock from "@/mocks/deal-buyer-disputed.json";

/** 20 Dec 2026, 14:00 in Almaty: the frozen clock of this page. */
const FROZEN_NOW = Date.parse("2026-12-20T09:00:00Z");
const HOUR = 3_600_000;

type Theme = "dark" | "light";

// ---------- sample deals (the server's DTO shape; the mocks are read only)

const SERVICE = deliveredMock as DealDTO;
const CHANNEL = channelMock as DealDTO;
const DISPUTED = disputedMock as DealDTO;
const beforeDelivery = SERVICE.timeline.filter((e) => e.type !== "delivered");

function heldService(role: DealDTO["role"], blocks: number | null): DealDTO {
  return { ...SERVICE, role, status: "in_progress", acceptBy: null, spendableInBlocks: blocks, timeline: beforeDelivery };
}

function handover(role: DealDTO["role"], blocks: number | null): DealDTO {
  return { ...CHANNEL, role, spendableInBlocks: blocks };
}

const USERNAME: DealDTO = {
  ...CHANNEL,
  terms: {
    ...CHANNEL.terms,
    kind: "tg_username",
    assetRef: "@qaqpa_demo",
    what: "Username @qaqpa_demo moves to the buyer's account",
    acceptance: "bot_username_check",
  },
  asset: null,
};

/** The sample's notes are written in the page's language (on a live page they are the side's own words). */
function withNote(deal: DealDTO, type: DealEventDTO["type"], note: string): DealDTO {
  return { ...deal, timeline: deal.timeline.map((e) => (e.type === type ? { ...e, note } : e)) };
}

function delivered(role: DealDTO["role"], now: number, leftMs: number, note: string): DealDTO {
  return withNote({ ...SERVICE, role, acceptBy: new Date(now + leftMs).toISOString() }, "delivered", note);
}

function botDispute(note: string): DealDTO {
  const ev: DealEventDTO = { at: "2026-12-20T07:30:00Z", type: "disputed", note };
  return { ...CHANNEL, status: "disputed", spendableInBlocks: null, timeline: [...CHANNEL.timeline, ev] };
}

/** The bot's notes (word for word, as toDisputed writes them), then one the page doesn't know (shown as written). */
const BOT_NOTES = Object.entries(PROBLEM_NOTES) as readonly [string, ProblemNoteKey][];

// ---------- page

export default function DealHeldKitPage() {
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
    <PreviewFrame area="kit" fixture="deal-held" query={query} now={FROZEN_NOW}>
      <Kit />
    </PreviewFrame>
  );
}

function Kit() {
  const t = useT(dealHeld);
  const rm = usePreview()?.rm ?? false;
  return (
    <div className="mx-auto grid w-full max-w-landing min-w-0 grid-cols-1 gap-16 px-4 pt-12 pb-24 sm:px-6">
      <header className="grid max-w-[44rem] min-w-0 gap-3">
        <p className="text-label">{t("kit.eyebrow")}</p>
        <h1 className="text-h1">{t("kit.title")}</h1>
        <p className="prose-width text-lead">{t("kit.lead")}</p>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <Link
            href="/styleguide"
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
      <HeldSection />
      <HandoverSection />
      <DeliveredSection />
      <ProblemSection />
      <EnterSection />
    </div>
  );
}

/** One card as the deal page would render it: the view model picks the card from the sample. */
function Sample({ deal, render }: { deal: DealDTO; render: (p: HeldPartProps) => ReactNode }) {
  const now = useNow();
  const view = deriveDeal(deal, null, now);
  return <>{render({ deal, view, now })}</>;
}

function HeldSection() {
  const t = useT(dealHeld);
  return (
    <KitSection id="held" code="HeldCard" title={t("kit.held.title")} note={t("kit.held.note")}>
      {() => (
        <>
          <Case label={t("kit.held.buyer")}>
            <Sample deal={heldService("buyer", 6)} render={(p) => <HeldCard {...p} />} />
          </Case>
          <Case label={t("kit.held.seller")}>
            <Sample deal={heldService("seller", 0)} render={(p) => <HeldCard {...p} />} />
          </Case>
        </>
      )}
    </KitSection>
  );
}

function HandoverSection() {
  const t = useT(dealHeld);
  return (
    <KitSection id="handover" code="HandoverCard" title={t("kit.handover.title")} note={t("kit.handover.note")}>
      {() => (
        <>
          <Case label={t("kit.handover.seller")}>
            <Sample deal={handover("seller", 5)} render={(p) => <HandoverCard {...p} />} />
          </Case>
          <Case label={t("kit.handover.buyer")}>
            <Sample deal={handover("buyer", null)} render={(p) => <HandoverCard {...p} />} />
          </Case>
          <Case label={t("kit.handover.username")}>
            <Sample deal={USERNAME} render={(p) => <HandoverCard {...p} />} />
          </Case>
        </>
      )}
    </KitSection>
  );
}

function DeliveredSection() {
  const t = useT(dealHeld);
  const now = useNow();
  const note = t("kit.sample.deliveredNote");
  return (
    <KitSection id="delivered" code="DeliveredCard" title={t("kit.delivered.title")} note={t("kit.delivered.note")}>
      {() => (
        <>
          <Case label={t("kit.delivered.buyer")}>
            <Sample deal={delivered("buyer", now, 47 * HOUR, note)} render={(p) => <DeliveredCard {...p} />} />
          </Case>
          <Case label={t("kit.delivered.last")}>
            <Sample deal={delivered("buyer", now, 1.5 * HOUR, note)} render={(p) => <DeliveredCard {...p} />} />
          </Case>
          <Case label={t("kit.delivered.seller")}>
            <Sample deal={delivered("seller", now, 47 * HOUR, note)} render={(p) => <DeliveredCard {...p} />} />
          </Case>
        </>
      )}
    </KitSection>
  );
}

function ProblemSection() {
  const t = useT(dealHeld);
  const disputed = withNote(DISPUTED, "disputed", t("kit.sample.problemNote"));
  return (
    <KitSection id="problem" code="ProblemCard" title={t("kit.problem.title")} note={t("kit.problem.note")}>
      {() => (
        <>
          <Case label={t("kit.problem.buyer")}>
            <Sample deal={disputed} render={(p) => <ProblemCard {...p} />} />
          </Case>
          <Case label={t("kit.problem.seller")}>
            <Sample deal={{ ...disputed, role: "seller" }} render={(p) => <ProblemCard {...p} />} />
          </Case>
          {BOT_NOTES.map(([note, key]) => (
            <Case key={key} label={t("kit.problem.bot", { note: t(`kit.problem.names.${key}`) })}>
              <Sample deal={botDispute(note)} render={(p) => <ProblemCard {...p} />} />
            </Case>
          ))}
          <Case label={t("kit.problem.bot", { note: t("kit.problem.names.unknown") })}>
            <Sample deal={botDispute(t("kit.sample.unknownNote"))} render={(p) => <ProblemCard {...p} />} />
          </Case>
        </>
      )}
    </KitSection>
  );
}

function EnterSection() {
  const t = useT(dealHeld);
  const [round, setRound] = useState(0);
  return (
    <KitSection
      id="enter"
      code="HeldCard enter"
      title={t("kit.enter.title")}
      note={t("kit.enter.note")}
      action={
        <Button type="button" variant="secondary" onClick={() => setRound((n) => n + 1)}>
          <RotateCcw aria-hidden />
          {t("kit.enter.replay")}
        </Button>
      }
    >
      {() => (
        <Case label={t("kit.enter.case")}>
          <Sample deal={heldService("seller", 4)} render={(p) => <HeldCard key={round} {...p} enter={round > 0} />} />
        </Case>
      )}
    </KitSection>
  );
}

// ---------- layout

/** One sample inside a panel: a label, then the card. */
function Case({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid min-w-0 content-start gap-3 rounded-card border border-stroke p-3 sm:p-4">
      <p className="text-label">{label}</p>
      {children}
    </div>
  );
}

/** A section: its notes and controls on top, then the same cards on a dark and a light panel. */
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
  action?: ReactNode;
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
        {action && <div className="mt-2 flex flex-wrap items-center gap-2">{action}</div>}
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
  const t = useT(dealHeld);
  return (
    <div
      data-theme-panel={theme}
      className={cn(theme, "grid min-w-0 content-start gap-3 rounded-card border border-stroke bg-bg-2 p-3 text-ink sm:p-5")}
    >
      <p className="text-label">{t(theme === "dark" ? "kit.dark" : "kit.light")}</p>
      {children}
    </div>
  );
}
