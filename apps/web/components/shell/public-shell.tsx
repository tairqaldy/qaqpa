"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { FlagBanners } from "@/components/primitives/banners";
import { LangSwitch, PrefsMenu } from "@/components/primitives/lang-switch";
import { Logo, LogoMark } from "@/components/primitives/logo";
import { useNetwork } from "@/components/primitives/network";
import { ThemeToggle } from "@/components/primitives/theme-toggle";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { common } from "@/lib/i18n/common";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Public navigation. Page teams own these routes; the labels live in lib/i18n/common.ts (nav.*). */
export const PUBLIC_NAV = [
  { href: "/how-it-works", key: "nav.howItWorks" },
  { href: "/privacy", key: "nav.privacy" },
  { href: "/start", key: "nav.start" },
  { href: "/creators", key: "nav.creators" },
] as const;

const SOURCE_URL = "https://github.com/tairqaldy/qaqpa";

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
  const t = useT(common);
  const path = usePathname();
  return (
    <ul className={cn(vertical ? "grid gap-1" : "flex items-center gap-1")}>
      {PUBLIC_NAV.map(({ href, key }) => {
        const active = path === href || path.startsWith(`${href}/`);
        return (
          <li key={href}>
            <Link
              href={href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex items-center rounded-control text-ink-2 transition-colors duration-(--dur-ui) ease-q hover:text-ink",
                vertical ? "h-12 w-full px-3 text-h3 font-medium hover:bg-glass-strong" : "h-9 px-3 text-ui font-medium",
                active && "text-ink",
                active && vertical && "bg-glass-strong",
              )}
            >
              {t(key)}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The frame for every public page: banners (testnet, demo, sample data), a sticky glass header with the
 * logo, nav, language switch and theme toggle, the page, and the footer.
 *   <PublicShell width="landing">…sections…</PublicShell>        landing: main has no padding of its own
 *   <PublicShell flags={pass} right={<Pill>…</Pill>}>…</PublicShell>   pay pages (560, nav hidden)
 * `brand` replaces the logo, `right` adds to the header, `flags` makes the banners follow a response
 * (otherwise /api/health decides), `nav` shows or hides the links (default: hidden on pay pages).
 * Narrow screens: the brand truncates before anything on the right does; on pay pages under 640 px the
 * language switch and theme toggle fold into one 44 px <PrefsMenu>, on other pages into the menu sheet.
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
  const net = useNetwork();
  const [open, setOpen] = useState(false);
  const pay = width === "pay" || width === "narrow";
  const showNav = nav ?? !pay;
  const w = WIDTH[width];
  const testnet = flags?.testnet ?? net.testnet;

  return (
    <div className="flex min-h-dvh flex-col pt-safe">
      <FlagBanners testnet={flags?.testnet} demo={flags?.demo} />
      <header className="glass-strong no-print sticky top-safe z-40 rounded-none border-x-0 border-t-0 shadow-(--glass-rim)">
        <div className={cn("mx-auto flex h-16 w-full items-center gap-3 px-gutter", w)}>
          <div className="-m-1 flex min-w-0 flex-1 items-center gap-2 overflow-hidden p-1 md:flex-initial">{brand ?? <Logo />}</div>
          {showNav && (
            <nav aria-label={t("nav.main")} className="ml-4 hidden md:block">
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
                  <Button variant="ghost" size="icon" className="md:hidden" aria-label={t("nav.openMenu")}>
                    <Menu aria-hidden />
                  </Button>
                </SheetTrigger>
                <SheetContent side="right" className="flex w-[86%] max-w-sm flex-col gap-6 p-5 pt-6">
                  <SheetTitle className="sr-only">{t("nav.menu")}</SheetTitle>
                  <Logo onClick={() => setOpen(false)} />
                  <nav aria-label={t("nav.main")}>
                    <NavLinks vertical onNavigate={() => setOpen(false)} />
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
              <Link href="/privacy" className="rounded-chip underline decoration-stroke-strong underline-offset-4 hover:text-ink">
                {t("nav.privacy")}
              </Link>
              <Link href="/how-it-works" className="rounded-chip underline decoration-stroke-strong underline-offset-4 hover:text-ink">
                {t("nav.howItWorks")}
              </Link>
            </div>
          ) : (
            <div className="mx-auto grid w-full max-w-landing gap-10 px-gutter py-12 md:grid-cols-[1.4fr_1fr_1fr]">
              <div className="grid content-start gap-3">
                <Logo />
                <p className="max-w-[36ch] text-small">{t("footer.tagline")}</p>
              </div>
              <div className="grid content-start gap-3">
                <p className="text-label">{t("footer.product")}</p>
                <ul className="grid gap-2 text-ui">
                  {PUBLIC_NAV.map(({ href, key }) => (
                    <li key={href}>
                      <Link href={href} className="rounded-chip text-ink-2 hover:text-ink">
                        {t(key)}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="grid content-start gap-3">
                <p className="text-label">{t("footer.learn")}</p>
                <ul className="grid gap-2 text-ui">
                  <li>
                    <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer" className="rounded-chip text-ink-2 hover:text-ink">
                      {t("footer.source")}
                    </a>
                  </li>
                  <li>
                    <Link href="/styleguide" className="rounded-chip text-ink-2 hover:text-ink">
                      {t("footer.styleguide")}
                    </Link>
                  </li>
                  <li>
                    <Link href="/dashboard" className="rounded-chip text-ink-2 hover:text-ink">
                      {t("nav.dashboard")}
                    </Link>
                  </li>
                </ul>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-stroke pt-6 text-small md:col-span-3">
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
  );
}
