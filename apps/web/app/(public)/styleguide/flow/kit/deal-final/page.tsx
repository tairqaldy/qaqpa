"use client";

// /styleguide/flow/kit/deal-final (job D6, .loop/web/flow-spec.md §4.9, §4.10, W2, W32, D3): the end of a Kepil deal.
// The received card and the payout line for a release and a refund in every payout status
// (components/deal/parts/payout-card.tsx), a payout that failed, the final cards for both sides
// (components/deal/parts/final-card.tsx) and the receipt (components/deal/parts/deal-receipt.tsx), each on a dark
// and a light panel. Every card gets its view from the real deriveDeal(), so what shows here is what the deal page
// shows for the same DTO. The release samples carry the amounts and the payout txid of the team's live testnet
// Kepil deal №1 (README §6, docs/verify.md); their terms and times are made up. Refund txids are simulated (not
// 64 hex characters), so their chips say so and link nowhere. No API call, no canvas.
// Query (read by PreviewFrame): ?lang=ru|kk switches every word; ?rm=1 forces reduced motion (no sheen).

import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, RotateCcw } from "lucide-react";
import { DealReceipt } from "@/components/deal/parts/deal-receipt";
import { FinalCard } from "@/components/deal/parts/final-card";
import { PayoutCard } from "@/components/deal/parts/payout-card";
import { PreviewFrame, useNow, usePreview } from "@/components/preview/preview-frame";
import { PublicShell } from "@/components/shell/public-shell";
import { Button } from "@/components/ui/button";
import type { DealDTO, DealEventDTO, DealRole, DealStatus } from "@/lib/dto";
import { deriveDeal } from "@/lib/flow/deal-view";
import { useT } from "@/lib/i18n";
import { dealFinal } from "@/lib/i18n/flow/deal-final";
import { cn } from "@/lib/utils";

/** 20 Dec 2026, 14:00 in Almaty: the frozen clock of this page. */
const FROZEN_NOW = Date.parse("2026-12-20T09:00:00Z");

/** Live Kepil deal №1's payout to the seller (README §6, docs/verify.md). */
const LIVE_RELEASE_TXID = "e06a17d994250c6aed7d88694ef6a1628a8dd0cba65078877002fa1bb0481483";
/** Not a transaction: not 64 hex characters, so the chip reads "Simulated, not on chain" and has no link. */
const SIMULATED_REFUND_TXID = "SIMULATEDrefund7";
/** Made up, in the shape of a unified testnet address. */
const SELLER_ADDRESS =
  "utest1uauvt7txunf9zeu2qyrzv0pa5uvwjlq9a369s5wjpyxexjcypqddr7ce6yv349n4q68g0xqraltvuvg6c8e6dq3npdtexzfdusq4jcyy9d0qhhag7gctfnw0v2vc796rxxzs0es";
const BUYER_ADDRESS =
  "utest15feryxhrdz9m6y09mr8wrerwzgj6f8ntxvhxyrdlm5aahn0t09nl4ujy8624fl6zy54klay937yrnujckpak28lrdjg0eel92ue3gm36kcwf9tfwwqltsjqf6h5graeeeex7erv";

const zec = (zat: number) => ({ zat: String(zat), zec: (zat / 1e8).toFixed(8).replace(/\.?0+$/, "") });
type Payout = NonNullable<DealDTO["payout"]>;

// ---------- the release: a service deal with live deal №1's amounts (0.02 in, 0.0002 fee, 0.0198 to the seller)

const RELEASE_EVENTS: DealEventDTO[] = [
  { at: "2026-12-19T06:10:00Z", type: "offered" },
  { at: "2026-12-19T06:14:00Z", type: "accepted" },
  { at: "2026-12-19T06:20:00Z", type: "payment_seen" },
  { at: "2026-12-19T06:22:00Z", type: "funded" },
  { at: "2026-12-19T08:40:00Z", type: "delivered" },
  { at: "2026-12-19T09:05:00Z", type: "buyer_accepted" },
  { at: "2026-12-19T09:31:00Z", type: "release_sent", txid: LIVE_RELEASE_TXID },
  { at: "2026-12-19T09:44:00Z", type: "released", txid: LIVE_RELEASE_TXID },
];

