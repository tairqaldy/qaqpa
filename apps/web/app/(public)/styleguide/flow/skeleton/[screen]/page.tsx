// /styleguide/flow/skeleton/<screen> (flow spec §7.1, §1.6; job S2): each screen's loading skeleton inside
// the frame it loads in, so it can be screenshot and laid over the loaded screen (±8 px). pass, deal and
// join sit in PublicShell, as their loading.tsx renders them. overview, ledger, deals and esep sit in a
// dashboard frame drawn here: banners, the 220 px nav at ≥ 1024 or the logo bar and scrollable tabs below,
// and the page title row (§6). The real DashboardShell asks for a sign-in first, so it can't show here.
// ?rm=1 stops the pulse; ?lang=ru|kk translates every word (common.ts; the preview label from preview.ts).

import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ScreenSkeleton, type SkeletonScreen } from "@/components/flow/skeletons";
import { FlagBanners } from "@/components/primitives/banners";
import { Logo } from "@/components/primitives/logo";
import { PreviewFrame } from "@/components/preview/preview-frame";
import { PublicShell } from "@/components/shell/public-shell";
import { parsePreviewQuery } from "@/lib/flow/preview";
import { common } from "@/lib/i18n/common";
import { getT } from "@/lib/i18n/server";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Loading preview", robots: { index: false, follow: false } };

/** The screens of §7.1 (kept here: a server file can't call into the "use client" skeletons module). */
const PUBLIC_SCREENS = ["pass", "deal", "join"] as const satisfies readonly SkeletonScreen[];
const DASH_SCREENS = ["overview", "ledger", "deals", "esep"] as const satisfies readonly SkeletonScreen[];
const isPublic = (s: string): s is (typeof PUBLIC_SCREENS)[number] => (PUBLIC_SCREENS as readonly string[]).includes(s);
const isDash = (s: string): s is (typeof DASH_SCREENS)[number] => (DASH_SCREENS as readonly string[]).includes(s);

type SearchParams = Record<string, string | string[] | undefined>;
type Props = { params: Promise<{ screen: string }>; searchParams: Promise<SearchParams> };

export default function Page(props: Props) {
  return (
    <Suspense fallback={null}>
      <SkeletonPreview {...props} />
    </Suspense>
  );
}

async function SkeletonPreview({ params, searchParams }: Props) {
  const [{ screen }, query] = await Promise.all([params, searchParams]);
  if (!isPublic(screen) && !isDash(screen)) notFound();
  const preview = (
    <PreviewFrame area="skeleton" fixture={screen} query={query}>
      <ScreenSkeleton screen={screen} still={parsePreviewQuery(query).rm} />
    </PreviewFrame>
  );
  if (isPublic(screen)) return <PublicShell>{preview}</PublicShell>;
  return <DashFrame screen={screen}>{preview}</DashFrame>;
}

/** The dashboard's tabs (§6: Overview, Ledger, Deals, Esep, Plans), labels from common.ts. */
const DASH_NAV = [
  { href: "/dashboard", key: "dashboard.nav.overview", screen: "overview" },
  { href: "/dashboard/ledger", key: "dashboard.nav.ledger", screen: "ledger" },
  { href: "/dashboard/deals", key: "dashboard.nav.deals", screen: "deals" },
  { href: "/dashboard/esep", key: "dashboard.nav.esep", screen: "esep" },
  { href: "/dashboard/plans", key: "dashboard.nav.plans", screen: null },
] as const;

async function DashFrame({ screen, children }: { screen: SkeletonScreen; children: ReactNode }) {
  const t = await getT(common);
  const current = DASH_NAV.find((item) => item.screen === screen) ?? DASH_NAV[0];
  const links = (wide: boolean) =>
    DASH_NAV.map(({ href, key, screen: s }) => (
      <Link
        key={href}
        href={href}
        aria-current={s === screen ? "page" : undefined}
        className={cn(
          "flex h-11 shrink-0 items-center rounded-control px-3 text-ui font-medium whitespace-nowrap text-ink-2 transition-colors duration-(--dur-ui) ease-q hover:bg-glass hover:text-ink",
          wide && "lg:h-10",
          s === screen && "bg-glass-strong text-ink shadow-(--glass-rim)",
        )}
      >
        {t(key)}
      </Link>
    ));

  return (
    <div className="flex min-h-dvh flex-col pt-safe">
      <FlagBanners />
      <div className="flex-1 lg:grid lg:grid-cols-[220px_minmax(0,1fr)]">
        {/* the rail runs to the bottom under the banner without adding scroll; the nav sticks */}
        <aside className="hidden border-r border-stroke px-4 lg:block">
          <div className="sticky top-0 grid gap-8 py-6">
            <Logo href="/dashboard" className="min-h-11 px-2" />
            <nav aria-label={t("nav.dashboard")} className="grid gap-1">
              {links(true)}
            </nav>
          </div>
        </aside>
        <div className="lg:hidden">
          <div className="glass-strong flex h-16 items-center rounded-none border-x-0 border-t-0 px-gutter shadow-(--glass-rim)">
            <Logo href="/dashboard" className="min-h-11" />
          </div>
          <nav aria-label={t("nav.dashboard")} className="flex gap-1 overflow-x-auto border-b border-stroke px-gutter py-2">
            {links(false)}
          </nav>
        </div>
        <main id="main" tabIndex={-1} className="mx-auto grid w-full max-w-dash min-w-0 content-start gap-6 px-4 py-6 outline-none sm:px-6 lg:px-10 lg:py-10">
          <h1 className="text-h1">{t(current.key)}</h1>
          {children}
        </main>
      </div>
    </div>
  );
}
