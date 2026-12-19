"use client";

// /styleguide/flow/kit/deal-info (job D2, .loop/web/flow-spec.md §4.3, §4.12, §4.13): the head of the Kepil deal
// page and its lower half (terms, amounts, my address, who sees what, the custodial note), each on a dark and a
// light panel. Sample data and a frozen clock; no API is called and there is no canvas.
// Query (read by PreviewFrame): ?lang=ru|kk switches every word (lib/i18n/flow/deal-info.ts, states.ts,
// trays.ts); ?rm=1 forces reduced motion; ?tray=open opens "Who sees this deal" from the first terms block.

import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { DealHead } from "@/components/deal/parts/deal-head";
import { DealTerms } from "@/components/deal/parts/deal-terms";
import { PreviewFrame, useNow, usePreview } from "@/components/preview/preview-frame";
import { PublicShell } from "@/components/shell/public-shell";
import type { DealDTO } from "@/lib/dto";
import { useT } from "@/lib/i18n";
import { dealInfo } from "@/lib/i18n/flow/deal-info";
import { cn } from "@/lib/utils";

/** 19 Dec 2026, 20:00 in Almaty: the frozen clock of everything here. */
const FROZEN_NOW = Date.parse("2026-12-19T15:00:00Z");
/** Made up, in the shape of a unified testnet address (141 characters). A wallet refuses them. */
const BUYER_ADDRESS =
  "utest15feryxhrdz9m6y09mr8wrerwzgj6f8ntxvhxyrdlm5aahn0t09nl4ujy8624fl6zy54klay937yrnujckpak28lrdjg0eel92ue3gm36kcwf9tfwwqltsjqf6h5graeeeex7erv";
const SELLER_ADDRESS =
  "utest1uauvt7txunf9zeu2qyrzv0pa5uvwjlq9a369s5wjpyxexjcypqddr7ce6yv349n4q68g0xqraltvuvg6c8e6dq3npdtexzfdusq4jcyy9d0qhhag7gctfnw0v2vc796rxxzs0es";
const ESCROW_ADDRESS =
  "utest1q8wd2xn0pz7rk3m5h4f6e9c2l0yjs8v3u7a5t6g4x2n9d0w3k5p8r7m2f4e6h9j3c5l7s2t4v6x8z0b3d5g7k9n2q4r6w8y0a3c5e7";

const zec = (zat: number) => ({ zat: String(zat), zec: (zat / 1e8).toFixed(8).replace(/\.?0+$/, "") });

type Sample = { what: string; channelTitle: string; longWhat: string; serviceWhat: string; usernameWhat: string };

/** A channel sale, the buyer's page, waiting for payment (mocks/deal-buyer-awaiting-payment.json, a longer address). */
function channelBuyer(s: Sample): DealDTO {
  return {
    testnet: true,
    demo: false,
    id: 7,
    role: "buyer",
    status: "awaiting_payment",
    terms: {
      kind: "tg_channel",
      assetRef: "@demo_channel",
      what: s.what,
      deliverBy: "2026-12-20T15:00:00Z",
      acceptance: "bot_owner_check",
      lang: "en",
    },
    asset: { ref: "@demo_channel", title: s.channelTitle, members: 1240, ownerIsSeller: true, botIsAdmin: true },
    price: { ...zec(5_000_000), kztInfo: "15803.65" },
    fee: zec(50_000),
    sellerGets: zec(4_950_000),
    payTo: { address: ESCROW_ADDRESS, memo: "Kepil 7", uri: `zcash:${ESCROW_ADDRESS}?amount=0.05&memo=S2VwaWwgNw` },
    funded: zec(0),
    payBy: "2026-12-19T15:50:00Z",
    acceptBy: null,
    myAddress: BUYER_ADDRESS,
    payout: null,
    spendableInBlocks: null,
    timeline: [
      { at: "2026-12-19T14:20:00Z", type: "offered" },
      { at: "2026-12-19T14:50:00Z", type: "accepted" },
    ],
  };
}

/** A service, the seller's page, held by Kepil. 0.008 × 1% is below the 0.0001 floor, so the fee is the floor. */
function serviceSeller(s: Sample): DealDTO {
  return {
    testnet: true,
    demo: false,
    id: 12,
    role: "seller",
    status: "in_progress",
    terms: {
      kind: "service",
      assetRef: null,
      what: s.serviceWhat,
      deliverBy: "2026-12-22T13:00:00Z",
      acceptance: "buyer_confirms",
      lang: "en",
    },
    asset: null,
    price: { ...zec(800_000), kztInfo: "2528.58" },
    fee: zec(10_000),
    sellerGets: zec(790_000),
    payTo: null,
    funded: zec(800_000),
    payBy: null,
    acceptBy: null,
    myAddress: SELLER_ADDRESS,
    payout: null,
    spendableInBlocks: 6,
    timeline: [
      { at: "2026-12-19T12:02:00Z", type: "offered" },
      { at: "2026-12-19T12:10:00Z", type: "accepted" },
      { at: "2026-12-19T12:31:00Z", type: "payment_seen" },
      { at: "2026-12-19T12:33:00Z", type: "funded" },
    ],
  };
}

