"use client";

// /styleguide/flow/kit/deal-timeline (job D7, .loop/web/flow-spec.md §4.11): the Kepil deal's "What happens".
// - A service deal, a channel sale, and problems and endings: three cases each, on a dark and a light panel.
// - Every stage: pick a kind, a side and a stage (also ?kind=service|channel&side=buyer|seller&stage=<name>).
// - A poll adds a row: each tap moves a service deal one step, so the rise and the growing line can be watched.
// - Event labels: the 15 events in the page's language.
// The sample deals are built from mocks/deal-*.json (read only) and run through the real DealTimeline, so the rows
// are the ones the deal page shows. The "Released · the seller's page" case carries live testnet Kepil deal №1's
// amounts and payout transaction (README §6, docs/verify.md); every other transaction is a simulated one, labelled
// so by the chip. Nothing here calls the API.
// Query (read by PreviewFrame): ?now= moves the frozen clock; ?rm=1 forces reduced motion; ?lang=ru|kk.

import { Suspense, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, RotateCcw } from "lucide-react";
import { DealTimeline } from "@/components/deal/parts/deal-timeline";
import { PreviewFrame, useNow, usePreview } from "@/components/preview/preview-frame";
import { PublicShell } from "@/components/shell/public-shell";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { DealDTO, DealEventDTO, DealEventType, DealRole } from "@/lib/dto";
import { DEAL_EVENT_TYPES } from "@/lib/flow/deal-steps";
import { useT } from "@/lib/i18n";
import { dealTimeline } from "@/lib/i18n/flow/deal-timeline";
import { cn } from "@/lib/utils";
import channelMock from "@/mocks/deal-seller-awaiting-transfer.json";
import serviceMock from "@/mocks/deal-buyer-delivered.json";

/** 20 Dec 2026, 17:00 in Almaty: the frozen clock of this page. */
const FROZEN_NOW = Date.parse("2026-12-20T12:00:00Z");

/** Live testnet Kepil deal №1's payout (README §6, docs/verify.md). */
const LIVE_PAYOUT_TXID = "e06a17d994250c6aed7d88694ef6a1628a8dd0cba65078877002fa1bb0481483";
/** Demo mode's in-memory wallet names its transactions "sim-" + 32 hex (packages/core/src/mem-zecd.ts). */
const SIM_PAYOUT_TXID = "sim-85abed8e8612ad0479ee51cc11febfcb";
const SIM_REFUND_TXID = "sim-2b9e04c7d18f5a3360e1c9b7a4d25f80";

type Theme = "dark" | "light";
type Kind = "service" | "channel";
type Stage =
  | "offered" | "awaiting" | "seen" | "partial" | "held" | "delivered" | "received" | "sent" | "released"
  | "disputed" | "failed" | "refunding" | "refunded" | "cancelled" | "expired";

const STAGES: readonly Stage[] = [
  "offered", "awaiting", "seen", "partial", "held", "delivered", "received", "sent", "released",
  "disputed", "failed", "refunding", "refunded", "cancelled", "expired",
];
/** A channel sale has no "Delivered" step: the bot checks the hand-over instead. */
const stagesOf = (kind: Kind): readonly Stage[] => (kind === "service" ? STAGES : STAGES.filter((s) => s !== "delivered"));
/** The happy path, for the live section. */
const STORY: readonly Stage[] = ["offered", "awaiting", "seen", "held", "delivered", "received", "sent", "released"];

// ---------- sample deals (the server's DTO shape; the mocks are read only)

const SERVICE = serviceMock as DealDTO;
const CHANNEL = channelMock as DealDTO;
const ZERO = { zat: "0", zec: "0" };

/** Price, fee (1%), what the seller gets, half the price and a refund (the price minus the 0.0001 network fee). */
const AMOUNTS = {
  service: { price: "0.03", fee: "0.0003", gets: "0.0297", half: "0.015", refund: "0.0299", kzt: "9482.19" },
  channel: { price: "0.05", fee: "0.0005", gets: "0.0495", half: "0.025", refund: "0.0499", kzt: "15803.65" },
} as const;

/** "0.0297" → { zat: "2970000", zec: "0.0297" } */
function amount(zec: string) {
  const [whole, frac = ""] = zec.split(".");
  return { zat: String(BigInt(whole) * BigInt(100_000_000) + BigInt(frac.padEnd(8, "0"))), zec };
}

