"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { ArrowRight, Info, Plus, Send, Trash2, Wallet } from "lucide-react";
import { PublicShell } from "@/components/shell/public-shell";
import { GlassCard } from "@/components/primitives/glass-card";
import { GlassHero } from "@/components/primitives/glass-hero";
import { Money, Tenge } from "@/components/primitives/money";
import { StatusChip, PASS_STATUS, DEAL_STATUS, LiveDot } from "@/components/primitives/status-chip";
import { Stepper, StatusDot } from "@/components/primitives/stepper";
import { DemoBanner, MockBanner, TestnetBanner } from "@/components/primitives/banners";
import { QrCode } from "@/components/primitives/qr-code";
import { CopyField } from "@/components/primitives/copy-field";
import { Countdown } from "@/components/primitives/countdown";
import { CountUp, CountUpZec } from "@/components/primitives/count-up";
import { Logo, LogoMark, Pill } from "@/components/primitives/logo";
import { ThemeToggle } from "@/components/primitives/theme-toggle";
import { LangSwitch, PrefsMenu } from "@/components/primitives/lang-switch";
import { ExplorerLink } from "@/components/primitives/explorer-link";
import { ErrorCard, PageSkeleton } from "@/components/primitives/page-skeleton";
import { Section } from "@/components/primitives/section";
import { useNetwork } from "@/components/primitives/network";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { DealStatus, PassStatus } from "@/lib/dto";
import { durationLabel } from "@/lib/format";
import { common } from "@/lib/i18n/common";
import { useLang, useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

// Sample values only (no API calls here: the style guide is public and must not touch admin routes).
const SAMPLE_ADDRESS =
  "utest1sample0qaqpa7styleguide9wrap4groups2of4chars8unified6address3shown5in4full0never1truncated7on2pay6screens9copy3the4raw8value5only";
const SAMPLE_URI = `zcash:${SAMPLE_ADDRESS}?amount=0.00632766&memo=UGFzcyAxMDQy`;
const REAL_TXID = "553a3862011205d1200b3151fe507df597b45b4c5a901686b8c044c3d9234c8c"; // live testnet deposit: 0.01 TAZ to escrow index 900 (docs/zcash.md, docs/verify.md)

const SAMPLES = {
  en: "Private access, provable income",
  ru: "Приватный доступ, доказуемый доход",
  kk: "Қақпа: жабық арнаға экрандалған төлем",
};

const TYPE: { cls: string; name: string; spec: string; amount?: boolean; mono?: boolean }[] = [
  { cls: "text-display-1", name: "display-1", spec: "72 / 44 · 600 · −0.045em (ru, kk −0.03em) · 1.0 · landing hero only" },
  { cls: "text-display-2", name: "display-2", spec: "48 / 34 · 600 · −0.035em (ru, kk −0.025em) · 1.05 · public section titles" },
  { cls: "text-h1", name: "h1", spec: "32 / 28 · 600 · −0.025em (ru, kk −0.018em) · 1.15 · page titles" },
  { cls: "text-h2", name: "h2", spec: "22 / 20 · 600 · −0.015em · 1.25" },
  { cls: "text-h3", name: "h3", spec: "19 · 600 · −0.01em · 1.35 · card titles, the wordmark" },
  { cls: "text-lead", name: "lead", spec: "18 / 17 · 400 · −0.005em · 1.55 · text-2" },
  { cls: "text-body", name: "body", spec: "15 · 400 · 1.55" },
  { cls: "text-ui", name: "ui", spec: "14 · 1.4 · size only · nav links, tabs, menus, table cells, toasts" },
  { cls: "text-small", name: "small", spec: "13 · 400 · 1.45 · text-2" },
  { cls: "text-label", name: "label", spec: "12 · 500 · 0.01em · 1.3 · text-3 · sentence case" },
  { cls: "text-amount-xl", name: "amount-xl", spec: "56 / 44 · 600 · −0.04em · tabular · unit 0.42em", amount: true },
  { cls: "text-amount", name: "amount", spec: "17 · 500 · tabular", amount: true },
  { cls: "text-mono", name: "mono", spec: "13 · Geist Mono · addresses, txids, memos, code", mono: true },
];

const COLOURS: { v: string; name: string; note: string }[] = [
  { v: "--bg", name: "bg", note: "page" },
  { v: "--bg-2", name: "bg-2", note: "page, raised" },
  { v: "--surface-1", name: "surface-1", note: "solid cards: money, forms, tables" },
  { v: "--surface-2", name: "surface-2", note: "inputs, wells" },
  { v: "--surface-3", name: "surface-3", note: "pressed, selected" },
  { v: "--glass", name: "glass", note: ".045 white" },
  { v: "--glass-strong", name: "glass-strong", note: ".08 white" },
  { v: "--stroke", name: "stroke", note: "hairlines" },
  { v: "--stroke-strong", name: "stroke-strong", note: "outlines, chips" },
  { v: "--text", name: "text (ink)", note: "primary text, focus ring" },
  { v: "--text-2", name: "text-2 (ink-2)", note: "secondary text" },
  { v: "--text-3", name: "text-3 (ink-3)", note: "labels ≥ 12 px only" },
  { v: "--gold", name: "gold", note: "confirmed money ONLY" },
  { v: "--gold-ink", name: "gold-ink", note: "gold text (light: #8A5D00)" },
  { v: "--gold-soft", name: "gold-soft", note: "confirmed chip fill" },
  { v: "--danger", name: "danger", note: "errors, money problems" },
  { v: "--danger-soft", name: "danger-soft", note: "error fill" },
  { v: "--focus", name: "focus", note: "2 px ring, 2 px offset" },
];

function Block({ id, title, note, children, className }: { id: string; title: string; note?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="grid min-w-0 scroll-mt-24 grid-cols-1 gap-6 border-t border-stroke pt-10">
      <header className="grid gap-1.5">
        <h2 id={`${id}-h`} className="text-h2">
          {title}
        </h2>
        {note && <p className="prose-width text-small">{note}</p>}
      </header>
      <div className={cn("grid min-w-0 grid-cols-1 gap-6", className)}>{children}</div>
    </section>
  );
}

function Row({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-[160px_minmax(0,1fr)] md:items-start">
      <p className="text-label md:pt-2.5">{label}</p>
      <div className={cn("flex flex-wrap items-center gap-3", className)}>{children}</div>
    </div>
  );
}

/** A busy backdrop: stripes, type, the coin still and two soft blobs, so glass has something to bend. */
function Busy({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("relative isolate overflow-hidden rounded-hero border border-stroke p-6 sm:p-10", className)}>
      <div aria-hidden className="absolute inset-0 -z-10 bg-[repeating-linear-gradient(115deg,var(--surface-3)_0_14px,transparent_14px_34px)] opacity-70" />
      <div aria-hidden className="absolute -top-16 -left-10 -z-10 size-72 rounded-full bg-[radial-gradient(circle,rgba(255,255,255,0.35),transparent_65%)]" />
      <div aria-hidden className="absolute -right-10 -bottom-20 -z-10 size-80 rounded-full bg-[radial-gradient(circle,rgba(244,183,40,0.35),transparent_65%)]" />
      {/* eslint-disable-next-line @next/next/no-img-element -- decoration on the style guide */}
      <img aria-hidden alt="" src="/coin/turn-00.png" className="absolute top-1/2 left-1/2 -z-10 size-72 -translate-x-1/2 -translate-y-1/2 opacity-90" />
      <p aria-hidden className="absolute inset-x-6 top-1/3 -z-10 text-display-1 text-ink/25 select-none">
        Qaqpa Qaqpa Қақпа Qaqpa
      </p>
      {children}
    </div>
  );
}

