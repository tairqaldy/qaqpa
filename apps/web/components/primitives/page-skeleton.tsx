"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { common } from "@/lib/i18n/common";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/**
 * Placeholder while the first response loads. `variant="pay"` (default) matches the 560 px pay column,
 * `"dash"` the dashboard, `"read"` a reading page. It pulses three times, then holds. Screen readers
 * hear "Loading…" once (role="status"); the blocks themselves are hidden from them.
 */
export function PageSkeleton({ variant = "pay", className }: { variant?: "pay" | "dash" | "read"; className?: string }) {
  const t = useT(common);
  const status = <span className="sr-only">{t("loading")}</span>;
  if (variant === "dash") {
    return (
      <div role="status" aria-busy="true" className={cn("grid w-full gap-5", className)}>
        {status}
        <Skeleton className="h-9 w-48" />
        <div className="grid gap-4 sm:grid-cols-3">
          <Skeleton className="h-28 rounded-card" />
          <Skeleton className="h-28 rounded-card" />
          <Skeleton className="h-28 rounded-card" />
        </div>
        <Skeleton className="h-72 rounded-card" />
      </div>
    );
  }
  return (
    <div role="status" aria-busy="true" className={cn("mx-auto grid w-full gap-4 px-gutter pt-6 [--gutter:1rem]", variant === "pay" ? "max-w-pay" : "max-w-read", className)}>
      {status}
      <Skeleton className="h-6 w-32" />
      <Skeleton className="h-9 w-3/4" />
      <Skeleton className="h-56 rounded-hero" />
      <Skeleton className="h-16 rounded-card" />
      <Skeleton className="h-16 rounded-card" />
      <Skeleton className="h-12 rounded-control" />
    </div>
  );
}

/** Shown when a token link doesn't resolve or the API is down. Title in h1, a plain sentence, one action. */
export function ErrorCard({ title, body, action, className }: { title: string; body: string; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("mx-auto grid w-full max-w-pay justify-items-center gap-3 px-gutter pt-16 text-center [--gutter:1rem]", className)}>
      <h1 className="text-h1">{title}</h1>
      <p className="max-w-[44ch] text-body text-ink-2">{body}</p>
      {action && <div className="pt-2">{action}</div>}
    </div>
  );
}
