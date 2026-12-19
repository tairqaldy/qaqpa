"use client";

// Skeletons of the Mini App screens (.loop/web/miniapp-spec.md §1.3): shaped like the loaded layout, so nothing
// jumps when data lands. Cards are the solid surface of the real ones; the bars inside pulse 3 times (1.6 s,
// opacity 1 → .6 → 1) and hold. No pulse under reduced motion. One "Loading" for screen readers.

import type { ReactNode } from "react";
import { useT } from "@/lib/i18n";
import { tg } from "@/lib/i18n/tg";
import { cn } from "@/lib/utils";

const CSS = `@keyframes tg-skel{0%,100%{opacity:1}50%{opacity:.6}}
.tg-skel{animation:tg-skel 1.6s ease-in-out 3 both}
@media (prefers-reduced-motion:reduce){.tg-skel{animation:none!important}}`;

function Bar({ className }: { className?: string }) {
  return <span className={cn("tg-skel block shrink-0 rounded-chip bg-surface-3", className)} />;
}

function Region({ name, children, className }: { name: string; children: ReactNode; className?: string }) {
  const t = useT(tg);
  return (
    <div role="status" aria-busy="true" data-tg-skeleton={name} className="min-w-0">
      <style href="qaqpa-tg-skeleton" precedence="default">
        {CSS}
      </style>
      <span className="sr-only">{t("states.loading")}</span>
      <div aria-hidden className={cn("grid min-w-0 gap-6", className)}>
        {children}
      </div>
    </div>
  );
}

function Rows({ n, chip = true }: { n: number; chip?: boolean }) {
  return (
    <div className="grid gap-2">
      <Bar className="ml-1 h-3 w-24" />
      <div className="surface overflow-hidden rounded-card">
        {Array.from({ length: n }, (_, i) => (
          <div key={i} className={cn("flex h-16 items-center gap-3 px-4", i < n - 1 && "border-b border-stroke")}>
            <span className="grid min-w-0 flex-1 gap-2">
              <Bar className={cn("h-3.5", i % 2 ? "w-2/5" : "w-1/2")} />
              <Bar className={cn("h-2.5", i % 2 ? "w-3/5" : "w-2/3")} />
            </span>
            {chip && <Bar className="h-7 w-24 rounded-full" />}
            <Bar className="size-3 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function HomeSkeleton({ creator = false }: { creator?: boolean }) {
  return (
    <Region name="home">
      <div className="grid gap-2 pt-1">
        <Bar className="h-6 w-1/2" />
        <Bar className="h-3 w-2/3" />
      </div>
      {creator && <Bar className="h-[72px] w-full rounded-card" />}
      <Rows n={3} />
      <Rows n={2} />
    </Region>
  );
}

export function DetailSkeleton() {
  return (
    <Region name="detail">
      <div className="grid gap-2.5 pt-1">
        <Bar className="h-3 w-20" />
        <Bar className="h-6 w-1/2" />
        <Bar className="h-7 w-28 rounded-full" />
      </div>
      <div className="surface grid gap-3 rounded-card p-5">
        <Bar className="h-3 w-1/3" />
        <Bar className="h-5 w-3/5" />
        <Bar className="h-3 w-2/5" />
      </div>
      <Rows n={2} chip={false} />
    </Region>
  );
}

export function CreatorSkeleton() {
  return (
    <Region name="creator">
      <div className="grid gap-2 pt-1">
        <Bar className="h-3 w-24" />
        <Bar className="h-6 w-2/5" />
      </div>
      <div className="surface grid h-[148px] content-center gap-3 rounded-hero p-5">
        <Bar className="h-3 w-28" />
        <Bar className="h-9 w-3/5" />
        <Bar className="h-3 w-1/3" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="surface grid h-[84px] content-center gap-2 rounded-card p-4">
            <Bar className="h-5 w-10" />
            <Bar className="h-2.5 w-20" />
          </div>
        ))}
      </div>
      <Rows n={3} chip={false} />
    </Region>
  );
}