export function Styleguide() {
  const net = useNetwork();
  const t = useT(common);
  const { lang } = useLang();
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(1);
  const [ticker, setTicker] = useState(12450);
  const [period, setPeriod] = useState("1");
  const [until] = useState(() => new Date(Date.now() + 30 * 60_000).toISOString());
  const [soon] = useState(() => new Date(Date.now() + 45_000).toISOString());

  return (
    <PublicShell width="landing" nav>
      <div className="mx-auto grid w-full max-w-landing grid-cols-1 gap-14 px-4 pt-12 pb-24 sm:px-6">
        <header className="grid gap-5">
          <p className="text-label">Design system · apps/web</p>
          <h1 className="text-display-2">Style guide</h1>
          <p className="prose-width text-lead">
            Every token, type step, component and primitive the screens are built from, in their states. The rules live in
            .loop/web/contract.md and app/globals.css. Dark is the default; use the theme toggle in the header for light.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button asChild variant="secondary">
              <Link href="/styleguide/coins">
                The coin lab <ArrowRight aria-hidden />
              </Link>
            </Button>
            <Pill>Network: {net.ready ? net.network : "…"} · unit {net.unit}</Pill>
          </div>
          <nav aria-label="Sections" className="flex flex-wrap gap-x-4 gap-y-2 text-small">
            {["type", "colour", "tokens", "glass", "buttons", "forms", "data", "overlays", "money", "status", "pay", "brand", "layout"].map((s) => (
              <a key={s} href={`#${s}`} className="rounded-chip capitalize underline decoration-stroke-strong underline-offset-4 hover:text-ink">
                {s}
              </a>
            ))}
          </nav>
        </header>

        {/* ---------------- Type */}
        <Block id="type" title="Type" note="Geist for everything, Geist Mono only for addresses, txids, memos and code. Latin, Cyrillic and Kazakh (ә ғ қ ң ө ұ ү һ і) from one family. Sizes scale between 390 and 1440 px.">
          <div className="grid gap-8">
            {TYPE.map((s) => (
              <div key={s.name} className="grid grid-cols-1 gap-3 border-b border-stroke pb-7 last:border-b-0 md:grid-cols-[200px_minmax(0,1fr)]">
                <div className="grid content-start gap-1">
                  <p className="text-ui font-medium text-ink">text-{s.name}</p>
                  <p className="text-small">{s.spec}</p>
                </div>
                <div className="grid min-w-0 gap-2">
                  {s.amount ? (
                    <>
                      <p className={s.cls}>
                        0.00632766{s.name === "amount-xl" ? <span className="amount-unit">{net.unit}</span> : ` ${net.unit}`}
                      </p>
                      <p className={cn(s.cls, "text-gold-ink")}>
                        12 450{"\u202F"}₸{s.name === "amount-xl" ? <span className="amount-unit">confirmed</span> : ""}
                      </p>
                    </>
                  ) : s.mono ? (
                    <>
                      <p className={cn(s.cls, "[overflow-wrap:anywhere]")}>utest1su0c tvzu kd8m wcsg q6le fwja · {REAL_TXID.slice(0, 24)}…</p>
                      <p className={s.cls}>Kepil 7 release · memo UGFzcyAxMDQy</p>
                    </>
                  ) : (
                    (["en", "ru", "kk"] as const).map((l) => (
                      <p key={l} lang={l} className={cn(s.cls, "min-w-0")}>
                        {SAMPLES[l]}
                      </p>
                    ))
                  )}
                </div>
              </div>
            ))}
          </div>
        </Block>

        {/* ---------------- Colour */}
        <Block id="colour" title="Colour" note="Black and white. Gold only for confirmed money. Red only for errors and money problems, always with an icon and words. There is no warning hue.">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {COLOURS.map((c) => (
              <div key={c.v} className="surface grid gap-2 rounded-card p-3">
                <div className="h-16 rounded-chip border border-stroke" style={{ background: `var(${c.v})` }} />
                <div className="grid gap-0.5 px-0.5">
                  <p className="text-small font-medium text-ink">{c.name}</p>
                  <p className="text-mono text-label text-ink-3">{c.v}</p>
                  <p className="text-label font-normal text-ink-2">{c.note}</p>
                </div>
              </div>
            ))}
          </div>
        </Block>

        {/* ---------------- Tokens */}
        <Block id="tokens" title="Space, radius, motion" note="4 px grid. Radii 8 chips, 12 buttons and inputs, 20 cards, 28 hero panels and sheets. Ease out cubic-bezier(.2,.8,.2,1); 120 press, 180 UI, 320 enter, 640 coin gate.">
          <Row label="Spacing">
            {[4, 8, 12, 16, 24, 32, 48, 64, 96, 128].map((n) => (
              <div key={n} className="grid justify-items-center gap-1.5">
                <div className="rounded-xs bg-ink-2" style={{ width: Math.min(n, 128) / 2, height: Math.min(n, 128) / 2 }} />
                <span className="text-label tabular-nums">{n}</span>
              </div>
            ))}
          </Row>
          <Row label="Radius">
            {[
              ["chip", "rounded-chip"],
              ["control", "rounded-control"],
              ["card", "rounded-card"],
              ["hero", "rounded-hero"],
              ["full", "rounded-full"],
            ].map(([n, c]) => (
              <div key={n} className="grid justify-items-center gap-1.5">
                <div className={cn("size-16 border border-stroke-strong bg-glass-strong", c)} />
                <span className="text-label">{n}</span>
              </div>
            ))}
          </Row>
          <Row label="Widths">
            <p className="text-small">max-w-pay 560 · max-w-read 680 · max-w-dash 1120 · max-w-landing 1200 · prose-width 64ch</p>
          </Row>
          <Row label="Motion">
            <p className="text-small">--ease-out-q · --dur-press 120 · --dur-ui 180 · --dur-enter 320 · --dur-coin 640 · animate-rise (crossfade + 4 px rise) · loops stop after 3 pulses · reduced motion: crossfades only</p>
          </Row>
        </Block>

        {/* ---------------- Glass */}
        <Block id="glass" title="Glass" note="One recipe, three strengths. .glass for the frame, .glass-strong for nav, sheets, dialogs and toasts, .glass-hero for the landing hero and the pay panel only. Hover a card: the specular highlight follows the pointer (off on touch and with reduced motion). On desktop Chromium .glass-hero also refracts its backdrop at the rim (SVG displacement); elsewhere it stays plain blur. Rule: glass only where something scrolls or sits behind it; list rows and cards on the plain page are .surface. Inside glass, text-3 steps up to text-2 and the hero panel lifts both, so text stays at AA over the coin.">
          <Busy>
            <div className="grid gap-5 md:grid-cols-3">
              <GlassCard className="grid min-h-48 content-end gap-1 p-5">
                <p className="text-label">.glass</p>
                <p className="text-h3">Frame layer</p>
                <p className="text-small">bg .045, blur 20, saturate 140%, rim, sheen</p>
              </GlassCard>
              <GlassCard variant="strong" className="grid min-h-48 content-end gap-1 p-5">
                <p className="text-label">.glass-strong</p>
                <p className="text-h3">Nav, sheets, toasts</p>
                <p className="text-small">bg .08, blur 28</p>
              </GlassCard>
              <GlassCard variant="solid" className="grid min-h-48 content-end gap-1 p-5">
                <p className="text-label">.surface</p>
                <p className="text-h3">Money and forms</p>
                <p className="text-small">solid, never blurred</p>
              </GlassCard>
            </div>
          </Busy>
          <Busy className="py-12 sm:py-16">
            <GlassHero className="mx-auto grid max-w-pay gap-4 p-7 sm:p-9">
              <p className="text-label">.glass-hero · pay panel</p>
              <Money zec="0.00632766" size="xl" kzt="2000.00" />
              <p className="text-small">Send exactly this amount. The rim bends what is behind it.</p>
              <div className="flex flex-wrap gap-3">
                <Button>
                  <Wallet aria-hidden /> Open in wallet
                </Button>
                <Button variant="secondary">Copy address</Button>
              </div>
            </GlassHero>
          </Busy>
        </Block>

        {/* ---------------- Buttons */}
        <Block id="buttons" title="Buttons" note="One primary per screen. 44 px tall on mobile (48 for the main action: size lg/xl), 40 on desktop; small sizes keep a 44 px hit area. Focus: 2 px solid ring, 2 px offset. Disabled is a flat slab; prefer an enabled submit that validates.">
          <Row label="Variants">
            <Button>Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="destructive">
              <Trash2 aria-hidden /> Destructive
            </Button>
            <Button variant="link">Link</Button>
          </Row>
          <Row label="Sizes">
            <Button size="xs">xs</Button>
            <Button size="sm">sm</Button>
            <Button size="md">md</Button>
            <Button size="lg">lg</Button>
            <Button size="xl">
              xl <ArrowRight aria-hidden />
            </Button>
            <Button size="icon" variant="secondary" aria-label="Add">
              <Plus aria-hidden />
            </Button>
            <Button size="icon-sm" variant="ghost" aria-label="Info">
              <Info aria-hidden />
            </Button>
          </Row>
          <Row label="States">
            <Button disabled>Disabled</Button>
            <Button variant="secondary" disabled>
              Disabled
            </Button>
            <Button className="outline-2 outline-offset-2 outline-(--focus)">Focus ring</Button>
            <Button variant="secondary" className="outline-2 outline-offset-2 outline-(--focus)">
              Focus ring
            </Button>
            <Button variant="secondary" aria-invalid>
              Invalid
            </Button>
          </Row>
          <Row label="Loading">
            <Button
              loading={busy}
              onClick={() => {
                setBusy(true);
                setTimeout(() => setBusy(false), 2400);
              }}
            >
              <Send aria-hidden /> {busy ? "Sending…" : "Click to load"}
            </Button>
            <Button variant="secondary" loading>
              <Wallet aria-hidden /> Checking
            </Button>
            <p className="text-small">loading: spinner in place of the icon, aria-busy, clicks ignored, same look and width</p>
          </Row>
        </Block>

        {/* ---------------- Forms */}
        <Block id="forms" title="Forms" note="Forms sit on solid surfaces. Inputs are 16 px on mobile (no iOS zoom). Errors are red text with an icon, tied to the field.">
          <div className="surface grid gap-6 p-6 md:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="sg-a">Plan name</Label>
              <Input id="sg-a" placeholder="Insider KZ" />
              <p className="text-small">Shown on the checkout.</p>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="sg-b">Price, ₸</Label>
              <Input id="sg-b" defaultValue="0" aria-invalid aria-describedby="sg-b-err" />
              <FieldError id="sg-b-err">Enter a price above 0.</FieldError>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="sg-c">Disabled</Label>
              <Input id="sg-c" disabled defaultValue="Locked" />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="sg-period">Period</Label>
              <Select defaultValue="30">
                <SelectTrigger id="sg-period" className="w-full">
                  <SelectValue placeholder="Choose" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="30">1 month</SelectItem>
                  <SelectItem value="90">3 months</SelectItem>
                  <SelectItem value="365">12 months</SelectItem>
                  <SelectItem value="life">Forever</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <Row label="Toggle group">
            <ToggleGroup type="single" value={period} onValueChange={(v) => v && setPeriod(v)} aria-label="Periods">
              <ToggleGroupItem value="1">1 month</ToggleGroupItem>
              <ToggleGroupItem value="3">3 months</ToggleGroupItem>
              <ToggleGroupItem value="12">12 months</ToggleGroupItem>
            </ToggleGroup>
          </Row>
          <Row label="Tabs">
            <Tabs defaultValue="a" className="w-full max-w-md">
              <TabsList>
                <TabsTrigger value="a">Overview</TabsTrigger>
                <TabsTrigger value="b">Ledger</TabsTrigger>
                <TabsTrigger value="c">Deals</TabsTrigger>
              </TabsList>
              <TabsContent value="a" className="text-small">Segmented tabs (default).</TabsContent>
              <TabsContent value="b" className="text-small">Second panel.</TabsContent>
              <TabsContent value="c" className="text-small">Third panel.</TabsContent>
            </Tabs>
            <Tabs defaultValue="a" className="w-full max-w-md">
              <TabsList variant="line">
                <TabsTrigger value="a">This month</TabsTrigger>
                <TabsTrigger value="b">Last month</TabsTrigger>
              </TabsList>
              <TabsContent value="a" className="text-small">Line tabs.</TabsContent>
              <TabsContent value="b" className="text-small">Line tabs, second.</TabsContent>
            </Tabs>
          </Row>
        </Block>

        {/* ---------------- Data */}
        <Block id="data" title="Cards, tables, badges, accordion" note="Cards are solid by default; glass cards are the frame. Numbers in tables are right-aligned and tabular.">
          <div className="grid gap-5 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Solid card</CardTitle>
                <CardDescription>For amounts, forms and lists.</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-1">
                <p className="text-label">Revenue, December</p>
                <Money zec="0.18" kzt="56900" size="lg" />
              </CardContent>
              <CardFooter>
                <Button size="sm" variant="secondary">
                  Open ledger
                </Button>
              </CardFooter>
            </Card>
            <Card variant="glass">
              <CardHeader>
                <CardTitle>Glass card</CardTitle>
                <CardDescription>The frame layer: one or two per screen.</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-4 w-1/2" />
                <Separator />
                <p className="text-small">Skeletons pulse three times, then hold.</p>
              </CardContent>
            </Card>
          </div>
          <div className="surface p-5 sm:p-6">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead className="text-right">Tenge</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {[
                  ["19 Dec, 17:06", "Pass 1042 · Insider KZ", "0.00632766", "2000"],
                  ["18 Dec, 11:40", "Kepil 7 fee", "0.0002", "63"],
                  ["17 Dec, 09:12", "Pass 1039 · Insider KZ", "0.00641", "2000"],
                ].map(([d, s, z, k]) => (
                  <TableRow key={d}>
                    <TableCell className="text-ink-2">{d}</TableCell>
                    <TableCell>{s}</TableCell>
                    <TableCell className="text-right">
                      <Money zec={z} size="sm" />
                    </TableCell>
                    <TableCell className="text-right">
                      <Tenge kzt={k} className="text-ink-2" />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <Row label="Badges">
            <Badge>neutral</Badge>
            <Badge variant="live">
              <LiveDot /> live
            </Badge>
            <Badge variant="confirmed">confirmed</Badge>
            <Badge variant="problem">problem</Badge>
            <Pill>Pill · Testnet</Pill>
          </Row>
          <Accordion type="single" collapsible className="surface px-5 sm:px-6">
            <AccordionItem value="a">
              <AccordionTrigger>Who can see my payment?</AccordionTrigger>
              <AccordionContent>
                <p>The chain does not show which wallet paid. Qaqpa links the pass to your Telegram account until it ends.</p>
              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="b">
              <AccordionTrigger>What is TAZ?</AccordionTrigger>
              <AccordionContent>
                <p>Testnet ZEC. It has no value; get some from the faucet.</p>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </Block>

        {/* ---------------- Overlays */}
        <Block id="overlays" title="Overlays" note="Dialogs, sheets, tooltips and toasts on glass-strong. Toast success is white (gold is never a toast); errors are red with an icon.">
          <Row label="Dialogs">
            <Dialog>
              <DialogTrigger asChild>
                <Button variant="secondary">Dialog</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Renew for 3 months</DialogTitle>
                  <DialogDescription>A new quote holds the price for 30 minutes. Pay the same pass address.</DialogDescription>
                </DialogHeader>
                <Money zec="0.01898298" size="lg" kzt="6000" />
                <DialogFooter showCloseButton>
                  <Button>Get the quote</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="destructive">Alert dialog</Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogMedia>
                    <Send aria-hidden />
                  </AlertDialogMedia>
                  <AlertDialogTitle>Release the money to the seller?</AlertDialogTitle>
                  <AlertDialogDescription>Kepil sends 0.0198 TAZ to the seller. This can&apos;t be undone.</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction>Release</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
            <Sheet>
              <SheetTrigger asChild>
                <Button variant="secondary">Sheet</Button>
              </SheetTrigger>
              <SheetContent side="bottom">
                <SheetHeader>
                  <SheetTitle>How do I pay?</SheetTitle>
                  <SheetDescription>Open the link in a Zcash wallet, or scan the QR. The amount and memo are filled in.</SheetDescription>
                </SheetHeader>
                <SheetFooter>
                  <Button size="lg">Got it</Button>
                </SheetFooter>
              </SheetContent>
            </Sheet>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost">Tooltip</Button>
              </TooltipTrigger>
              <TooltipContent>Never the only place a fact lives.</TooltipContent>
            </Tooltip>
          </Row>
          <Row label="Toasts">
            <Button variant="secondary" size="sm" onClick={() => toast.success("Address copied")}>
              Success
            </Button>
            <Button variant="secondary" size="sm" onClick={() => toast("Payment seen", { description: "Waiting for 1 confirmation." })}>
              Info
            </Button>
            <Button variant="secondary" size="sm" onClick={() => toast.warning("The price expires in 1 minute")}>
              Attention
            </Button>
            <Button variant="secondary" size="sm" onClick={() => toast.error("Couldn't reach the server", { description: "Check your connection." })}>
              Error
            </Button>
          </Row>
        </Block>

        {/* ---------------- Money */}
        <Block id="money" title="Money" note={`<Money zec|zat unit? size? confirmed? kzt? />. The unit comes from the network: ${net.unit} here. Trailing zeros trimmed, at most 8 decimals. Tenge "≈ 12 450 ₸" with thin no-break spaces; the tenge line hides when the rate is missing.`}>
          <div className="grid gap-5 md:grid-cols-2">
            <div className="surface grid gap-4 p-6">
              <p className="text-label">size xl, with tenge</p>
              <Money zec="0.00632766" size="xl" kzt="2000.00" />
              <p className="text-label">size xl, confirmed</p>
              <Money zat="632766" size="xl" confirmed />
            </div>
            <div className="surface grid content-start gap-3 p-6">
              <Row label="lg">
                <Money zec="0.0198" size="lg" />
              </Row>
              <Row label="md">
                <Money zec="0.00632766" />
              </Row>
              <Row label="sm">
                <Money zec="0.0002" size="sm" />
              </Row>
              <Row label="inherit">
                <span className="text-body">
                  Send <Money zec="0.0063" size="inherit" /> to the pass address.
                </span>
              </Row>
              <Row label="rate missing">
                <Money zec="0.02" kzt="" />
                <span className="text-small">(no “≈ 0 ₸”)</span>
              </Row>
              <Row label="tenge">
                <Tenge kzt="15803.65" tiyn />
                <Tenge kzt="2000" approx />
              </Row>
              <Row label="number ticker">
                <CountUp value={ticker} format={(n) => Math.round(n).toLocaleString("ru-RU").replace(/\s/g, "\u202F") + "\u00A0₸"} className="text-amount" />
                <Button size="sm" variant="secondary" onClick={() => setTicker((v) => v + 2000)}>
                  +2 000 ₸
                </Button>
                <CountUpZec zec="0.0198" className="text-amount text-gold-ink" />
              </Row>
            </div>
          </div>
        </Block>

        {/* ---------------- Status */}
        <Block id="status" title="Status" note="The same words in bot, web and docs. Four styles: neutral, live (3 pulses then hold), confirmed money (gold), problem (red outline + icon).">
          <Row label="Pass">
            {(Object.keys(PASS_STATUS) as (PassStatus | "youreIn")[]).map((s) => (
              <StatusChip key={s} kind="pass" status={s} />
            ))}
          </Row>
          <Row label="Deal">
            {(Object.keys(DEAL_STATUS) as DealStatus[]).map((s) => (
              <span key={s} className="grid gap-1">
                <StatusChip kind="deal" status={s} />
                <span className="text-mono text-label text-ink-3">{s}</span>
              </span>
            ))}
          </Row>
          <Row label="Free">
            <StatusChip tone="live" label="Checking the channel" />
            <StatusChip tone="neutral" label="Lifetime" />
            <StatusChip tone="problem" label="Payout delayed" />
          </Row>
          <Row label="Dots">
            <StatusDot tone="live" /> <StatusDot tone="gold" /> <StatusDot tone="muted" /> <StatusDot tone="warn" /> <StatusDot tone="danger" />
          </Row>
          <div className="surface grid max-w-pay gap-4 p-5">
            <Stepper steps={["Quote", "Pay", "Seen", "Confirmed"]} current={step} done={step >= 4} gold={step >= 4} />
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => setStep((s) => Math.max(0, s - 1))}>
                Back
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setStep((s) => Math.min(4, s + 1))}>
                Next step
              </Button>
            </div>
          </div>
        </Block>

        {/* ---------------- Pay */}
        <Block id="pay" title="Pay primitives" note="The address is never truncated on pay screens: it wraps in groups of 4 and the button copies the raw value. QR on a white card with a quiet zone and an accessible name.">
          <div className="grid gap-6 md:grid-cols-[260px_1fr]">
            <QrCode value={SAMPLE_URI} label={`QR code: pay 0.00632766 ${net.unit} to pass 1042`} />
            <div className="grid content-start gap-4">
              <CopyField label="Address (shielded)" value={SAMPLE_ADDRESS} />
              <CopyField label="Amount" value="0.00632766" kind="amount" />
              <CopyField label="Memo" value="UGFzcyAxMDQy" />
              <div className="flex flex-wrap items-center gap-3">
                <Countdown until={until} title={t("time.quoteValid", { duration: durationLabel(30 / 1440, lang) })} />
                <Countdown until={soon} title="Under a minute: attention, never amber" />
              </div>
            </div>
          </div>
          <Row label="Explorer">
            <ExplorerLink txid={REAL_TXID} />
            <ExplorerLink txid="sim-7f3a9c" />
          </Row>
        </Block>

        {/* ---------------- Brand */}
        <Block id="brand" title="Brand and chrome" note="The mark is the chrome gate coin (brand/mark.svg). The wordmark is Geist 600 with tight tracking.">
          <Row label="Logo">
            <Logo href={null} />
            <Logo href={null} size={36} className="[&>span:nth-child(2)]:text-h1" />
            <Logo href={null} label="Kepil" suffix={<span className="text-mono text-ink-3">#7</span>} />
          </Row>
          <Row label="Mark">
            <LogoMark size={16} />
            <LogoMark size={24} />
            <LogoMark size={48} />
            <LogoMark size={96} title="Qaqpa" />
            <LogoMark size={48} mono className="text-ink" />
          </Row>
          <Row label="Controls">
            <LangSwitch />
            <ThemeToggle />
            <PrefsMenu />
            <span className="text-small">PrefsMenu: language and theme in one 44 px button (pay headers under 640 px)</span>
          </Row>
          <div className="grid gap-0 overflow-hidden rounded-card border border-stroke">
            <MockBanner />
            <DemoBanner />
            <TestnetBanner className="border-b-0" />
          </div>
        </Block>

        {/* ---------------- Layout */}
        <Block id="layout" title="Layout pieces" note="Section: 128 px between public sections on desktop, 80 on mobile; 48 / 32 inside. PageSkeleton and ErrorCard for loading and dead links.">
          <div className="overflow-hidden rounded-hero border border-dashed border-stroke-strong">
            <Section label="Section label" title="Request → Pay → You're in" lead="A lead paragraph in text-lead, at most 64 characters per line, balanced headline above it." width="read" className="py-12! md:py-16!" />
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            <div className="surface overflow-hidden pb-6">
              <PageSkeleton />
            </div>
            <div className="surface pb-10">
              <ErrorCard
                headingAs="h3"
                title="This link has expired"
                body="Ask the bot for a new pass link. Nothing was charged."
                action={
                  <Button variant="secondary" asChild>
                    <Link href="/">Back to Qaqpa</Link>
                  </Button>
                }
              />
            </div>
          </div>
        </Block>
      </div>
    </PublicShell>
  );
}
