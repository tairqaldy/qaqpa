"use client";

// Skeletons (flow spec §7.1, R29; job S2): one per screen of the flow, shaped like the loaded layout so
// nothing jumps when the data lands. Client data shells show them through <Delayed> (200 ms delay, 400 ms
// minimum); the route files app/(public)/{p/[token],d/[token],join/[slug]}/loading.tsx render the same ones
// for the server path, with `delay` so a quick answer never flashes there either.
//
//   <Delayed show={loading}><PassSkeleton /></Delayed>            in a data shell (P8, D10, J1, B2, B4 …)
//   <PublicShell><PassSkeleton delay /></PublicShell>             in a loading.tsx
//
// Look: the cards are the solid L1 surface of the real cards (.surface, the same radius), so the swap only
// fills them in; the bars inside them and on the page pulse 1.6 s, opacity 1 → .6 → 1, for as long as the
// skeleton is up (§7.1: a pulse that stopped after three rounds made a slow load look frozen). No pulse under
// prefers-reduced-motion, under ?rm=1 (data-rm on <html>) or with `still`. Only opacity moves, never a transform.
// The pass skeleton of /p's loading.tsx carries the `pay-card` view-transition name (`morph`), so the plan card
// of /join grows into it on the tap and it grows into the real pay card when the page lands (§5.3, §1.5).
// Access: the region is role="status" with aria-busy="true" and says "Loading…" once (common.loading, EN,
// RU, KK); every shape is aria-hidden. Each screen marks its main card with data-skel-card, the box the
// overlay check compares with the loaded card (±8 px, rerun by P8, D10 and B2).
// Sizes (§7.1, §3.3, §4.3, §5.2, §6.2–§6.7): text bars sit in the line box of the text they stand for
// (h-[1lh] on the same text style), so the card below lands where the loaded card does. A card's height can
// match one kind of the screen only: the pass card is the one-period pay card (the practice pass; a plan with
// a period control is ~75 px taller), the deal card is the Offered card (the first state a link opens), the
// join card is the practice plan (the judges' link; a plan with a period control is ~95 px taller). Measured
// on the loaded screens at 390 and 1440, EN (pass 503 / 594, deal 438 / 388, join 350 / 312); the pass card
// follows PayPanel's wide layout (QR 180 beside "Open in wallet"), not §7.1's older 420 / 300.

import { ViewTransition, type ReactNode } from "react";
import { useT } from "@/lib/i18n";
import { common } from "@/lib/i18n/common";
import { cn } from "@/lib/utils";

/** The screens of §7.1. pass, deal and join are public pay pages; the rest are dashboard tabs. */
export type SkeletonScreen = "pass" | "deal" | "join" | "overview" | "ledger" | "deals" | "esep";

export interface SkeletonProps {
  /** No pulse (the preview's ?rm=1). prefers-reduced-motion and data-rm on <html> stop it anyway. */
  still?: boolean;
  /** Invisible for the first 200 ms, then shown (loading.tsx; in client shells <Delayed> does this). */
  delay?: boolean;
  /**
   * PassSkeleton only: the main card carries the `pay-card` view-transition name and shows at once (only the
   * shapes wait out `delay`), so the /join plan card has a visible partner to grow into (p/[token]/loading.tsx).
   */
  morph?: boolean;
  className?: string;
}

/** Pulse 1.6 s (.6 ↔ 1) while loading; the 200 ms wait of `delay`; the stops for reduced motion. */
const CSS = `@keyframes q-skel-pulse{0%,100%{opacity:1}50%{opacity:.6}}
@keyframes q-skel-appear{from{opacity:0}to{opacity:1}}
.q-skel{animation:q-skel-pulse 1.6s ease-in-out infinite both}
.q-skel-wait{animation:q-skel-appear 1ms linear 200ms both}
@media (prefers-reduced-motion:reduce){.q-skel{animation:none!important}}
html[data-rm] .q-skel,[data-skel-still] .q-skel{animation:none!important}`;

// ---------- shapes

/** A block that pulses. Default: a text-line bar. */
function Bar({ className }: { className?: string }) {
  return <span className={cn("q-skel block shrink-0 rounded-chip bg-surface-3", className)} />;
}