/** The sample's clock (UTC): 19 Dec 18:00 in Almaty the offer, 20 Dec the delivery and the payout. */
const AT = {
  offered: "2026-12-19T13:00:00Z",
  accepted: "2026-12-19T13:05:00Z",
  payBy: "2026-12-19T14:05:00Z",
  seen: "2026-12-19T13:09:00Z",
  funded: { service: "2026-12-19T13:12:00Z", channel: "2026-12-19T13:16:00Z" },
  delivered: "2026-12-20T05:40:00Z",
  acceptBy: "2026-12-22T05:40:00Z",
  buyerAccepted: "2026-12-20T07:10:00Z",
  ownerChecked: "2026-12-19T15:52:00Z",
  releaseSent: { service: "2026-12-20T07:30:00Z", channel: "2026-12-19T16:10:00Z" },
  released: { service: "2026-12-20T07:43:00Z", channel: "2026-12-19T16:23:00Z" },
  disputed: { service: "2026-12-20T07:12:00Z", channel: "2026-12-20T10:00:00Z" },
  refundSent: { service: "2026-12-20T09:30:00Z", channel: "2026-12-20T10:02:00Z" },
  refunded: { service: "2026-12-20T09:43:00Z", channel: "2026-12-20T10:15:00Z" },
  /** The deadline of a deal still running: 21 Dec, 12:00 in Almaty. */
  deliverBy: "2026-12-21T07:00:00Z",
  /** A deadline that passed: 20 Dec, 15:00 in Almaty. */
  pastDeliverBy: "2026-12-20T10:00:00Z",
} as const;

const ev = (type: DealEventType, at: string, extra: Partial<DealEventDTO> = {}): DealEventDTO => ({ at, type, ...extra });

/** A sample deal of this kind, seen from this side, at this stage. `note` is the seller's delivery note. */
function stageDeal(kind: Kind, side: DealRole, stageIn: Stage, note: string): DealDTO {
  const service = kind === "service";
  const stage = !service && stageIn === "delivered" ? "held" : stageIn;
  const base = service ? SERVICE : CHANNEL;
  const a = AMOUNTS[kind];
  const pastDeadline = stage === "cancelled" || (!service && (stage === "disputed" || stage === "refunding" || stage === "refunded"));
  const d: DealDTO = {
    ...base,
    role: side,
    status: "offered",
    terms: { ...base.terms, deliverBy: pastDeadline ? AT.pastDeliverBy : AT.deliverBy },
    price: { ...amount(a.price), kztInfo: a.kzt },
    fee: amount(a.fee),
    sellerGets: amount(a.gets),
    payTo: null,
    funded: ZERO,
    payBy: null,
    acceptBy: null,
    // The viewer gave an address in the bot: the seller when creating the deal, the buyer when accepting.
    myAddress: side === "seller" || stage !== "offered" ? (base.myAddress ?? "utest1sample") : null,
    payout: null,
    timeline: [ev("offered", AT.offered)],
    spendableInBlocks: null,
  };
  const push = (...events: DealEventDTO[]) => d.timeline.push(...events);
  const payLink = (zec: string) => ({ address: "utest1kepilsampledealaddress", uri: `zcash:utest1kepilsampledealaddress?amount=${zec}&memo=S2VwaWwgNw`, memo: "Kepil 7" });

  if (stage === "offered") return d;
  if (stage === "cancelled") {
    push(ev("cancelled", AT.pastDeliverBy, { note: "deadline passed" }));
    return { ...d, status: "cancelled" };
  }

  push(ev("accepted", AT.accepted));
  d.status = "awaiting_payment";
  d.payBy = AT.payBy;
  if (stage === "awaiting") return { ...d, payTo: side === "buyer" ? payLink(a.price) : null };
  if (stage === "expired") {
    push(ev("expired", AT.payBy));
    return { ...d, status: "expired" };
  }

  push(ev("payment_seen", AT.seen));
  if (stage === "partial") return side === "buyer" ? { ...d, payTo: payLink(a.half) } : { ...d, funded: amount(a.half) };
  if (stage === "seen") return d;

  push(ev("funded", AT.funded[kind]));
  d.funded = amount(a.price);
  d.status = service ? "in_progress" : "awaiting_transfer";
  d.spendableInBlocks = 6;
  if (stage === "held") return d;

  if (stage === "disputed") {
    if (service) push(ev("delivered", AT.delivered, { note }), ev("disputed", AT.disputed.service));
    else push(ev("disputed", AT.disputed.channel, { note: "seller still an admin at the deadline" }));
    return { ...d, status: "disputed" };
  }
  if (stage === "refunding" || stage === "refunded") {
    // A service: the buyer reported a problem and the operator refunded. A channel sale: the deadline passed with the
    // channel still the seller's, so Kepil refunds by itself.
    if (service) push(ev("delivered", AT.delivered, { note }), ev("disputed", AT.disputed.service));
    if (stage === "refunding") return { ...d, status: "refunding", payout: { kind: "refund", status: "pending", zec: a.refund, txid: null } };
    push(ev("refund_sent", AT.refundSent[kind], { txid: SIM_REFUND_TXID }), ev("refunded", AT.refunded[kind], { txid: SIM_REFUND_TXID }));
    return { ...d, status: "refunded", spendableInBlocks: null, payout: { kind: "refund", status: "confirmed", zec: a.refund, txid: SIM_REFUND_TXID } };
  }

  if (service) {
    push(ev("delivered", AT.delivered, { note }));
    d.status = "delivered";
    d.acceptBy = AT.acceptBy;
    if (stage === "delivered") return d;
    push(ev("buyer_accepted", AT.buyerAccepted));
  } else {
    push(ev("owner_checked", AT.ownerChecked, { note: "new owner: buyer" }));
  }
  d.status = "verified";
  d.spendableInBlocks = 2;
  if (stage === "received") return d;

  d.status = "releasing";
  if (stage === "failed") return { ...d, payout: { kind: "release", status: "failed", zec: a.gets, txid: null } };
  push(ev("release_sent", AT.releaseSent[kind], { txid: SIM_PAYOUT_TXID }));
  if (stage === "sent") return { ...d, spendableInBlocks: null, payout: { kind: "release", status: "sent", zec: a.gets, txid: SIM_PAYOUT_TXID } };
  push(ev("released", AT.released[kind], { txid: SIM_PAYOUT_TXID }));
  return { ...d, status: "released", spendableInBlocks: null, payout: { kind: "release", status: "confirmed", zec: a.gets, txid: SIM_PAYOUT_TXID } };
}

