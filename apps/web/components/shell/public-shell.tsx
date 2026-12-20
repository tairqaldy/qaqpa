"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, Menu } from "lucide-react";
import { REPO_URL } from "@/components/content/links";
import { NAV_BACK, NAV_FORWARD, PageTransition } from "@/components/flow/page-transition";
import { FlagBanners } from "@/components/primitives/banners";
import { LangSwitch, PrefsMenu } from "@/components/primitives/lang-switch";
import { Logo, LogoMark } from "@/components/primitives/logo";
import { useNetwork } from "@/components/primitives/network";
import { ThemeToggle } from "@/components/primitives/theme-toggle";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { common } from "@/lib/i18n/common";
import { defineDict, useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Public navigation. Page teams own these routes; the labels live in lib/i18n/common.ts (nav.*). */
export const PUBLIC_NAV = [
  { href: "/how-it-works", key: "nav.howItWorks" },
  { href: "/privacy", key: "nav.privacy" },
  { href: "/start", key: "nav.start" },
  { href: "/creators", key: "nav.creators" },
] as const;

/**
 * Shell words that lib/i18n/common.ts does not have. `notices` names the banners' region, so the testnet line sits
 * inside a landmark (axe "region").
 */
const shell = defineDict({
  en: {
    status: "Status",
    newTab: "opens in a new tab",
    esep: "Esep",
    notices: "Network notices",
  },
  ru: {
    status: "Статус",
    newTab: "откроется в новой вкладке",
    esep: "Esep",
    notices: "Уведомления о сети",
  },
  kk: {
    status: "Күйі",
    newTab: "жаңа қойындыда ашылады",
    esep: "Esep",
    notices: "Желі туралы хабарламалар",
  },
});

/**
 * The nav as shown: PUBLIC_NAV plus Esep for hire (/esep), the paid AI product. The header shows the links inline
 * from 1024 only: between 768 and 1023 the Russian and Kazakh labels wrapped onto two lines and cut the wordmark,
 * so below 1024 they live in the menu sheet. The footer always lists them.
 */
function useNavItems(): { href: string; label: string }[] {
  const t = useT(common);
  const ts = useT(shell);
  return [...PUBLIC_NAV.map(({ href, key }) => ({ href, label: t(key) })), { href: "/esep", label: ts("esep") }];
}

/** Every public footer links these (flow spec §2.5 e5–e9): what a judge needs without Telegram. */
function GithubLink({ className }: { className?: string }) {
  const ts = useT(shell);
  return (
    <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className={cn("inline-flex items-center gap-1", className)}>
      GitHub
      <ArrowUpRight aria-hidden className="size-3.5 shrink-0" />
      <span className="sr-only"> ({ts("newTab")})</span>
    </a>
  );
}

/**
 * The path the shell last showed, across shell instances (each page renders its own PublicShell). null until the
 * first page has mounted: a first load leaves focus where the browser puts it, so the skip link stays the first stop.
 */
let shownPath: string | null = null;
/** The path a client navigation last arrived at (never the first load's). */
let navigatedPath: string | null = null;

/**
 * After a client navigation, focus the new page's <main>. Next keeps the previous route mounted but hidden (React
 * Activity), so without this the keyboard's starting point stayed in the hidden copy: focus sat on <body> and the
 * first Tab went nowhere. Runs when the path changes, not on the first load. Leaves focus alone if something visible
 * already has it. When the same path mounts again (a loading.tsx skeleton's shell handing over to the page's), React
 * removed the skeleton's <main> and focus fell to <body>: take it back, but only after a client navigation.
 */
function useFocusMainOnNavigation(main: React.RefObject<HTMLElement | null>) {
  const path = usePathname();
  useEffect(() => {
    if (shownPath === null || shownPath === path) {
      shownPath = path;
      const el = main.current;
      const active = document.activeElement;
      if (el && navigatedPath === path && (!active || active === document.body)) el.focus({ preventScroll: true });
      return;
    }
    shownPath = path;
    navigatedPath = path;
    const el = main.current;
    const active = document.activeElement as HTMLElement | null;
    const kept = active && active !== document.body && !el?.contains(active) && active.checkVisibility?.() !== false;
    if (!el || kept || el.contains(active)) return;
    el.focus({ preventScroll: true });
  }, [path, main]);
}

/** Content widths (contract): pay 560, read 680, landing 1200. `narrow` and `wide` are older names. */
const WIDTH = {
  pay: "max-w-pay",
  narrow: "max-w-pay",
  read: "max-w-read",
  landing: "max-w-landing",
  wide: "max-w-landing",
} as const;
export type ShellWidth = keyof typeof WIDTH;

function NavLinks({ vertical = false, onNavigate }: { vertical?: boolean; onNavigate?: () => void }) {
  const items = useNavItems();
  const path = usePathname();
  return (
    <ul className={cn(vertical ? "grid gap-1" : "flex items-center gap-1")}>
      {items.map(({ href, label }) => {
        const active = path === href || path.startsWith(`${href}/`);
        return (
          <li key={href}>
            <Link
              href={href}
              transitionTypes={NAV_FORWARD}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex items-center rounded-control text-ink-2 transition-colors duration-(--dur-ui) ease-q hover:text-ink",
                vertical ? "h-12 w-full px-3 text-h3 font-medium hover:bg-glass-strong" : "h-9 px-3 text-ui font-medium whitespace-nowrap",
                active && "text-ink",
                active && vertical && "bg-glass-strong",
              )}
            >
              {label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The logo as the Home link, a `nav-back` navigation like every Back link (flow spec §1.5). <Logo> has no
 * transitionTypes prop, so the shell draws the link and <Logo href={null}> only the mark and the word.
 */
function HomeLogo({ className, onClick }: { className?: string; onClick?: () => void }) {
  const t = useT(common);
  return (
    <Link
      href="/"
      transitionTypes={NAV_BACK}
      onClick={onClick}
      aria-label={t("nav.home")}
      className={cn("inline-flex min-w-0 max-w-full items-center rounded-control", className)}
    >
      <Logo href={null} />
    </Link>
  );
}

/**
 * The frame for every public page: banners (testnet, demo, sample data), a sticky glass header with the
 * logo, nav, language switch and theme toggle, the page, and the footer.
 *   <PublicShell width="landing">…sections…</PublicShell>        landing: main has no padding of its own
 *   <PublicShell flags={pass} right={<Pill>…</Pill>}>…</PublicShell>   pay pages (560, nav hidden)
 * `brand` replaces the logo, `right` adds to the header, `flags` makes the banners follow a response
 * (otherwise /api/health decides), `nav` shows or hides the links (default: hidden on pay pages).
 * Narrow screens: the brand truncates before anything on the right does; the links show inline from 1024 and sit
 * in the menu sheet below that; on pay pages under 640 px the language switch and theme toggle fold into one
 * 44 px <PrefsMenu>, on other pages into the menu sheet.
 */
export function PublicShell({
  children,
  brand,
  right,
  flags,
  width = "pay",
  nav,
  footer = true,
  mainClassName,
}: {
  children: React.ReactNode;
  brand?: React.ReactNode;
  right?: React.ReactNode;
  flags?: { testnet?: boolean; demo?: boolean };
  width?: ShellWidth;
  nav?: boolean;
  footer?: boolean;
  mainClassName?: string;
}) {
  const t = useT(common);
  const ts = useT(shell);
  const navItems = useNavItems();
  const net = useNetwork();
  const [open, setOpen] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  // A link in the menu sheet closes it and navigates: once the path has changed, the sheet must not hand focus back to
  // its trigger, which now sits in the hidden previous page; the new page's <main> takes it (useFocusMainOnNavigation).
  // A link to the page already open changes nothing, so focus goes back to the trigger as usual. Holds the path at
  // the click.
  const navFrom = useRef<string | null>(null);
  const navigate = () => {
    navFrom.current = window.location.pathname;
    setOpen(false);
  };
  useFocusMainOnNavigation(mainRef);
  const pay = width === "pay" || width === "narrow";
  const showNav = nav ?? !pay;
  const w = WIDTH[width];
  const testnet = flags?.testnet ?? net.testnet;
  const demo = flags?.demo ?? net.demo;

  // The whole frame is the page's view transition (flow spec §1.5): React runs enter and exit only for a
  // <ViewTransition> that sits above every DOM node of the page, so it wraps the root div, not <main>. The
  // banners and the header carry their own names and never move, so on a typed navigation (NAV_FORWARD /
  // NAV_BACK) only the body and footer slide 24 px and crossfade. A page.tsx may wrap this in its own
  // <PageTransition> as well; React then animates the outer one, with the same result.
  return (
    <PageTransition>
      <div className="flex min-h-dvh flex-col pt-safe">
        <div
          style={{ viewTransitionName: "site-banners" }}
          {...(testnet || demo ? { role: "region", "aria-label": ts("notices") } : {})}
        >
          <FlagBanners testnet={flags?.testnet} demo={flags?.demo} />
        </div>
        {/* Dark theme: a scrim of the page colour under the glass, so bright content scrolling beneath (the hero coin,
            a white button) can't turn the bar light grey and wash out the white wordmark and menu icon. The light
            theme keeps its own glass. */}
        <header
          style={{ viewTransitionName: "site-header" }}
          className="glass-strong no-print sticky top-safe z-40 rounded-none border-x-0 border-t-0 bg-[color-mix(in_oklab,var(--bg)_72%,transparent)] shadow-(--glass-rim) light:bg-glass-strong"
        >
          {/* With the nav shown the bar is landing-wide whatever the page's width: at 680 (read) the logo and the
              links did not fit side by side. Pay pages hide the nav and keep the bar on their own column. */}
          <div className={cn("mx-auto flex h-16 w-full items-center gap-3 px-gutter", showNav ? "max-w-landing" : w)}>
            <div className="-m-1 flex min-w-0 flex-1 items-center gap-2 overflow-hidden p-1 lg:flex-initial">{brand ?? <HomeLogo className="max-lg:min-h-11" />}</div>
            {showNav && (
              <nav aria-label={t("nav.main")} className="ml-4 hidden lg:block">
                <NavLinks />
              </nav>
            )}
            <div className="ml-auto flex shrink-0 items-center gap-2">
              {right}
              {!showNav && <PrefsMenu className="sm:hidden" />}
              <LangSwitch className="hidden sm:inline-flex" />
              <ThemeToggle className="hidden sm:inline-flex" />
              {showNav && (
                <Sheet open={open} onOpenChange={setOpen}>
                  <SheetTrigger asChild>
                    <Button variant="ghost" size="icon" className="lg:hidden" aria-label={t("nav.openMenu")}>
                      <Menu aria-hidden />
                    </Button>
                  </SheetTrigger>
                  <SheetContent
                    side="right"
                    className="flex w-[86%] max-w-sm flex-col gap-6 p-5"
                    onCloseAutoFocus={(e) => {
                      if (navFrom.current !== null && navFrom.current !== window.location.pathname) e.preventDefault();
                      navFrom.current = null;
                    }}
                  >
                    <SheetTitle className="sr-only">{t("nav.menu")}</SheetTitle>
                    {/* SheetContent's pt-safe wins over any pt-* passed in (it sorts later in the CSS), so the 24 px
                        above the logo is a margin; it sat flush with the sheet's top edge. */}
                    <HomeLogo className="mt-6" onClick={navigate} />
                    <nav aria-label={t("nav.main")}>
                      <NavLinks vertical onNavigate={navigate} />
                    </nav>
                    <div className="mt-auto flex items-center justify-between gap-3">
                      <LangSwitch />
                      <ThemeToggle />
                    </div>
                  </SheetContent>
                </Sheet>
              )}
            </div>
          </div>
        </header>

        <main
          ref={mainRef}
          id="main"
          tabIndex={-1}
          className={cn(
            "mx-auto w-full flex-1 outline-none",
            pay && "grid content-start gap-4 px-gutter pt-5 pb-14 [--gutter:1rem]",
            !pay && w !== "max-w-landing" && "px-gutter pt-10 pb-20",
            w,
            mainClassName,
          )}
        >
          {children}
        </main>

        {footer && (
          <footer className="no-print border-t border-stroke pb-safe">
            {pay ? (
              <div className={cn("mx-auto flex w-full flex-wrap items-center justify-center gap-x-4 gap-y-2 px-gutter py-6 text-small", w)}>
                <span className="inline-flex items-center gap-2">
                  <LogoMark size={16} />
                  {testnet ? t("footer.testnet") : t("footer.mainnet")}
                </span>
                <Link href="/how-it-works" transitionTypes={NAV_FORWARD} className="rounded-chip underline decoration-stroke-strong underline-offset-4 hover:text-ink max-sm:inline-flex max-sm:min-h-11 max-sm:min-w-11 max-sm:items-center max-sm:justify-center">
                  {t("nav.howItWorks")}
                </Link>
                <Link href="/privacy" transitionTypes={NAV_FORWARD} className="rounded-chip underline decoration-stroke-strong underline-offset-4 hover:text-ink max-sm:inline-flex max-sm:min-h-11 max-sm:min-w-11 max-sm:items-center max-sm:justify-center">
                  {t("nav.privacy")}
                </Link>
                <Link href="/status" transitionTypes={NAV_FORWARD} className="rounded-chip underline decoration-stroke-strong underline-offset-4 hover:text-ink max-sm:inline-flex max-sm:min-h-11 max-sm:min-w-11 max-sm:items-center max-sm:justify-center">
                  {ts("status")}
                </Link>
                <GithubLink className="rounded-chip underline decoration-stroke-strong underline-offset-4 hover:text-ink max-sm:inline-flex max-sm:min-h-11 max-sm:min-w-11 max-sm:items-center max-sm:justify-center" />
              </div>
            ) : (
              <div className="mx-auto grid w-full max-w-landing gap-10 px-gutter py-12 max-md:grid-cols-2 max-md:gap-x-6 md:grid-cols-[1.4fr_1fr_1fr]">
                <div className="grid content-start gap-3 max-md:col-span-2 max-md:gap-4">
                  <HomeLogo className="justify-self-start max-md:-mx-2 max-md:-my-[calc((44px-26px)/2)] max-md:min-h-11 max-md:px-2" />
                  <p className="max-w-[36ch] text-small">{t("footer.tagline")}</p>
                </div>
                <div className="grid content-start gap-3 max-md:gap-4">
                  <p className="text-label">{t("footer.product")}</p>
                  <ul className="grid gap-2 text-ui max-md:-my-3 max-md:gap-0">
                    {navItems.map(({ href, label }) => (
                      <li key={href}>
                        <Link href={href} transitionTypes={NAV_FORWARD} className="rounded-chip text-ink-2 hover:text-ink max-md:-mx-2 max-md:inline-flex max-md:min-h-11 max-md:items-center max-md:px-2">
                          {label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="grid content-start gap-3 max-md:gap-4">
                  <p className="text-label">{t("footer.learn")}</p>
                  <ul className="grid gap-2 text-ui max-md:-my-3 max-md:gap-0">
                    <li>
                      <Link href="/status" transitionTypes={NAV_FORWARD} className="rounded-chip text-ink-2 hover:text-ink max-md:-mx-2 max-md:inline-flex max-md:min-h-11 max-md:items-center max-md:px-2">
                        {ts("status")}
                      </Link>
                    </li>
                    <li>
                      <GithubLink className="rounded-chip text-ink-2 hover:text-ink max-md:-mx-2 max-md:inline-flex max-md:min-h-11 max-md:items-center max-md:px-2" />
                    </li>
                    <li>
                      <Link href="/styleguide" transitionTypes={NAV_FORWARD} className="rounded-chip text-ink-2 hover:text-ink max-md:-mx-2 max-md:inline-flex max-md:min-h-11 max-md:items-center max-md:px-2">
                        {t("footer.styleguide")}
                      </Link>
                    </li>
                    {/* The creator dashboard. A demo server signs in with the token `pnpm demo:all` prints; anywhere
                        else the link opens it on sample data (?sample=1: fixtures in the browser, no admin token, no
                        /api/admin request), so a reader without the token still sees it. */}
                    <li>
                      <Link href={demo ? "/dashboard" : "/dashboard?sample=1"} transitionTypes={NAV_FORWARD} className="rounded-chip text-ink-2 hover:text-ink max-md:-mx-2 max-md:inline-flex max-md:min-h-11 max-md:items-center max-md:px-2">
                        {t("nav.dashboard")}
                      </Link>
                    </li>
                  </ul>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-stroke pt-6 text-small max-md:col-span-2 md:col-span-3">
                  <span className="inline-flex items-center gap-2 text-ink">
                    <LogoMark size={16} />
                    {testnet ? t("footer.testnet") : t("footer.mainnet")}
                  </span>
                  {testnet && <span>{t("footer.testCoins")}</span>}
                </div>
              </div>
            )}
          </footer>
        )}
      </div>
    </PageTransition>
  );
}