/** A service with a long subject, the buyer's page, a problem reported. */
function longBuyer(s: Sample): DealDTO {
  return {
    ...serviceSeller(s),
    id: 15,
    role: "buyer",
    status: "disputed",
    terms: { ...serviceSeller(s).terms, what: s.longWhat, deliverBy: "2027-01-08T13:00:00Z" },
    myAddress: BUYER_ADDRESS,
  };
}

/** A username sale, the buyer's page, offered: this side has not accepted, so no address yet. */
function usernameOffered(s: Sample): DealDTO {
  return {
    testnet: true,
    demo: false,
    id: 21,
    role: "buyer",
    status: "offered",
    terms: {
      kind: "tg_username",
      assetRef: "@qaqpa_demo",
      what: s.usernameWhat,
      deliverBy: "2026-12-21T09:00:00Z",
      acceptance: "bot_username_check",
      lang: "en",
    },
    asset: null,
    price: { ...zec(2_000_000), kztInfo: "6321.46" },
    fee: zec(20_000),
    sellerGets: zec(1_980_000),
    payTo: null,
    funded: zec(0),
    payBy: null,
    acceptBy: null,
    myAddress: null,
    payout: null,
    spendableInBlocks: null,
    timeline: [{ at: "2026-12-19T14:41:00Z", type: "offered" }],
  };
}

type Theme = "dark" | "light";

export default function DealInfoKitPage() {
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
    <PreviewFrame area="kit" fixture="deal-info" query={query} now={FROZEN_NOW}>
      <Kit />
    </PreviewFrame>
  );
}

function useSample(): Sample {
  const t = useT(dealInfo);
  return {
    what: t("kit.sample.channelWhat"),
    channelTitle: t("kit.sample.channelTitle"),
    longWhat: t("kit.sample.longWhat"),
    serviceWhat: t("kit.sample.serviceWhat"),
    usernameWhat: t("kit.sample.usernameWhat"),
  };
}

function Kit() {
  const t = useT(dealInfo);
  const preview = usePreview();
  const rm = preview?.rm ?? false;
  const trayOpen = preview?.params.tray === "open";
  const now = useNow();
  const s = useSample();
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

      <KitSection id="head" code="DealHead" title={t("kit.head.title")} note={t("kit.head.note")}>
        {() => (
          <div className="grid min-w-0 gap-10">
            <Case label={t("kit.head.channel")}>
              <DealHead deal={channelBuyer(s)} headingAs="h3" announce={false} />
            </Case>
            <Case label={t("kit.head.service")}>
              <DealHead deal={serviceSeller(s)} headingAs="h3" announce={false} />
            </Case>
            <Case label={t("kit.head.long")}>
              <DealHead deal={longBuyer(s)} headingAs="h3" announce={false} />
            </Case>
          </div>
        )}
      </KitSection>

      <KitSection id="channel" code="DealTerms · tg_channel · buyer" title={t("kit.channel.title")} note={t("kit.channel.note")}>
        {(theme) => <DealTerms deal={channelBuyer(s)} now={now} headingAs="h3" whoSeesOpen={trayOpen && theme === "dark"} />}
      </KitSection>

      <KitSection id="service" code="DealTerms · service · seller" title={t("kit.service.title")} note={t("kit.service.note")}>
        {() => <DealTerms deal={serviceSeller(s)} now={now} headingAs="h3" />}
      </KitSection>

      <KitSection id="username" code="DealTerms · tg_username · myAddress null" title={t("kit.username.title")} note={t("kit.username.note")}>
        {() => <DealTerms deal={usernameOffered(s)} now={now} headingAs="h3" />}
      </KitSection>
    </div>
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
  const t = useT(dealInfo);
  return (
    <div data-theme-panel={theme} className={cn(theme, "grid min-w-0 content-start gap-4 rounded-card border border-stroke bg-bg-2 p-4 text-ink sm:p-6")}>
      <p className="text-label">{t(theme === "dark" ? "kit.dark" : "kit.light")}</p>
      <div className="w-full max-w-pay min-w-0">{children}</div>
    </div>
  );
}
