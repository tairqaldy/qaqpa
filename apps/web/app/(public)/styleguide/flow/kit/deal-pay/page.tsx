"use client";

// /styleguide/flow/kit/deal-pay (job D4, .loop/web/flow-spec.md §4.5, D15): the Kepil deal page's cards while it
// waits for money. The buyer's pay, partly paid and "on its way" cards (components/deal/parts/deal-pay.tsx) and the
// seller's waiting and payment-seen cards (components/deal/parts/seller-wait.tsx), each on a dark and a light panel,
// plus the fold from the pay card into the seen card. Every card gets its view from the real deriveDeal(), so what
// shows here is what the deal page shows for the same DTO. Sample data and a frozen clock; no API is called and
// there is no canvas.
// Query (read by PreviewFrame): ?lang=ru|kk switches every word (lib/i18n/flow/deal-pay.ts, pass-pay.ts, states.ts);
// ?rm=1 forces reduced motion.

import { Suspense, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AnimatePresence, LayoutGroup, motion, useReducedMotionConfig } from "motion/react";
import { ArrowLeft } from "lucide-react";
import { DealPay, DealSeenLine } from "@/components/deal/parts/deal-pay";
import { SellerWait } from "@/components/deal/parts/seller-wait";
import { PreviewFrame, useNow, usePreview } from "@/components/preview/preview-frame";
import { PublicShell } from "@/components/shell/public-shell";
import { Button } from "@/components/ui/button";
import type { DealDTO, DealEventDTO, DealKind } from "@/lib/dto";
import { deriveDeal } from "@/lib/flow/deal-view";
import { useT } from "@/lib/i18n";
import { dealPay } from "@/lib/i18n/flow/deal-pay";
import { cn } from "@/lib/utils";

/** 19 Dec 2026, 20:00 in Almaty: the frozen clock of everything here. */
const FROZEN_NOW = Date.parse("2026-12-19T15:00:00Z");
const at = (minutes: number) => new Date(FROZEN_NOW + minutes * 60_000).toISOString();
/** Made up, in the shape of a unified testnet address (141 characters). A wallet refuses it. */
const ESCROW_ADDRESS =
  "utest1q8wd2xn0pz7rk3m5h4f6e9c2l0yjs8v3u7a5t6g4x2n9d0w3k5p8r7m2f4e6h9j3c5l7s2t4v6x8z0b3d5g7k9n2q4r6w8y0a3c5e7";
const BUYER_ADDRESS =
  "utest15feryxhrdz9m6y09mr8wrerwzgj6f8ntxvhxyrdlm5aahn0t09nl4ujy8624fl6zy54klay937yrnujckpak28lrdjg0eel92ue3gm36kcwf9tfwwqltsjqf6h5graeeeex7erv";
const SELLER_ADDRESS =
  "utest1uauvt7txunf9zeu2qyrzv0pa5uvwjlq9a369s5wjpyxexjcypqddr7ce6yv349n4q68g0xqraltvuvg6c8e6dq3npdtexzfdusq4jcyy9d0qhhag7gctfnw0v2vc796rxxzs0es";

const zec = (zat: number) => ({ zat: String(zat), zec: (zat / 1e8).toFixed(8).replace(/\.?0+$/, "") });
/** base64url of "Kepil {id}", as the server writes the deposit memo into the pay link. */
const memo64 = (id: number) => btoa(`Kepil ${id}`).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
const uri = (id: number, amount: string) => `zcash:${ESCROW_ADDRESS}?amount=${amount}&memo=${memo64(id)}`;

interface SampleOpts {
  id: number;
  role: "buyer" | "seller";
  kind: DealKind;
  priceZat: number;
  /** What the pay link still asks for (buyer, awaiting payment); null = payTo null (all of it is on the network). */
  payZat?: number | null;
  fundedZat?: number;
  payByMin: number;
  /** Minutes before now when the payment was seen; leave out for no payment_seen event. */
  seenMinAgo?: number;
}