/** One line of text: the line box of `text` (its real height), with a bar inside it. */
function Line({ text, bar, align = "start", className }: { text: string; bar: string; align?: "start" | "center"; className?: string }) {
  return (
    <span className={cn("flex h-[1lh] w-full min-w-0 items-center", align === "center" && "justify-center", text, className)}>
      <Bar className={cn("h-3", bar)} />
    </span>
  );
}

/** A card: the real card's solid L1 surface and hairline; the bars inside it pulse, the card stays. */
function Card({ className, main, children }: { className?: string; main?: boolean; children?: ReactNode }) {
  return (
    <div data-skel-card={main ? "" : undefined} className={cn("surface relative overflow-hidden", className)}>
      {children}
    </div>
  );
}

/** A pill: status chips (h-7) and filter chips (44 px on touch, 36 from md). */
function Pill({ className }: { className?: string }) {
  return <Bar className={cn("rounded-full", className)} />;
}

/** "or copy": hairline, word, hairline. */
function OrRow({ className }: { className?: string }) {
  return (
    <span className={cn("flex items-center gap-3", className)}>
      <span className="h-px flex-1 bg-stroke" />
      <Line text="text-small" bar="w-16" className="w-auto" />
      <span className="h-px flex-1 bg-stroke" />
    </span>
  );
}

/** The loading region: aria-busy, one "Loading…" for screen readers, the shapes hidden from them. */
function Region({ screen, still, delay, className, children }: Omit<SkeletonProps, "morph"> & { screen: SkeletonScreen; children: ReactNode }) {
  const t = useT(common);
  return (
    <div role="status" aria-busy="true" data-skeleton={screen} data-skel-still={still ? "" : undefined} className={cn("min-w-0", delay && "q-skel-wait")}>
      <style href="qaqpa-skeleton" precedence="default">
        {CSS}
      </style>
      <span className="sr-only">{t("loading")}</span>
      <div aria-hidden className={className}>
        {children}
      </div>
    </div>
  );
}

// ---------- /p/[token] (§3.3, §3.4): coin 88/112 → 16 → label, title, chip → 24 → the pay card, radius 28

/** Pay pages add 8 px to the shell's 16 px sides from md and reach a top padding of 24 / 48 (§3.3). */
const PAY_COLUMN = "pt-1 md:px-2 md:pt-7";

export function PassSkeleton({ className, morph = false, delay, ...props }: SkeletonProps) {
  // With `morph` the region shows at once and only the shapes wait, so the card is there to be morphed into.
  const wait = morph && delay ? "q-skel-wait" : undefined;
  const card = (
    <Card main className="mt-6 h-[504px] rounded-hero p-6 md:h-[594px] md:p-8">
      {/* mobile (§3.4): amount, the pay button and its line, "or copy", the address, its line, the QR button */}
      <div className={cn("md:hidden", wait)}>
        <Line text="text-label" bar="w-24" />
        <Line text="text-amount-xl" bar="h-10 w-3/4" className="mt-2" />
        <Line text="text-small" bar="w-3/5" className="mt-1.5" />
        <Bar className="mt-4 h-12 w-full rounded-control" />
        <Line text="text-small" bar="w-3/5" align="center" className="mt-2" />
        <Line text="text-small" bar="w-2/3" align="center" />
        <OrRow className="mt-5" />
        <Line text="text-label" bar="w-16" className="mt-4" />
        <Line text="text-mono" bar="w-[88%]" className="mt-1.5" />
        <Line text="text-mono" bar="w-[88%]" />
        <Line text="text-mono" bar="w-[88%]" />
        <Line text="text-mono" bar="w-3/4" />
        <Line text="text-small" bar="w-2/3" className="mt-2" />
        <Bar className="mt-4 h-12 w-full rounded-control" />
      </div>
      {/* from md (PayPanel "wide", the revision of §3.4): amount full width; QR 180 beside "Open in wallet";
          "or copy"; the address on two to three lines and its note */}
      <div className={cn("hidden md:block", wait)}>
        <Line text="text-label" bar="w-24" />
        <Line text="text-amount-xl" bar="h-11 w-3/5" className="mt-2" />
        <Line text="text-small" bar="w-1/2" className="mt-1.5" />
        <div className="mt-6 grid grid-cols-[180px_minmax(0,1fr)] items-center gap-6">
          <div>
            <Bar className="size-[180px] rounded-card" />
            <Line text="text-small" bar="w-3/4" align="center" className="mt-3" />
            <Line text="text-small" bar="w-1/2" align="center" />
          </div>
          <div className="min-w-0">
            <Bar className="h-11 w-full rounded-control" />
            <Line text="text-small" bar="w-4/5" align="center" className="mt-2" />
            <Line text="text-small" bar="w-3/5" align="center" />
          </div>
        </div>
        <OrRow className="mt-6" />
        <Line text="text-label" bar="w-16" className="mt-4" />
        <Line text="text-mono" bar="w-[90%]" className="mt-1.5" />
        <Line text="text-mono" bar="w-[90%]" />
        <Line text="text-mono" bar="w-1/3" />
        <Line text="text-small" bar="w-1/2" className="mt-2" />
      </div>
    </Card>
  );
  return (
    <Region screen="pass" {...props} delay={delay && !morph} className={cn(PAY_COLUMN, className)}>
      <div className={wait}>
        <Bar className="mx-auto size-22 rounded-full md:size-28" />
        <div className="mt-4">
          <Line text="text-label" bar="w-20" align="center" />
          <Line text="text-h1" bar="h-7 w-3/5" align="center" className="mt-1" />
          <Pill className="mx-auto mt-3 h-7 w-[120px]" />
        </div>
      </div>
      {morph ? (
        <ViewTransition name="pay-card" share="morph" default="none">
          {card}
        </ViewTransition>
      ) : (
        card
      )}
    </Region>
  );
}

