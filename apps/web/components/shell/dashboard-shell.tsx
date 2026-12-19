"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, useEffect, useState, useSyncExternalStore } from "react";
import { AlertCircle, FileText, Handshake, Home, KeyRound, LogOut, Menu, Rows3, Settings2 } from "lucide-react";
import { Logo } from "@/components/primitives/logo";
import { MockBanner } from "@/components/primitives/banners";
import { LangSwitch } from "@/components/primitives/lang-switch";
import { useNetwork } from "@/components/primitives/network";
import { ThemeToggle } from "@/components/primitives/theme-toggle";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { ApiError, api } from "@/lib/api";
import { USE_MOCKS } from "@/lib/config";
import { clearAdminRefused, getAdminToken, peekAdminRefused, setAdminToken, subscribeAdminToken } from "@/lib/admin-token";
import { common } from "@/lib/i18n/common";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/dashboard", key: "dashboard.nav.overview", icon: Home },
  { href: "/dashboard/ledger", key: "dashboard.nav.ledger", icon: Rows3 },
  { href: "/dashboard/deals", key: "dashboard.nav.deals", icon: Handshake },
  { href: "/dashboard/esep", key: "dashboard.nav.esep", icon: FileText },
  { href: "/dashboard/plans", key: "dashboard.nav.plans", icon: Settings2 },
] as const;

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const t = useT(common);
  const path = usePathname();
  return (
    <nav aria-label={t("nav.dashboard")} className="grid gap-1">
      {NAV.map(({ href, key, icon: Icon }) => {
        const active = href === "/dashboard" ? path === href : path.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-11 items-center gap-3 rounded-control px-3 text-ui font-medium text-ink-2 transition-colors duration-(--dur-ui) ease-q hover:bg-glass hover:text-ink lg:h-10",
              active && "bg-glass-strong text-ink shadow-(--glass-rim)",
            )}
          >
            <Icon className="size-[18px]" aria-hidden />
            {t(key)}
          </Link>
        );
      })}
    </nav>
  );
}

/**
 * F-DASH-1: one creator per instance, signs in with ADMIN_TOKEN. The token is checked with one cheap admin
 * GET before it is stored, so a wrong token (or a server with no ADMIN_TOKEN) says so instead of silently
 * showing the form again (W7, W50). A 429 shows the server's own message. The button stays enabled; an
 * empty field is reported on submit.
 */
function SignIn() {
  const t = useT(common);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expired] = useState(() => peekAdminRefused());
  useEffect(() => clearAdminRefused(), []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const token = value.trim();
    if (busy) return;
    if (!token) {
      setError(t("dashboard.tokenEmpty"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.admin.verifyToken(token);
      setAdminToken(token);
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "unavailable";
      setError(
        code === "unauthorized"
          ? t("dashboard.refused")
          : code === "rate_limited"
            ? (err as ApiError).message || t("error.rateLimited")
            : err instanceof ApiError && err.status === 0
              ? t("error.network")
              : t("error.generic"),
      );
      setBusy(false);
    }
  }

  return (
    <main id="main" tabIndex={-1} className="grid min-h-dvh place-items-center px-gutter py-10 outline-none">
      <div className="glass grid w-full max-w-[400px] gap-6 p-6 sm:p-8">
        <Logo href="/" />
        <div className="grid gap-2">
          <h1 className="text-h1">{t("dashboard.signInTitle")}</h1>
          <p className="text-small">{t("dashboard.signInBody")}</p>
        </div>
        {expired && !error && (
          <p role="status" className="glass-strong flex items-start gap-2 rounded-control px-3 py-2.5 text-small text-ink">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
            {t("dashboard.expiredSession")}
          </p>
        )}
        <form className="grid gap-4" onSubmit={submit} noValidate>
          <div className="grid gap-2">
            <Label htmlFor="admin-token">{t("dashboard.tokenLabel")}</Label>
            <Input
              id="admin-token"
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={value}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "admin-token-error" : undefined}
              onChange={(e) => {
                setValue(e.target.value);
                if (error) setError(null);
              }}
            />
            <FieldError id="admin-token-error">{error}</FieldError>
          </div>
          <Button type="submit" size="lg" loading={busy}>
            <KeyRound aria-hidden />
            {busy ? t("dashboard.checking") : t("button.signIn")}
          </Button>
        </form>
      </div>
    </main>
  );
}