function release(o: { status: DealStatus; role: DealRole; payout: Omit<Payout, "kind" | "zec"> | null; blocks?: number | null }): DealDTO {
  const upTo: Partial<Record<DealStatus, number>> = { verified: 6, releasing: o.payout?.txid ? 7 : 6, released: 8 };
  return {
    testnet: true,
    demo: false,
    id: 1,
    role: o.role,
    status: o.status,
    terms: {
      kind: "service",
      assetRef: null,
      what: "Logo for a coffee shop: three drafts and the final files",
      deliverBy: "2026-12-20T15:00:00Z",
      acceptance: "buyer_confirms",
      lang: "en",
    },
    asset: null,
    price: { ...zec(2_000_000), kztInfo: "" },
    fee: zec(20_000),
    sellerGets: zec(1_980_000),
    payTo: null,
    funded: zec(2_000_000),
    payBy: "2026-12-19T07:10:00Z",
    acceptBy: null,
    myAddress: o.role === "seller" ? SELLER_ADDRESS : BUYER_ADDRESS,
    payout: o.payout ? { kind: "release", zec: "0.0198", ...o.payout } : null,
    spendableInBlocks: o.blocks ?? null,
    timeline: RELEASE_EVENTS.slice(0, upTo[o.status] ?? RELEASE_EVENTS.length),
  };
}

// ---------- the refund: a channel sale whose ownership didn't move by the deadline (made up)

const REFUND_EVENTS: DealEventDTO[] = [
  { at: "2026-12-18T11:20:00Z", type: "offered" },
  { at: "2026-12-18T11:24:00Z", type: "accepted" },
  { at: "2026-12-18T11:27:00Z", type: "payment_seen" },
  { at: "2026-12-18T11:41:00Z", type: "funded" },
  { at: "2026-12-19T15:00:00Z", type: "expired", note: "ownership didn't move by the deadline" },
  { at: "2026-12-19T15:01:00Z", type: "refund_sent", txid: SIMULATED_REFUND_TXID },
  { at: "2026-12-19T15:14:00Z", type: "refunded", txid: SIMULATED_REFUND_TXID },
];

function refund(o: {
  status: DealStatus;
  role: DealRole;
  payout: Omit<Payout, "kind" | "zec"> | null;
  /** What Kepil sends back; default what arrived minus the 0.0001 network fee. */
  backZat?: number;
  blocks?: number | null;
}): DealDTO {
  const upTo: Partial<Record<DealStatus, number>> = { refunding: o.payout?.txid ? 6 : 5, refunded: 7 };
  return {
    testnet: true,
    demo: false,
    id: 7,
    role: o.role,
    status: o.status,
    terms: {
      kind: "tg_channel",
      assetRef: "@demo_channel",
      what: "Channel @demo_channel with its username; ownership moves to the buyer",
      deliverBy: "2026-12-19T15:00:00Z",
      acceptance: "bot_owner_check",
      lang: "en",
    },
    asset: { ref: "@demo_channel", title: "Demo Channel", members: 1240, ownerIsSeller: true, botIsAdmin: true },
    price: { ...zec(5_000_000), kztInfo: "15803.65" },
    fee: zec(50_000),
    sellerGets: zec(4_950_000),
    payTo: null,
    funded: zec(5_000_000),
    payBy: "2026-12-18T12:24:00Z",
    acceptBy: null,
    myAddress: o.role === "seller" ? SELLER_ADDRESS : BUYER_ADDRESS,
    payout: o.payout ? { kind: "refund", zec: zec(o.backZat ?? 4_990_000).zec, ...o.payout } : null,
    spendableInBlocks: o.blocks ?? null,
    timeline: REFUND_EVENTS.slice(0, upTo[o.status] ?? REFUND_EVENTS.length),
  };
}

// ---------- deals that ended without money (made up)

const CANCELLED_BASE = release({ status: "cancelled", role: "buyer", payout: null });
const CANCELLED: DealDTO = {
  ...CANCELLED_BASE,
  id: 9,
  funded: zec(0),
  payBy: null,
  myAddress: null,
  // The offer closed 2 h 30 min before its deadline, as the server's sweep closes it (dealDeadlines, note word for word).
  terms: { ...CANCELLED_BASE.terms, deliverBy: "2026-12-19T15:00:00Z" },
  timeline: [
    { at: "2026-12-18T15:00:00Z", type: "offered" },
    { at: "2026-12-19T12:30:00Z", type: "cancelled", note: "deadline too close to accept" },
  ],
};

/** A side declined in the bot (declineDeal writes no note). */
const DECLINED: DealDTO = {
  ...CANCELLED,
  id: 10,
  timeline: [
    { at: "2026-12-18T15:00:00Z", type: "offered" },
    { at: "2026-12-18T16:20:00Z", type: "cancelled" },
  ],
};

const EXPIRED: DealDTO = {
  ...release({ status: "expired", role: "seller", payout: null }),
  id: 11,
  funded: zec(0),
  payBy: "2026-12-19T10:30:00Z",
  timeline: [
    { at: "2026-12-19T09:10:00Z", type: "offered" },
    { at: "2026-12-19T09:30:00Z", type: "accepted" },
    { at: "2026-12-19T10:30:00Z", type: "expired" },
  ],
};

