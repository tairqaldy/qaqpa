"use client";

// The top of a Mini App screen: an eyebrow, the title (text-h2, §2.9: Telegram's own header already names
// the app) and one status line or chip. Pure.

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function ScreenHead({
  eyebrow,
  title,
  meta,
  aside,
  className,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  /** Under the title: a status chip, a role line. */
  meta?: ReactNode;
  /** Right of the title (a gear on old clients). */
  aside?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("grid min-w-0 gap-2", className)}>
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="grid min-w-0 gap-1">
          {eyebrow && <p className="text-label tracking-[0.02em] text-ink-2">{eyebrow}</p>}
          <h1 className="text-h2 text-ink">{title}</h1>
        </div>
        {aside}
      </div>
      {meta && <div className="flex min-w-0 flex-wrap items-center gap-2">{meta}</div>}
    </header>
  );
}

/** A section heading in Telegram's style: small, quiet, over a card. */
export function SectionLabel({ id, children, className }: { id?: string; children: ReactNode; className?: string }) {
  return (
    <h2 id={id} className={cn("px-1 text-label tracking-[0.02em] text-ink-2", className)}>
      {children}
    </h2>
  );
}
