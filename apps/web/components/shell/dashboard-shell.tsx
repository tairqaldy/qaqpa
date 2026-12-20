"use client";

// The creator dashboard's frame (flow spec §6 intro, §6.1, §1.5 nav-tab, D10; job B1).
//   Signed out, no sample:  the testnet banner, a slim header (logo, language, theme) and the sign-in card.
//   Signed in or sample:    a 220 px sidebar from 1024 px (logo, the five tabs, network, language, theme, sign out);
//                           below 1024 a sticky glass bar with the tabs in a row: a full-width tab bar under 640 px,
//                           pills that scroll sideways from 640 px.
// Sample mode (components/dashboard/use-admin.ts) is on when this tab has the flag, which ?sample=1 on any /dashboard
// URL sets once: the frame then shows the sample banner with "Exit sample" under the testnet one, and every tab
// reads the fixtures; no admin request leaves the browser. One creator per instance signs in with ADMIN_TOKEN.
// Signed out, the page stays inside <Activity mode="hidden">: Next can still validate the route, but the page mounts
// no effects and sends no admin requests (W6, W23). A new token or a switch into or out of the sample remounts the
// page for a fresh load. Sign out also clears the Esep data this tab kept for printing (lib/admin-token.ts, W24).
// Motion: the tabs link with transitionTypes NAV_TAB, and each tab's page.tsx wraps its content in <TabTransition>,
// so the content crossfades in 180 ms while the sidebar and the bar (view-transition-name site-header) and the
// banners (site-banners) stay still. After sign-in or "Look around with sample data" the card folds and the
// content rises (y 8 → 0, opacity, 320 ms; opacity only under reduced motion). No WebGL anywhere here (D10).

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { motion } from "motion/react";
import { Database, FileText, Handshake, Home, LogOut, Rows3, Settings2, X } from "lucide-react";
import { SignIn, type SignInError } from "@/components/dashboard/sign-in";
import { exitSampleMode, setSampleMode, takeSampleQuery, useSampleMode } from "@/components/dashboard/use-admin";
import { NAV_TAB } from "@/components/flow/page-transition";
import { FlagBanners } from "@/components/primitives/banners";
import { LangSwitch, PrefsMenu } from "@/components/primitives/lang-switch";
import { Logo, Pill } from "@/components/primitives/logo";
import { useNetwork } from "@/components/primitives/network";
import { ThemeToggle } from "@/components/primitives/theme-toggle";
import { Button } from "@/components/ui/button";
import { getAdminToken, setAdminToken, subscribeAdminToken } from "@/lib/admin-token";
import { USE_MOCKS } from "@/lib/config";
import { useT } from "@/lib/i18n";
import { common } from "@/lib/i18n/common";
import { dashShell } from "@/lib/i18n/flow/dash-shell";
import { cn } from "@/lib/utils";

export const DASH_NAV = [
  { href: "/dashboard", key: "dashboard.nav.overview", icon: Home },
  { href: "/dashboard/ledger", key: "dashboard.nav.ledger", icon: Rows3 },
  { href: "/dashboard/deals", key: "dashboard.nav.deals", icon: Handshake },
  { href: "/dashboard/esep", key: "dashboard.nav.esep", icon: FileText },
  { href: "/dashboard/plans", key: "dashboard.nav.plans", icon: Settings2 },
] as const;

const EASE = [0.2, 0.8, 0.2, 1] as const;

/**
 * Preview routes (/styleguide/flow/dash/*) draw the frame without reading the token or the sample flag:
 * `{ gate: "signin", error }` shows the sign-in card (with that error under the field; Sign in sends nothing),
 * `{ gate: "app", sample }` shows the sidebar and the tabs around `children` (with the sample banner when `sample`).
 */
export type ShellPreview = { gate: "signin"; error?: SignInError } | { gate: "app"; sample?: boolean };

function isActive(path: string, href: string) {
  return href === "/dashboard" ? path === href : path === href || path.startsWith(`${href}/`);
}

/**
 * The five tabs: a column in the sidebar; below 1024 px a row in the bar. Under 640 px the row is a tab bar that fills
 * the width (icon over a short label, 44 px tall as the row is, so the sticky offsets below the bar stay) and shows every
 * tab on a 320 px phone in EN, RU and KK; from 640 px it is a row of pills that scrolls sideways when it runs out of room.
 */