/** A deal in awaiting_payment, in the shape of mocks/deal-buyer-awaiting-payment.json. */
function sample(o: SampleOpts): DealDTO {
  const service = o.kind === "service";
  const price = zec(o.priceZat);
  const fee = zec(Math.max(10_000, Math.ceil(o.priceZat / 100)));
  const timeline: DealEventDTO[] = [
    { at: at(-62), type: "offered" },
    { at: at(-40), type: "accepted" },
  ];
  if (o.seenMinAgo !== undefined) timeline.push({ at: at(-o.seenMinAgo), type: "payment_seen" });
  const payZat = o.role === "buyer" ? (o.payZat === undefined ? o.priceZat : o.payZat) : null;
  return {
    testnet: true,
    demo: false,
    id: o.id,
    role: o.role,
    status: "awaiting_payment",
    terms: {
      kind: o.kind,
      assetRef: service ? null : o.kind === "tg_channel" ? "@demo_channel" : "@qaqpa_demo",
      what: service ? "Logo for a coffee shop: three drafts and the final files" : "Channel @demo_channel with its username; ownership moves to the buyer",
      deliverBy: at(60 * 24),
      acceptance: service ? "buyer_confirms" : "bot_owner_check",
      lang: "en",
    },
    asset: service ? null : { ref: "@demo_channel", title: "Demo Channel", members: 1240, ownerIsSeller: true, botIsAdmin: true },
    price: { ...price, kztInfo: service ? "2528.58" : "15803.65" },
    fee,
    sellerGets: zec(o.priceZat - Number(fee.zat)),
    payTo: payZat === null ? null : { address: ESCROW_ADDRESS, memo: `Kepil ${o.id}`, uri: uri(o.id, zec(payZat).zec) },
    funded: zec(o.fundedZat ?? 0),
    payBy: at(o.payByMin),
    acceptBy: null,
    myAddress: o.role === "buyer" ? BUYER_ADDRESS : SELLER_ADDRESS,
    payout: null,
    spendableInBlocks: null,
    timeline,
  };
}

const SAMPLES = {
  payChannel: sample({ id: 7, role: "buyer", kind: "tg_channel", priceZat: 5_000_000, payByMin: 50 }),
  paySoon: sample({ id: 12, role: "buyer", kind: "service", priceZat: 800_000, payByMin: 8 }),
  partialChannel: sample({ id: 7, role: "buyer", kind: "tg_channel", priceZat: 5_000_000, payZat: 2_500_000, payByMin: 50, seenMinAgo: 6 }),
  seenService: sample({ id: 12, role: "buyer", kind: "service", priceZat: 800_000, payZat: null, payByMin: 50, seenMinAgo: 0.7 }),
  seenChannel: sample({ id: 7, role: "buyer", kind: "tg_channel", priceZat: 5_000_000, payZat: null, payByMin: 50, seenMinAgo: 2 }),
  waitSeller: sample({ id: 7, role: "seller", kind: "tg_channel", priceZat: 5_000_000, payByMin: 50 }),
  waitSellerPartial: sample({ id: 7, role: "seller", kind: "tg_channel", priceZat: 5_000_000, fundedZat: 2_500_000, payByMin: 50, seenMinAgo: 9 }),
  seenSellerChannel: sample({ id: 7, role: "seller", kind: "tg_channel", priceZat: 5_000_000, payByMin: 50, seenMinAgo: 2 }),
  seenSellerService: sample({ id: 12, role: "seller", kind: "service", priceZat: 800_000, payByMin: 50, seenMinAgo: 0.7 }),
} satisfies Record<string, DealDTO>;

type Theme = "dark" | "light";

export default function DealPayKitPage() {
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
    <PreviewFrame area="kit" fixture="deal-pay" query={query} now={FROZEN_NOW}>
      <Kit />
    </PreviewFrame>
  );
}

/** A buyer card as the deal page draws it: DealPay with the view deriveDeal() gives for the DTO. */
function Buyer({ deal, now, layoutId, line = false }: { deal: DealDTO; now: number; layoutId: string; line?: boolean }) {
  const view = deriveDeal(deal, null, now);
  return (
    <div className="grid min-w-0 gap-4">
      <DealPay deal={deal} view={view} now={now} layoutId={layoutId} withChip headingAs="h3" />
      {line && <DealSeenLine confs={view.fundingConfs} />}
    </div>
  );
}

function Seller({ deal, now, line = false }: { deal: DealDTO; now: number; line?: boolean }) {
  const view = deriveDeal(deal, null, now);
  return (
    <div className="grid min-w-0 gap-4">
      <SellerWait deal={deal} view={view} now={now} withChip headingAs="h3" />
      {line && <DealSeenLine confs={view.fundingConfs} />}
    </div>
  );
}