const SAMPLES = {
  received: release({ status: "verified", role: "seller", payout: null, blocks: 4 }),
  pending: release({ status: "releasing", role: "seller", payout: { status: "pending", txid: null }, blocks: 6 }),
  noCount: release({ status: "releasing", role: "buyer", payout: { status: "pending", txid: null }, blocks: null }),
  ready: release({ status: "releasing", role: "seller", payout: { status: "pending", txid: null }, blocks: 0 }),
  sent: release({ status: "releasing", role: "seller", payout: { status: "sent", txid: LIVE_RELEASE_TXID } }),
  confirmed: release({ status: "releasing", role: "buyer", payout: { status: "confirmed", txid: LIVE_RELEASE_TXID } }),
  refundPending: refund({ status: "refunding", role: "buyer", payout: { status: "pending", txid: null }, blocks: 3 }),
  refundSent: refund({ status: "refunding", role: "buyer", payout: { status: "sent", txid: SIMULATED_REFUND_TXID } }),
  refundConfirmed: refund({ status: "refunding", role: "seller", payout: { status: "confirmed", txid: SIMULATED_REFUND_TXID } }),
  refundNoFee: refund({ status: "refunding", role: "buyer", payout: { status: "pending", txid: null }, backZat: 5_000_000, blocks: 3 }),
  failedRelease: release({ status: "releasing", role: "seller", payout: { status: "failed", txid: null } }),
  failedRefund: refund({ status: "refunding", role: "buyer", payout: { status: "failed", txid: null } }),
  releasedSeller: release({ status: "released", role: "seller", payout: { status: "confirmed", txid: LIVE_RELEASE_TXID } }),
  releasedBuyer: release({ status: "released", role: "buyer", payout: { status: "confirmed", txid: LIVE_RELEASE_TXID } }),
  refundedBuyer: refund({ status: "refunded", role: "buyer", payout: { status: "confirmed", txid: SIMULATED_REFUND_TXID } }),
  refundedSeller: refund({ status: "refunded", role: "seller", payout: { status: "confirmed", txid: SIMULATED_REFUND_TXID } }),
  cancelled: CANCELLED,
  declined: DECLINED,
  expired: EXPIRED,
} satisfies Record<string, DealDTO>;

type SampleId = keyof typeof SAMPLES;
type CaseKey = keyof (typeof dealFinal)["en"]["kit"]["cases"];
type Theme = "dark" | "light";

const PAYOUT_CASES: { id: SampleId; label: CaseKey }[] = [
  { id: "received", label: "received" },
  { id: "pending", label: "pending" },
  { id: "noCount", label: "noCount" },
  { id: "ready", label: "ready" },
  { id: "sent", label: "sent" },
  { id: "confirmed", label: "confirmed" },
  { id: "refundPending", label: "refundPending" },
  { id: "refundSent", label: "refundSent" },
  { id: "refundConfirmed", label: "refundConfirmed" },
  { id: "refundNoFee", label: "refundNoFee" },
];
const FAILED_CASES: { id: SampleId; label: CaseKey }[] = [
  { id: "failedRelease", label: "failedRelease" },
  { id: "failedRefund", label: "failedRefund" },
];
const FINAL_CASES: { id: SampleId; label: CaseKey }[] = [
  { id: "releasedSeller", label: "releasedSeller" },
  { id: "releasedBuyer", label: "releasedBuyer" },
  { id: "refundedBuyer", label: "refundedBuyer" },
  { id: "refundedSeller", label: "refundedSeller" },
  { id: "cancelled", label: "cancelled" },
  { id: "declined", label: "declined" },
  { id: "expired", label: "expired" },
];

export default function DealFinalKitPage() {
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
    <PreviewFrame area="kit" fixture="deal-final" query={query} now={FROZEN_NOW}>
      <Kit />
    </PreviewFrame>
  );
}