// ---------- /d/[token] (§4.3): label, title (two lines: deal titles are sentences), chip → 16 → the vault
// window at rest → 24 → the state card (Offered)

/** components/deal/parts/vault-slot.tsx WINDOW_REST: the lower 62% of the 16:9 stage (at most 200 / 220 px). */
const VAULT_REST = "h-[calc(min(200px,56.25cqw)*0.62)] min-[480px]:h-[calc(min(220px,56.25cqw)*0.62)]";

export function DealSkeleton({ className, ...props }: SkeletonProps) {
  return (
    <Region screen="deal" {...props} className={cn(PAY_COLUMN, className)}>
      <Line text="text-label" bar="w-44" />
      <Line text="text-h1" bar="h-7 w-full" className="mt-1" />
      <Line text="text-h1" bar="h-7 w-2/5" />
      <Pill className="mt-3 h-7 w-[120px]" />
      {/* the vault stage as it rests: a still of the vault and the coin in the lower part of the frame */}
      <div className="@container mt-4 w-full">
        <div className={cn("flex items-end justify-center gap-3 pb-2", VAULT_REST)}>
          <Bar className="size-[min(64px,17cqw)] rounded-full" />
          <Bar className="size-[min(96px,26cqw)] rounded-card" />
        </div>
      </div>
      <Card main className="mt-6 h-[440px] rounded-card p-6 sm:p-8 md:h-[388px]">
        <Line text="text-h2" bar="h-4 w-1/2" />
        <Line text="text-body" bar="w-full" className="mt-2" />
        <Line text="text-body" bar="w-full" />
        <Line text="text-body" bar="w-3/4" className="md:hidden" />
        {/* the bot step: its label and sentence over a hairline, the full-width button, the line under it */}
        <div className="mt-4 border-t border-stroke pt-4">
          <Line text="text-label" bar="w-16" />
          <Line text="text-body" bar="w-full" className="mt-2" />
          <Line text="text-body" bar="w-2/5" className="md:hidden" />
          <Bar className="mt-3 h-12 w-full rounded-control md:h-11" />
          <Line text="text-small" bar="w-11/12" className="mt-3" />
          <Line text="text-small" bar="w-4/5" />
          <Line text="text-small" bar="w-1/4" className="md:hidden" />
        </div>
        <Line text="text-small" bar="w-4/5" className="mt-3" />
        <Line text="text-small" bar="w-1/3" />
      </Card>
    </Region>
  );
}

// ---------- /join/[slug] (§5.2): coin 96 → 16 → label, title → 24 → the plan card (practice), radius 28

