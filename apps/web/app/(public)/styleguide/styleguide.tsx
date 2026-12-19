"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Wallet } from "lucide-react";
import { GlassCard } from "@/components/primitives/glass-card";
import { MoneyText } from "@/components/primitives/money-text";
import { Stepper, StatusDot } from "@/components/primitives/stepper";
import { DemoBanner, MockBanner, TestnetBanner } from "@/components/primitives/banners";
import { QrCode } from "@/components/primitives/qr-code";
import { CopyField } from "@/components/primitives/copy-field";
import { Countdown } from "@/components/primitives/countdown";
import { Logo, Pill } from "@/components/primitives/logo";
import { ThemeToggle } from "@/components/primitives/theme-toggle";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/api";
import { USE_MOCKS } from "@/lib/config";
import { MOCK_DEALS, MOCK_PASSES } from "@/lib/mock-server";
import type { SummaryDTO } from "@/lib/dto";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-3 border-t border-stroke pt-5">
      <h2 className="font-serif text-2xl">{title}</h2>
      {children}
    </section>
  );
}

export function Styleguide() {
  const [summary, setSummary] = useState<SummaryDTO | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [until] = useState(() => new Date(Date.now() + 30 * 60_000).toISOString());
  useEffect(() => {
    api.admin.summary("2026-12").then(setSummary, (e: Error) => setErr(e.message));
  }, []);

  return (
    <div className="mx-auto grid max-w-5xl gap-8 px-4 py-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="grid gap-2">
          <Logo />
          <h1 className="font-serif text-5xl leading-none">Style guide</h1>
          <p className="max-w-[60ch] text-sm text-ink-2">
            Tokens from design.md §3 and the primitives every screen is built from. Dark is the default theme.
          </p>
        </div>
        <ThemeToggle />
      </header>

      <Section title="Type">
        <p className="font-serif text-6xl leading-none">Private access. Provable income.</p>
        <p className="text-base">Geist Sans for UI text. Short, calm, exact.</p>
        <p className="font-mono text-sm text-ink-2">Geist Mono · utest1PLACEHOLDERpassaddress · 0,00632766</p>
        <p className="eyebrow">Eyebrow label</p>
      </Section>

      <Section title="Colour">
        <div className="flex flex-wrap gap-3 text-xs">
          {[
            ["bg", "bg-background"], ["bg-2", "bg-bg-2"], ["glass", "bg-glass"], ["glass-strong", "bg-glass-strong"],
            ["text", "bg-ink"], ["text-2", "bg-ink-2"], ["text-3", "bg-ink-3"], ["gold · confirmed money only", "bg-gold"],
            ["warn", "bg-warn"], ["danger", "bg-danger"],
          ].map(([name, cls]) => (
            <div key={name} className="grid w-28 gap-1.5">
              <span className={`h-12 rounded-lg border border-stroke ${cls}`} />
              <span className="text-ink-2">{name}</span>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Banners">
        <div className="overflow-hidden rounded-xl border border-stroke">
          <MockBanner />
          <DemoBanner />
          <TestnetBanner />
        </div>
      </Section>

      <Section title="Buttons, badges, pills">
        <div className="flex flex-wrap items-center gap-2">
          <Button size="xl"><Wallet aria-hidden /> Open in wallet</Button>
          <Button size="lg">Primary</Button>
          <Button size="lg" variant="outline">Outline</Button>
          <Button size="lg" variant="ghost">Ghost</Button>
          <Button size="lg" variant="destructive">Delete my data</Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge>Default</Badge>
          <Badge variant="outline">Outline</Badge>
          <Badge variant="secondary">Secondary</Badge>
          <Badge className="border-gold bg-gold-soft text-gold-ink">Active</Badge>
          <Pill>Testnet</Pill>
          <Pill>Buyer · Testnet</Pill>
          <span className="inline-flex items-center gap-2 text-sm text-ink-2"><StatusDot tone="live" /> live</span>
          <span className="inline-flex items-center gap-2 text-sm text-ink-2"><StatusDot tone="gold" /> confirmed</span>
        </div>
      </Section>

      <Section title="GlassCard, MoneyText, Countdown">
        <div className="grid gap-4 sm:grid-cols-2">
          <GlassCard className="grid gap-3 p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="eyebrow">Pass 1042 · Insider KZ</p>
                <h3 className="mt-1.5 font-serif text-[28px] leading-none">Join the channel</h3>
              </div>
              <Countdown until={until} />
            </div>
            <div className="grid gap-0.5">
              <span className="text-xs text-ink-3">Send exactly</span>
              <MoneyText zec="0.00632766" className="text-3xl font-medium" />
              <span className="text-sm text-ink-2"><MoneyText kzt="2000.00" /> at today&apos;s rate</span>
            </div>
          </GlassCard>
          <GlassCard className="grid content-start gap-2 p-4">
            <p className="eyebrow">Money states</p>
            <p>Waiting: <MoneyText zec="0.05" /></p>
            <p>Confirmed: <MoneyText zec="0.0495" confirmed /> · <MoneyText kzt="96000" confirmed /></p>
            <p className="text-sm text-ink-2">Gold appears only once money has landed.</p>
          </GlassCard>
        </div>
      </Section>

      <Section title="Stepper">
        <GlassCard className="grid gap-3 p-4">
          <Stepper steps={["Waiting", "Seen", "Confirmed", "You're in"]} current={step} done={step === 3} gold={step >= 2} />
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setStep((s) => Math.min(3, s + 1))}>Next status</Button>
            <Button variant="ghost" size="sm" onClick={() => setStep(0)}>Reset</Button>
          </div>
        </GlassCard>
      </Section>

      <Section title="QR and copy fields">
        <GlassCard className="grid gap-4 p-4 sm:grid-cols-[180px_1fr] sm:items-center">
          <QrCode value="zcash:utest1PLACEHOLDERpassaddress?amount=0.00632766&memo=UGFzcyAxMDQy" label="Payment QR code" />
          <div className="grid gap-3">
            <CopyField label="Address" value="utest1PLACEHOLDERpassaddress" />
            <CopyField label="Amount" value="0.00632766" />
          </div>
        </GlassCard>
      </Section>

      <Section title={`Mocks through lib/api.ts ${USE_MOCKS ? "(NEXT_PUBLIC_USE_MOCKS=1)" : "(live API)"}`}>
        <GlassCard className="grid gap-2 p-4 text-sm">
          {summary ? (
            <p>
              GET /api/admin/summary → {summary.activeMembers} members, <MoneyText kzt={summary.revenue.kzt} confirmed /> this month
            </p>
          ) : err ? (
            <p className="text-danger">{err}</p>
          ) : (
            <p className="text-ink-3">Loading…</p>
          )}
          {USE_MOCKS && (
            <div className="grid gap-2 pt-2 sm:grid-cols-2">
              <div className="grid gap-1">
                <p className="eyebrow">Pass pages</p>
                {Object.keys(MOCK_PASSES).map((t) => (
                  <Link key={t} href={`/p/${t}`} className="underline decoration-stroke-strong underline-offset-4 hover:decoration-ink">/p/{t}</Link>
                ))}
              </div>
              <div className="grid content-start gap-1">
                <p className="eyebrow">Deal pages</p>
                {Object.keys(MOCK_DEALS).map((t) => (
                  <Link key={t} href={`/d/${t}`} className="underline decoration-stroke-strong underline-offset-4 hover:decoration-ink">/d/{t}</Link>
                ))}
                <Link href="/dashboard" className="mt-2 underline decoration-stroke-strong underline-offset-4 hover:decoration-ink">/dashboard</Link>
              </div>
            </div>
          )}
        </GlassCard>
      </Section>
    </div>
  );
}