/** Live testnet Kepil deal №1 (a service): 0.02 TAZ in, 0.0198 TAZ to the seller, its real payout transaction. */
function liveDealOne(note: string): DealDTO {
  const d = stageDeal("service", "seller", "released", note);
  return {
    ...d,
    id: 1,
    price: { ...amount("0.02"), kztInfo: "" },
    fee: amount("0.0002"),
    sellerGets: amount("0.0198"),
    funded: amount("0.02"),
    payout: { kind: "release", status: "confirmed", zec: "0.0198", txid: LIVE_PAYOUT_TXID },
    timeline: d.timeline.map((e) => (e.txid ? { ...e, txid: LIVE_PAYOUT_TXID } : e)),
  };
}

// ---------- page

export default function DealTimelineKitPage() {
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
    <PreviewFrame area="kit" fixture="deal-timeline" query={query} now={FROZEN_NOW}>
      <Kit />
    </PreviewFrame>
  );
}

function Kit() {
  const t = useT(dealTimeline);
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
      <ServiceSection />
      <ChannelSection />
      <EndedSection />
      <StagesSection />
      <LiveSection />
      <LabelsSection />
    </div>
  );
}

/** One timeline as the deal page renders it. */
function Sample({ deal, headingAs = "h4" }: { deal: DealDTO; headingAs?: "h3" | "h4" }) {
  const now = useNow();
  return <DealTimeline deal={deal} now={now} headingAs={headingAs} />;
}

function ServiceSection() {
  const t = useT(dealTimeline);
  const note = t("kit.sample.deliveredNote");
  return (
    <KitSection id="service" code="DealTimeline · service" title={t("kit.service.title")} note={t("kit.service.note")}>
      {() => (
        <>
          <Case label={t("kit.service.held")}>
            <Sample deal={stageDeal("service", "buyer", "held", note)} />
          </Case>
          <Case label={t("kit.service.delivered")}>
            <Sample deal={stageDeal("service", "seller", "delivered", note)} />
          </Case>
          <Case label={t("kit.service.released")} note={t("kit.service.live")}>
            <Sample deal={liveDealOne(note)} />
          </Case>
        </>
      )}
    </KitSection>
  );
}