function Kit() {
  const t = useT(dealPay);
  const preview = usePreview();
  const rm = preview?.rm ?? false;
  const now = useNow();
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

      <KitSection id="pay" code="DealPay · card pay" title={t("kit.pay.title")} note={t("kit.pay.note")}>
        {(theme) => (
          <div className="grid min-w-0 gap-10">
            <Case label={t("kit.pay.channel")}>
              <Buyer deal={SAMPLES.payChannel} now={now} layoutId={`kit-pay-${theme}`} />
            </Case>
            <Case label={t("kit.pay.soon")}>
              <Buyer deal={SAMPLES.paySoon} now={now} layoutId={`kit-soon-${theme}`} />
            </Case>
          </div>
        )}
      </KitSection>

      <KitSection id="partial" code="DealPay · card partial" title={t("kit.partial.title")} note={t("kit.partial.note")}>
        {(theme) => (
          <Case label={t("kit.partial.case")}>
            <Buyer deal={SAMPLES.partialChannel} now={now} layoutId={`kit-partial-${theme}`} />
          </Case>
        )}
      </KitSection>

      <KitSection id="seen" code="DealPay · card seen · DealSeenLine" title={t("kit.seen.title")} note={t("kit.seen.note")}>
        {(theme) => (
          <div className="grid min-w-0 gap-10">
            <Case label={t("kit.seen.service")}>
              <Buyer deal={SAMPLES.seenService} now={now} layoutId={`kit-seen-service-${theme}`} line />
            </Case>
            <Case label={t("kit.seen.channel")}>
              <Buyer deal={SAMPLES.seenChannel} now={now} layoutId={`kit-seen-channel-${theme}`} line />
            </Case>
          </div>
        )}
      </KitSection>

      <KitSection id="fold" code="DealPay · pay → seen" title={t("kit.fold.title")} note={t("kit.fold.note")}>
        {(theme) => (
          <Case label={t("kit.fold.case")}>
            <Fold theme={theme} now={now} />
          </Case>
        )}
      </KitSection>

      <KitSection id="wait" code="SellerWait · card waitBuyer" title={t("kit.wait.title")} note={t("kit.wait.note")}>
        {() => (
          <div className="grid min-w-0 gap-10">
            <Case label={t("kit.wait.none")}>
              <Seller deal={SAMPLES.waitSeller} now={now} />
            </Case>
            <Case label={t("kit.wait.partial")}>
              <Seller deal={SAMPLES.waitSellerPartial} now={now} />
            </Case>
          </div>
        )}
      </KitSection>

      <KitSection id="seen-seller" code="SellerWait · card seenSeller · DealSeenLine" title={t("kit.seenSeller.title")} note={t("kit.seenSeller.note")}>
        {() => (
          <div className="grid min-w-0 gap-10">
            <Case label={t("kit.seenSeller.channel")}>
              <Seller deal={SAMPLES.seenSellerChannel} now={now} line />
            </Case>
            <Case label={t("kit.seenSeller.service")}>
              <Seller deal={SAMPLES.seenSellerService} now={now} line />
            </Case>
          </div>
        )}
      </KitSection>
    </div>
  );
}

// ---------- the fold, as the deal screen plays it (§3.6, §4.5)

const EASE = [0.2, 0.8, 0.2, 1] as const;

/**
 * The pay card leaves the flow at once (AnimatePresence popLayout) and closes (height and opacity to 0, 320 ms);
 * its amount moves into the seen card on the shared layoutId, and the seen card's content rises from 120 ms. The
 * button replays it. Reduced motion: the pay card goes at once and the seen card fades in (150 ms).
 */
function Fold({ theme, now }: { theme: Theme; now: number }) {
  const t = useT(dealPay);
  const reduced = useReducedMotionConfig() === true;
  const [seen, setSeen] = useState(false);
  const deal = seen ? SAMPLES.seenChannel : SAMPLES.payChannel;
  const view = deriveDeal(deal, null, now);
  return (
    <LayoutGroup id={`kit-fold-${theme}`}>
      <div className="grid min-w-0 gap-4">
        <Button type="button" variant="secondary" onClick={() => setSeen((s) => !s)} aria-pressed={seen} className="justify-self-start">
          {t(seen ? "kit.fold.reset" : "kit.fold.play")}
        </Button>
        <div className="relative grid min-w-0">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div key={view.card} className={cn("grid min-w-0", view.card === "pay" && "z-0")}>
              {view.card === "pay" ? (
                <motion.div
                  className="grid min-w-0"
                  exit={reduced ? { opacity: 0, transition: { duration: 0 } } : { height: 0, opacity: 0, overflow: "hidden", transition: { duration: 0.32, ease: EASE } }}
                >
                  <DealPay deal={deal} view={view} now={now} withChip headingAs="h3" />
                </motion.div>
              ) : (
                <DealPay deal={deal} view={view} now={now} enter withChip headingAs="h3" />
              )}
            </motion.div>
          </AnimatePresence>
        </div>
        <motion.div layout="position" transition={{ duration: 0.32, ease: EASE }} className="grid min-w-0">
          {view.card === "seen" && <DealSeenLine confs={view.fundingConfs} />}
        </motion.div>
      </div>
    </LayoutGroup>
  );
}

// ---------- layout

function Case({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid min-w-0 gap-3">
      <p className="text-label">{label}</p>
      {children}
    </div>
  );
}

/** A section: its notes on top, then the same content on a dark and a light panel, each at most the 560 column. */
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
        <code className="font-mono text-label break-words">{code}</code>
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
  const t = useT(dealPay);
  return (
    <div data-theme-panel={theme} className={cn(theme, "grid min-w-0 content-start gap-4 rounded-card border border-stroke bg-bg-2 p-4 text-ink sm:p-6")}>
      <p className="text-label">{t(theme === "dark" ? "kit.dark" : "kit.light")}</p>
      <div className="w-full max-w-pay min-w-0">{children}</div>
    </div>
  );
}