export function JoinSkeleton({ className, ...props }: SkeletonProps) {
  return (
    <Region screen="join" {...props} className={cn(PAY_COLUMN, className)}>
      <Bar className="mx-auto size-24 rounded-full" />
      <div className="mt-4">
        <Line text="text-label" bar="w-36" align="center" />
        <Line text="text-h1" bar="h-7 w-1/2" align="center" className="mt-1" />
      </div>
      <Card main className="mt-6 h-[350px] rounded-hero p-6 md:h-[312px] md:p-8">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <Line text="text-amount-xl" bar="h-10 w-28" className="w-auto" />
          <Line text="text-body" bar="w-16" className="w-auto" />
        </div>
        {/* two facts, two lines each on a phone and one from md (the price period, the confirmation) */}
        <ul className="mt-4 grid gap-1.5">
          {["w-1/2", "w-2/5"].map((w) => (
            <li key={w} className="flex items-start gap-3">
              <span className="flex h-[1lh] items-center text-body">
                <Bar className="size-4 rounded-full" />
              </span>
              <span className="grid min-w-0 flex-1">
                <Line text="text-body" bar="w-full md:w-[85%]" />
                <Line text="text-body" bar={w} className="md:hidden" />
              </span>
            </li>
          ))}
        </ul>
        <Bar className="mt-6 h-12 w-full rounded-control" />
        <Line text="text-small" bar="w-full" className="mt-3" />
        <Line text="text-small" bar="w-11/12" />
        <Line text="text-small" bar="w-1/3" className="md:hidden" />
      </Card>
    </Region>
  );
}

// ---------- dashboard (§6.2–§6.7): the content under the page title; the shell draws the nav

/** Overview (§6.2): hero 8 cols × 300 with six bar outlines, checklist 4 cols × 300, four tiles × 96. */
export function OverviewSkeleton({ className, ...props }: SkeletonProps) {
  return (
    <Region screen="overview" {...props} className={cn("grid grid-cols-2 gap-4 md:gap-6 lg:grid-cols-12", className)}>
      <Card main className="col-span-2 flex h-[300px] flex-col rounded-hero p-6 sm:p-8 lg:col-span-8">
        <Line text="text-label" bar="w-32" />
        <Line text="text-amount-xl" bar="h-10 w-48 max-w-full" className="mt-2" />
        <Line text="text-body" bar="w-56 max-w-full" className="mt-1" />
        {/* six empty bar slots, oldest left: outlines only, the skeleton invents no trend */}
        <div className="mt-auto flex items-end justify-between gap-2">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <span key={i} className="grid justify-items-center gap-2">
              <span className="block h-20 w-7 rounded-t-[6px] border border-b-0 border-stroke-strong sm:h-24 sm:w-10" />
              <Bar className="h-2.5 w-6" />
            </span>
          ))}
        </div>
      </Card>
      <Card className="col-span-2 h-[300px] rounded-card p-5 lg:col-span-4">
        <div className="flex items-center justify-between gap-4">
          <Line text="text-h3" bar="h-3.5 w-3/5" />
          <Line text="text-small" bar="w-10" className="w-auto" />
        </div>
        <ul className="mt-2 grid">
          {["w-3/4", "w-2/3", "w-1/2", "w-3/5", "w-2/3"].map((w, i) => (
            <li key={i} className="flex h-11 items-center gap-3">
              <Bar className="size-[18px] rounded-full" />
              <Bar className={cn("h-3", w)} />
            </li>
          ))}
        </ul>
      </Card>
      {[0, 1, 2, 3].map((i) => (
        <Card key={i} className="col-span-1 h-24 rounded-card p-5 lg:col-span-3">
          <Line text="text-h1" bar="h-6 w-16" />
          <Line text="text-small" bar="w-24 max-w-full" />
        </Card>
      ))}
    </Region>
  );
}