function ChannelSection() {
  const t = useT(dealTimeline);
  const note = t("kit.sample.deliveredNote");
  return (
    <KitSection id="channel" code="DealTimeline · tg_channel" title={t("kit.channel.title")} note={t("kit.channel.note")}>
      {() => (
        <>
          <Case label={t("kit.channel.seen")}>
            <Sample deal={stageDeal("channel", "seller", "seen", note)} />
          </Case>
          <Case label={t("kit.channel.handover")}>
            <Sample deal={stageDeal("channel", "buyer", "held", note)} />
          </Case>
          <Case label={t("kit.channel.disputed")}>
            <Sample deal={stageDeal("channel", "seller", "disputed", note)} />
          </Case>
        </>
      )}
    </KitSection>
  );
}

function EndedSection() {
  const t = useT(dealTimeline);
  const note = t("kit.sample.deliveredNote");
  return (
    <KitSection id="ended" code="DealTimeline · disputed | refunded | cancelled" title={t("kit.ended.title")} note={t("kit.ended.note")}>
      {() => (
        <>
          <Case label={t("kit.ended.disputed")}>
            <Sample deal={stageDeal("service", "buyer", "disputed", note)} />
          </Case>
          <Case label={t("kit.ended.refunded")} note={t("kit.ended.refundedNote")}>
            <Sample deal={stageDeal("service", "buyer", "refunded", note)} />
          </Case>
          <Case label={t("kit.ended.cancelled")}>
            <Sample deal={stageDeal("service", "buyer", "cancelled", note)} />
          </Case>
        </>
      )}
    </KitSection>
  );
}

// ---------- every stage

const isKind = (v: string | undefined): v is Kind => v === "service" || v === "channel";
const isSide = (v: string | undefined): v is DealRole => v === "buyer" || v === "seller";
const isStage = (v: string | undefined): v is Stage => STAGES.includes(v as Stage);