function Kit() {
  const t = useT(dealFinal);
  const rm = usePreview()?.rm ?? false;
  const now = useNow();
  const settled = useSettle();
  const local = useLocalSample();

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

      <KitSection id="payout" code="PayoutCard · received · payout" title={t("kit.payout.title")} note={t("kit.payout.note")} stack>
        {() => (
          <div className="grid min-w-0 gap-4 md:grid-cols-2">
            {PAYOUT_CASES.map(({ id, label }) => (
              <Case key={id} label={t(`kit.cases.${label}`)}>
                <PayoutCard deal={local(id)} view={deriveDeal(local(id), null, now)} withChip headingAs="h3" />
              </Case>
            ))}
          </div>
        )}
      </KitSection>

      <KitSection id="failed" code="PayoutCard · payoutFailed" title={t("kit.failed.title")} note={t("kit.failed.note")}>
        {() => (
          <div className="grid min-w-0 gap-4">
            {FAILED_CASES.map(({ id, label }) => (
              <Case key={id} label={t(`kit.cases.${label}`)}>
                <PayoutCard deal={local(id)} view={deriveDeal(local(id), null, now)} withChip headingAs="h3" />
              </Case>
            ))}
          </div>
        )}
      </KitSection>

      <KitSection
        id="final"
        code="FinalCard · released · refunded · cancelled · expired"
        title={t("kit.final.title")}
        note={t("kit.final.note")}
        stack
        action={
          <Button type="button" variant="secondary" onClick={settled.replay} disabled={rm}>
            <RotateCcw aria-hidden />
            {t("kit.final.replay")}
          </Button>
        }
      >
        {() => (
          <div className="grid min-w-0 gap-4 md:grid-cols-2">
            {FINAL_CASES.map(({ id, label }) => (
              <Case key={id} label={t(`kit.cases.${label}`)}>
                <FinalCard
                  deal={local(id)}
                  view={deriveDeal(local(id), null, now)}
                  settled={settled.on}
                  now={now}
                  withChip
                  headingAs="h3"
                />
              </Case>
            ))}
          </div>
        )}
      </KitSection>

      <KitSection id="receipt" code="DealReceipt · ReceiptCard" title={t("kit.receipt.title")} note={t("kit.receipt.note")}>
        {() => (
          <div className="grid min-w-0 gap-4">
            <Case label={t("kit.cases.receiptRelease")}>
              <DealReceipt deal={local("releasedSeller")} view={deriveDeal(local("releasedSeller"), null, now)} titleAs="h4" />
            </Case>
            <Case label={t("kit.cases.receiptRefund")}>
              <DealReceipt deal={local("refundedBuyer")} view={deriveDeal(local("refundedBuyer"), null, now)} titleAs="h4" />
            </Case>
          </div>
        )}
      </KitSection>
    </div>
  );
}

/** A sample with its terms in the page's language (a real deal's `terms.what` is in the deal's own language). */
function useLocalSample(): (id: SampleId) => DealDTO {
  const t = useT(dealFinal);
  return (id) => {
    const deal = SAMPLES[id];
    const what = t(deal.terms.kind === "service" ? "kit.samples.service" : "kit.samples.channel");
    return { ...deal, terms: { ...deal.terms, what, lang: t.lang } };
  };
}

/**
 * The gold amounts as the deal screen settles them: white while the vault plays (about 900 ms), then gold with one
 * sheen. `replay` runs that again; on first render the amounts are already settled.
 */
function useSettle(): { on: boolean; replay: () => void } {
  const [on, setOn] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const replay = () => {
    if (timer.current) clearTimeout(timer.current);
    setOn(false);
    timer.current = setTimeout(() => setOn(true), 900);
  };
  return { on, replay };
}

// ---------- layout

/** One sample inside a panel: a label, then the part. */
function Case({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid min-w-0 content-start gap-3 rounded-card border border-stroke p-3 sm:p-4">
      <p className="text-label">{label}</p>
      {children}
    </div>
  );
}

/** A section: its notes and controls on top, then the same parts on a dark and a light panel. */
function KitSection({
  id,
  code,
  title,
  note,
  action,
  stack = false,
  children,
}: {
  id: string;
  code: string;
  title: string;
  note: string;
  action?: ReactNode;
  /** The two theme panels one above the other (for wide contents), not side by side. */
  stack?: boolean;
  children: (theme: Theme) => ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="grid min-w-0 scroll-mt-24 gap-6 border-t border-stroke pt-12">
      <header className="grid max-w-[44rem] min-w-0 content-start gap-2">
        <code className="font-mono text-label break-words">{code}</code>
        <h2 id={`${id}-h`} className="text-h2">
          {title}
        </h2>
        <p className="prose-width text-small text-pretty">{note}</p>
        {action && <div className="mt-2 flex flex-wrap items-center gap-2">{action}</div>}
      </header>
      <div className={cn("grid min-w-0 gap-4", !stack && "md:grid-cols-2")}>
        <ThemePanel theme="dark">{children("dark")}</ThemePanel>
        <ThemePanel theme="light">{children("light")}</ThemePanel>
      </div>
    </section>
  );
}

/** The tokens are CSS variables set by `.dark` and `.light`, so a panel renders in its theme on either page theme. */
function ThemePanel({ theme, children }: { theme: Theme; children: ReactNode }) {
  const t = useT(dealFinal);
  return (
    <div data-theme-panel={theme} className={cn(theme, "grid min-w-0 content-start gap-3 rounded-card border border-stroke bg-bg-2 p-3 text-ink sm:p-5")}>
      <p className="text-label">{t(theme === "dark" ? "kit.dark" : "kit.light")}</p>
      {children}
    </div>
  );
}
