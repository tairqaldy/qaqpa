"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { FileText, Handshake, Home, KeyRound, LogOut, Menu, Rows3, Settings2 } from "lucide-react";
import { Logo, Pill } from "@/components/primitives/logo";
import { MockBanner } from "@/components/primitives/banners";
import { ThemeToggle } from "@/components/primitives/theme-toggle";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { GlassCard } from "@/components/primitives/glass-card";
import { USE_MOCKS } from "@/lib/config";
import { getAdminToken, setAdminToken, subscribeAdminToken } from "@/lib/admin-token";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/dashboard", label: "Overview", icon: Home },
  { href: "/dashboard/ledger", label: "Ledger", icon: Rows3 },
  { href: "/dashboard/deals", label: "Deals", icon: Handshake },
  { href: "/dashboard/esep", label: "Esep", icon: FileText },
  { href: "/dashboard/plans", label: "Plans", icon: Settings2 },
] as const;

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const path = usePathname();
  return (
    <nav aria-label="Dashboard" className="grid gap-1">
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = href === "/dashboard" ? path === href : path.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink-2 transition-colors hover:bg-glass hover:text-ink",
              active && "bg-glass-strong text-ink",
            )}
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

/** F-DASH-1: one creator per instance, signs in with ADMIN_TOKEN. Skipped with mock data. */
function SignIn({ onDone }: { onDone: () => void }) {
  const [value, setValue] = useState("");
  return (
    <div className="grid min-h-dvh place-items-center px-4">
      <GlassCard className="grid w-full max-w-sm gap-4 p-6">
        <Logo href={null} />
        <div className="grid gap-1">
          <h1 className="font-serif text-3xl">Creator sign-in</h1>
          <p className="text-sm text-ink-2">Paste the admin token from your server&apos;s .env. It stays in this tab only.</p>
        </div>
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!value.trim()) return;
            setAdminToken(value.trim());
            onDone();
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="admin-token">Admin token</Label>
            <Input id="admin-token" type="password" autoComplete="off" value={value} onChange={(e) => setValue(e.target.value)} />
          </div>
          <Button type="submit" size="lg">
            <KeyRound aria-hidden /> Sign in
          </Button>
        </form>
      </GlassCard>
    </div>
  );
}

const noop = () => () => {};

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const hydrated = useSyncExternalStore(noop, () => true, () => false);
  const token = useSyncExternalStore(subscribeAdminToken, getAdminToken, () => null);
  const authed = USE_MOCKS || Boolean(token);

  // Next's instant-navigation check needs {children} in every branch, so the page is always
  // rendered: hidden until sign-in, and remounted (fresh load) when the token changes.
  if (!authed) {
    return (
      <>
        {hydrated && <SignIn onDone={() => {}} />}
        <div hidden key="signed-out">{children}</div>
      </>
    );
  }

  const footer = (
    <div className="mt-auto grid gap-3 pt-6">
      <Pill className="justify-self-start">Testnet{USE_MOCKS ? " · sample data" : ""}</Pill>
      <div className="flex items-center gap-1">
        <ThemeToggle />
        {!USE_MOCKS && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setAdminToken(null)}
          >
            <LogOut aria-hidden /> Sign out
          </Button>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh">
      {USE_MOCKS && <MockBanner className="no-print" />}
      <div className="lg:grid lg:grid-cols-[232px_1fr]">
        <aside className="no-print sticky top-0 hidden h-dvh flex-col border-r border-stroke px-4 py-6 lg:flex">
          <Logo href="/dashboard" className="mb-6 px-2" />
          <NavLinks />
          {footer}
        </aside>

        <div className="no-print sticky top-0 z-30 flex items-center justify-between border-b border-stroke bg-background/80 px-4 py-3 backdrop-blur lg:hidden">
          <Logo href="/dashboard" />
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Open menu">
                <Menu aria-hidden />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="flex w-64 flex-col p-5">
              <SheetTitle className="sr-only">Menu</SheetTitle>
              <Logo href="/dashboard" className="mb-6" />
              <NavLinks onNavigate={() => setOpen(false)} />
              {footer}
            </SheetContent>
          </Sheet>
        </div>

        <main key={token ?? "mock"} className="mx-auto grid w-full max-w-[1200px] content-start gap-5 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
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
        <h1 className="font-serif text-4xl leading-none sm:text-[40px]">{title}</h1>
        {sub && <p className="text-sm text-ink-2">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