function TabLinks({ row = false }: { row?: boolean }) {
  const t = useT(common);
  const ts = useT(dashShell);
  const path = usePathname();
  const list = useRef<HTMLUListElement>(null);

  // Keep the current tab in view in the scrolling row (640 to 1023 px; the tab bar below that never scrolls).
  useEffect(() => {
    if (!row) return;
    const ul = list.current;
    const on = ul?.querySelector<HTMLElement>('[aria-current="page"]');
    const box = ul?.parentElement;
    if (!ul || !on || !box) return;
    const b = box.getBoundingClientRect();
    const r = on.getBoundingClientRect();
    const pad = 24;
    if (r.left < b.left + pad) box.scrollLeft += r.left - b.left - pad;
    else if (r.right > b.right - pad) box.scrollLeft += r.right - b.right + pad;
  }, [row, path]);

  return (
    <nav
      aria-label={ts("shell.sections")}
      className={cn(
        row &&
          // From 640 px the right edge fades over 40 px, so a tab cut by the edge reads as "more to scroll"; the list
          // ends 40 px in, so the last tab is solid once the row is scrolled to its end.
          "px-gutter sm:overflow-x-auto sm:overscroll-x-contain sm:px-0 sm:[mask-image:linear-gradient(to_right,transparent,#000_16px,#000_calc(100%-40px),transparent)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
      )}
    >
      <ul ref={list} className={cn(row ? "flex gap-1 pb-2 sm:w-max sm:pr-10 sm:pl-gutter" : "grid gap-1")}>
        {DASH_NAV.map(({ href, key, icon: Icon }) => {
          const active = isActive(path, href);
          return (
            // In the tab bar each tab starts at its label's width and shares what is left, so a long label
            // (KK «Мәмілелер») gets the room it needs and five tabs fit at 320 px.
            <li key={href} className={cn(row && "min-w-0 flex-auto sm:flex-none")}>
              <Link
                href={href}
                transitionTypes={NAV_TAB}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center font-medium text-ink-2 transition-colors duration-(--dur-ui) ease-q hover:text-ink",
                  row
                    ? "h-11 min-w-11 flex-col justify-center gap-1 rounded-control px-1 text-[0.75rem] leading-none sm:flex-row sm:gap-2.5 sm:rounded-full sm:px-3.5 sm:text-ui"
                    : "h-10 gap-2.5 rounded-control px-3 text-ui hover:bg-glass",
                  active && "bg-glass-strong text-ink shadow-(--glass-rim)",
                )}
              >
                <Icon className="size-[18px] shrink-0" aria-hidden />
                <span className={cn(row && "max-w-full truncate")}>{t(key)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** The testnet (and demo) banner, then the sample banner with "Exit sample". Never moves in a view transition. */
function Notices({ sample, onExit }: { sample: boolean; onExit: () => void }) {
  const t = useT(common);
  const ts = useT(dashShell);
  const net = useNetwork();
  const any = net.testnet || net.demo || sample || USE_MOCKS;
  return (
    <div style={{ viewTransitionName: "site-banners" }} className="no-print" {...(any ? { role: "region", "aria-label": ts("shell.notices") } : {})}>
      <FlagBanners />
      {sample && (
        <div className="flex items-center justify-between gap-3 border-b border-dashed border-stroke-strong bg-glass-strong px-gutter py-1.5 text-small text-ink sm:justify-center sm:gap-4">
          <p className="flex min-w-0 items-start gap-2 text-pretty">
            <Database className="mt-[0.2em] size-3.5 shrink-0" aria-hidden />
            {t("banner.mock")}
          </p>
          <Button variant="secondary" size="sm" className="shrink-0 max-sm:h-11" onClick={onExit}>
            <X aria-hidden />
            {ts("sample.exit")}
          </Button>
        </div>
      )}
    </div>
  );
}

const noop = () => () => {};

export function DashboardShell({ children, preview }: { children: ReactNode; preview?: ShellPreview }) {
  const t = useT(common);
  const net = useNetwork();
  const hydrated = useSyncExternalStore(noop, () => true, () => false);
  const token = useSyncExternalStore(subscribeAdminToken, getAdminToken, () => null);
  const sampleFlag = useSampleMode();
  // Set when the visitor arrives from the sign-in card, so only that entrance rises (not every page load).
  const [arrived, setArrived] = useState(false);

  // ?sample=1 on any dashboard URL: read once, before the first paint, so the card never flashes.
  useLayoutEffect(() => {
    if (!preview) takeSampleQuery();
  }, [preview]);

  const sample = preview ? preview.gate === "app" && Boolean(preview.sample) : sampleFlag;
  const gate: "checking" | "signin" | "app" = preview ? preview.gate : !hydrated ? "checking" : sample || USE_MOCKS || token ? "app" : "signin";
  const mode = sample ? "sample" : (token ?? "mock");

  useEffect(() => {
    if (gate === "app" && arrived) document.getElementById("main")?.focus({ preventScroll: true });
  }, [gate, arrived]);

  const exit = () => {
    if (preview) return;
    setArrived(false);
    exitSampleMode();
  };

  if (gate !== "app") {
    return (
      <div className="flex min-h-dvh flex-col pt-safe">
        <Notices sample={false} onExit={exit} />
        <header className="no-print mx-auto flex h-16 w-full max-w-dash items-center gap-3 px-gutter">
          <Logo href="/" className="min-h-11" />
          <div className="ml-auto flex items-center gap-2">
            <PrefsMenu className="sm:hidden" />
            <LangSwitch className="hidden sm:inline-flex" />
            <ThemeToggle className="hidden sm:inline-flex" />
          </div>
        </header>
        <main id="main" tabIndex={-1} className="grid flex-1 grid-cols-[minmax(0,1fr)] place-items-center px-gutter pt-4 pb-16 outline-none sm:pb-24">
          {gate === "signin" ? (
            <SignIn
              preview={Boolean(preview)}
              initialError={preview?.gate === "signin" ? preview.error : undefined}
              onSignedIn={(v) => {
                setArrived(true);
                setAdminToken(v);
              }}
              onSample={() => {
                setArrived(true);
                setSampleMode(true);
              }}
            />
          ) : (
            <span role="status" className="sr-only">
              {t("loading")}
            </span>
          )}
        </main>
        {!preview && <Activity mode="hidden">{children}</Activity>}
      </div>
    );
  }

  const canSignOut = !preview && !sample && !USE_MOCKS && Boolean(token);
  const signOut = canSignOut && (
    <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => setAdminToken(null)}>
      <LogOut aria-hidden /> {t("button.signOut")}
    </Button>
  );

  return (
    <div className="min-h-dvh pt-safe lg:grid lg:grid-cols-[220px_minmax(0,1fr)]">
      <aside
        style={{ viewTransitionName: "site-header" }}
        className="no-print sticky top-0 hidden h-dvh flex-col border-r border-stroke px-3 py-6 lg:flex"
      >
        <Logo href="/" className="mb-8 self-start px-3" />
        <TabLinks />
        <div className="mt-auto grid gap-3 px-1 pt-6">
          <div className="flex flex-wrap gap-1.5">
            <Pill>{net.testnet ? t("dashboard.testnet") : t("dashboard.mainnet")}</Pill>
            {(sample || USE_MOCKS) && <Pill className="border-dashed">{t("dashboard.sampleData")}</Pill>}
          </div>
          <div className="flex items-center gap-1">
            <LangSwitch />
            <ThemeToggle />
          </div>
          {signOut}
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        <Notices sample={sample} onExit={exit} />
        <div
          style={{ viewTransitionName: "site-header" }}
          className="glass-strong no-print sticky top-safe z-30 rounded-none border-x-0 border-t-0 shadow-(--glass-rim) lg:hidden"
        >
          <div className="flex h-14 items-center gap-2 px-gutter">
            <Logo href="/" className="min-h-11" />
            <div className="ml-auto flex items-center gap-1">
              <PrefsMenu />
              {canSignOut && (
                <Button variant="ghost" size="icon" onClick={() => setAdminToken(null)} aria-label={t("button.signOut")} title={t("button.signOut")}>
                  <LogOut aria-hidden />
                </Button>
              )}
            </div>
          </div>
          <TabLinks row />
        </div>

        <motion.main
          key={mode}
          id="main"
          tabIndex={-1}
          initial={arrived ? { opacity: 0, y: 8 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, ease: EASE }}
          className="mx-auto grid w-full max-w-dash min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-6 px-gutter py-6 outline-none sm:px-6 lg:px-10 lg:py-10"
        >
          {children}
        </motion.main>
      </div>
    </div>
  );
}

/** Page title row used by every dashboard page: `text-h1` and right-aligned actions. */
export function PageHead({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="grid min-w-0 gap-1.5">
        <h1 className="text-h1">{title}</h1>
        {sub && <p className="text-small">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