function StagesSection() {
  const t = useT(dealTimeline);
  const params = usePreview()?.params ?? {};
  const [kind, setKind] = useState<Kind>(isKind(params.kind) ? params.kind : "service");
  const [side, setSide] = useState<DealRole>(isSide(params.side) ? params.side : "buyer");
  const [stageRaw, setStage] = useState<Stage>(isStage(params.stage) ? params.stage : "held");
  const stage = stagesOf(kind).includes(stageRaw) ? stageRaw : "held";
  const deal = stageDeal(kind, side, stage, t("kit.sample.deliveredNote"));

  return (
    <KitSection
      id="stages"
      code="dealSteps() · dealEventRows()"
      title={t("kit.stages.title")}
      note={t("kit.stages.note")}
      action={
        <div className="grid w-full min-w-0 gap-4">
          <Control label={t("kit.stages.kind")}>
            <ToggleGroup type="single" value={kind} onValueChange={(v) => isKind(v) && setKind(v)} aria-label={t("kit.stages.kind")} className="w-full flex-wrap sm:w-fit">
              {(["service", "channel"] as const).map((k) => (
                <ToggleGroupItem key={k} value={k} className="flex-auto max-sm:h-11">
                  {t(`kit.stages.kinds.${k}`)}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </Control>
          <Control label={t("kit.stages.side")}>
            <ToggleGroup type="single" value={side} onValueChange={(v) => isSide(v) && setSide(v)} aria-label={t("kit.stages.side")} className="w-full flex-wrap sm:w-fit">
              {(["buyer", "seller"] as const).map((s) => (
                <ToggleGroupItem key={s} value={s} className="flex-auto max-sm:h-11">
                  {t(`kit.stages.sides.${s}`)}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </Control>
          <Control label={t("kit.stages.stage")}>
            <ToggleGroup type="single" value={stage} onValueChange={(v) => isStage(v) && setStage(v)} aria-label={t("kit.stages.stage")} className="w-full flex-wrap">
              {stagesOf(kind).map((s) => (
                <ToggleGroupItem key={s} value={s} className="flex-auto max-sm:h-11 sm:flex-none">
                  {t(`kit.stages.names.${s}`)}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </Control>
        </div>
      }
    >
      {() => (
        <Case label={`${t(`kit.stages.kinds.${kind}`)} · ${t(`kit.stages.sides.${side}`)} · ${t(`kit.stages.names.${stage}`)}`}>
          <Sample deal={deal} />
        </Case>
      )}
    </KitSection>
  );
}

function Control({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid min-w-0 gap-2">
      <p className="text-label">{label}</p>
      {children}
    </div>
  );
}

// ---------- a poll adds a row

function LiveSection() {
  const t = useT(dealTimeline);
  const [i, setI] = useState(1);
  const stage = STORY[i];
  const deal = stageDeal("service", "buyer", stage, t("kit.sample.deliveredNote"));
  const last = i === STORY.length - 1;
  return (
    <section id="live" aria-labelledby="live-h" className="grid min-w-0 scroll-mt-24 gap-6 border-t border-stroke pt-12">
      <header className="grid max-w-[44rem] min-w-0 content-start gap-2">
        <code className="font-mono text-label">Timeline · rise</code>
        <h2 id="live-h" className="text-h2">
          {t("kit.live.title")}
        </h2>
        <p className="prose-width text-small text-pretty">{t("kit.live.note")}</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button type="button" onClick={() => setI((n) => Math.min(STORY.length - 1, n + 1))} disabled={last} className="max-sm:h-11">
            {t("kit.live.next")}
            <ArrowRight aria-hidden />
          </Button>
          <Button type="button" variant="secondary" onClick={() => setI(1)} className="max-sm:h-11">
            <RotateCcw aria-hidden />
            {t("kit.live.reset")}
          </Button>
        </div>
        <p role="status" aria-live="polite" className="text-small tabular-nums">
          {t("kit.live.count", { n: i + 1, total: STORY.length, stage: t(`kit.stages.names.${stage}`) })}
        </p>
      </header>
      <div className="grid max-w-pay min-w-0">
        {/* One timeline that stays mounted, so a step adds rows instead of re-rendering a new list. */}
        <Sample deal={deal} headingAs="h3" />
      </div>
    </section>
  );
}

// ---------- event labels

function LabelsSection() {
  const t = useT(dealTimeline);
  return (
    <section id="labels" aria-labelledby="labels-h" className="grid min-w-0 scroll-mt-24 gap-6 border-t border-stroke pt-12">
      <header className="grid max-w-[44rem] min-w-0 content-start gap-2">
        <code className="font-mono text-label">DealEventType</code>
        <h2 id="labels-h" className="text-h2">
          {t("kit.labels.title")}
        </h2>
        <p className="prose-width text-small text-pretty">{t("kit.labels.note")}</p>
      </header>
      <div className="surface grid max-w-pay min-w-0 px-5 py-1 sm:px-6">
        <dl className="grid min-w-0">
          <div className="grid min-w-0 grid-cols-[minmax(0,9.5rem)_minmax(0,1fr)] gap-x-4 py-3 text-label">
            <dt>{t("kit.labels.code")}</dt>
            <dd>{t("kit.labels.label")}</dd>
          </div>
          {DEAL_EVENT_TYPES.map((type) => (
            <div key={type} className="grid min-w-0 grid-cols-[minmax(0,9.5rem)_minmax(0,1fr)] items-baseline gap-x-4 border-t border-stroke py-3">
              <dt className="min-w-0 font-mono text-small break-all">{type}</dt>
              <dd className="min-w-0 text-body text-pretty text-ink">{t(`events.${type}`)}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

// ---------- layout

/** One sample inside a panel: a label (and a line about the data), then the timeline. */
function Case({ label, note, children }: { label: string; note?: string; children: ReactNode }) {
  return (
    <div className="grid min-w-0 content-start gap-3 rounded-card border border-stroke p-3 sm:p-4">
      <h3 className="text-label">{label}</h3>
      {note && <p className="text-small text-pretty">{note}</p>}
      {children}
    </div>
  );
}

/** A section: its notes and controls on top, then the same cases on a dark and a light panel. */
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
        <p className="prose-width text-small text-pretty">{note}</p>
        {action && <div className="mt-2 flex min-w-0 flex-wrap items-center gap-2">{action}</div>}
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
  const t = useT(dealTimeline);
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