/** Before hydration the token (sessionStorage) is unknown: a quiet frame, not a blank page or a flash of the form. */
function Checking() {
  const t = useT(common);
  return (
    <main id="main" tabIndex={-1} className="grid min-h-dvh place-items-center px-gutter outline-none">
      <div role="status" className="grid justify-items-center gap-4">
        <Logo href="/" />
        <span className="sr-only">{t("loading")}</span>
      </div>
    </main>
  );
}

const noop = () => () => {};

/**
 * Dashboard frame. Signed out: the sign-in card, and the page kept inside <Activity mode="hidden">, so
 * Next can still validate the route but the page mounts no effects and sends no admin requests (W6, W23).
 * Signing in (or a new token) remounts the page for a fresh load. Sign out also clears the Esep data
 * this tab kept for printing (lib/admin-token.ts, W24).
 */
export function DashboardShell({ children }: { children: React.ReactNode }) {
  const t = useT(common);
  const net = useNetwork();
  const [open, setOpen] = useState(false);
  const hydrated = useSyncExternalStore(noop, () => true, () => false);
  const token = useSyncExternalStore(subscribeAdminToken, getAdminToken, () => null);
  const authed = USE_MOCKS || Boolean(token);

  if (!authed) {
    return (
      <>
        {hydrated ? <SignIn /> : <Checking />}
        <Activity mode="hidden">{children}</Activity>
      </>
    );
  }

  const footer = (
    <div className="mt-auto grid gap-3 pt-6">
      <LangSwitch className="justify-self-start" />
      <div className="flex items-center gap-1">
        <ThemeToggle />
        {!USE_MOCKS && (
          <Button variant="ghost" size="sm" onClick={() => setAdminToken(null)}>
            <LogOut aria-hidden /> {t("button.signOut")}
          </Button>
        )}
      </div>
    </div>
  );

  // Which network this console works on, always in view above the links (it is a label, not a switch).
  const network = (
    <div className="mb-4 flex items-center gap-3 rounded-control border border-stroke bg-glass px-3 py-2.5">
      <span className="size-2 shrink-0 rounded-full bg-ink" aria-hidden />
      <div className="grid min-w-0">
        <span className="truncate text-ui font-medium">{net.testnet ? t("dashboard.testnet") : t("dashboard.mainnet")}</span>
        {USE_MOCKS && <span className="truncate text-label">{t("dashboard.sampleData")}</span>}
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh pt-safe">
      {USE_MOCKS && <MockBanner className="no-print" />}
      <div className="lg:grid lg:grid-cols-[272px_minmax(0,1fr)]">
        <aside className={cn("no-print surface sticky top-3 m-3 mr-0 hidden flex-col overflow-y-auto p-3 pt-5 lg:flex", USE_MOCKS ? "h-[calc(100dvh-3.5rem)]" : "h-[calc(100dvh-1.5rem)]")}>
          <Logo href="/dashboard" className="mb-5 px-2" />
          {network}
          <NavLinks />
          {footer}
        </aside>

        <div className="glass-strong no-print sticky top-0 z-30 flex h-16 items-center justify-between rounded-none border-x-0 border-t-0 px-gutter shadow-(--glass-rim) lg:hidden">
          <Logo href="/dashboard" />
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" aria-label={t("nav.openMenu")}>
                <Menu aria-hidden />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="flex w-72 flex-col p-5">
              <SheetTitle className="sr-only">{t("nav.menu")}</SheetTitle>
              <Logo href="/dashboard" className="mb-6" onClick={() => setOpen(false)} />
              {network}
              <NavLinks onNavigate={() => setOpen(false)} />
              {footer}
            </SheetContent>
          </Sheet>
        </div>

        <main
          id="main"
          tabIndex={-1}
          key={token ?? "mock"}
          className="mx-auto grid w-full max-w-dash content-start gap-6 px-4 py-6 outline-none sm:px-6 lg:px-10 lg:py-10"
        >
          {children}
        </main>
      </div>
    </div>
  );
}

/** Page title row used by every dashboard page. */
export function PageHead({ title, sub, actions }: { title: string; sub?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="grid gap-1.5">
        <h1 className="text-h1">{title}</h1>
        {sub && <p className="text-small">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