/** Ledger (§6.5): filter chips, the totals line, then two days of three 56 px rows. */
export function LedgerSkeleton({ className, ...props }: SkeletonProps) {
  return (
    <Region screen="ledger" {...props} className={cn("grid gap-4", className)}>
      <div className="flex flex-wrap items-center gap-2">
        {["w-24", "w-[92px]", "w-[76px]"].map((w) => (
          <Pill key={w} className={cn("h-11 md:h-9", w)} />
        ))}
        <span className="mx-1 hidden h-6 w-px bg-stroke sm:block" />
        {["w-12", "w-[72px]", "w-[88px]"].map((w) => (
          <Pill key={w} className={cn("h-11 md:h-9", w)} />
        ))}
      </div>
      <Line text="text-body" bar="w-64 max-w-full" />
      <Card main className="rounded-card p-0">
        {[0, 1].map((day) => (
          <div key={day}>
            <div className={cn("flex h-10 items-center justify-between gap-4 border-b border-stroke px-4 sm:px-5", day > 0 && "border-t")}>
              <Bar className="h-2.5 w-20" />
              <Bar className="h-2.5 w-16" />
            </div>
            {[0, 1, 2].map((row) => (
              <div key={row} className={cn("flex h-14 items-center gap-3 px-4 sm:px-5", row < 2 && "border-b border-stroke")}>
                <Bar className="size-8 rounded-full" />
                <span className="min-w-0 flex-1">
                  <Bar className={cn("h-3 max-w-44", row === 1 ? "w-[55%]" : "w-[70%]")} />
                </span>
                <span className="grid justify-items-end gap-1.5">
                  <Bar className="h-3.5 w-20" />
                  <Bar className="h-2.5 w-14" />
                </span>
              </div>
            ))}
          </div>
        ))}
      </Card>
    </Region>
  );
}

/** Operator deals (§6.6): the filter chips, then five 72 px rows. */
export function DealsSkeleton({ className, ...props }: SkeletonProps) {
  return (
    <Region screen="deals" {...props} className={cn("grid gap-4", className)}>
      <div className="flex flex-wrap items-center gap-2">
        {["w-[92px]", "w-16", "w-[84px]", "w-12"].map((w) => (
          <Pill key={w} className={cn("h-11 md:h-9", w)} />
        ))}
      </div>
      <Card main className="rounded-card p-0">
        {[0, 1, 2, 3, 4].map((row) => (
          <div key={row} className={cn("flex h-[72px] items-center gap-4 px-4 sm:px-5", row < 4 && "border-b border-stroke")}>
            <span className="grid min-w-0 flex-1 gap-2">
              <Bar className="h-3.5 w-[55%] max-w-40" />
              <Bar className="h-2.5 w-[75%] max-w-56" />
            </span>
            <Pill className="hidden h-7 w-24 sm:block" />
            <span className="grid justify-items-end gap-2">
              <Bar className="h-3.5 w-16" />
              <Bar className="h-2.5 w-10" />
            </span>
          </div>
        ))}
      </Card>
    </Region>
  );
}

/** Esep (§6.7): controls card × 280 and "What Esep sees" × 360 on the left 5 columns; the report area empty. */
export function EsepSkeleton({ className, ...props }: SkeletonProps) {
  return (
    <Region screen="esep" {...props} className={cn("grid gap-6 lg:grid-cols-12", className)}>
      <div className="grid min-w-0 content-start gap-6 lg:col-span-5">
        <Card main className="flex h-[280px] flex-col rounded-card p-5">
          <Line text="text-label" bar="w-16" />
          <Bar className="mt-2 h-11 w-full rounded-control" />
          <Line text="text-label" bar="w-20" className="mt-4" />
          <Bar className="mt-2 h-10 w-full rounded-control" />
          <Bar className="mt-auto h-12 w-full rounded-control" />
        </Card>
        <Card className="h-[360px] rounded-card p-5">
          <Line text="text-h3" bar="h-3.5 w-1/2" />
          <div className="mt-3 grid">
            {["w-24", "w-20", "w-28", "w-16", "w-24", "w-20", "w-28"].map((w, i) => (
              <div key={i} className="flex h-9 items-center justify-between gap-4 border-b border-stroke last:border-b-0">
                <Bar className={cn("h-2.5", w)} />
                <Bar className="h-3 w-14" />
              </div>
            ))}
          </div>
        </Card>
      </div>
      {/* the report area stays empty until a draft is asked for */}
      <div className="hidden lg:col-span-7 lg:block" />
    </Region>
  );
}

const BY_SCREEN: Record<SkeletonScreen, (props: SkeletonProps) => ReactNode> = {
  pass: PassSkeleton,
  deal: DealSkeleton,
  join: JoinSkeleton,
  overview: OverviewSkeleton,
  ledger: LedgerSkeleton,
  deals: DealsSkeleton,
  esep: EsepSkeleton,
};

/** The skeleton of one screen by name (the preview route /styleguide/flow/skeleton/[screen]). */
export function ScreenSkeleton({ screen, ...props }: SkeletonProps & { screen: SkeletonScreen }) {
  const Skeleton = BY_SCREEN[screen];
  return <Skeleton {...props} />;
}
