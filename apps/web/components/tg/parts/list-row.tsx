"use client";

// Telegram-style grouped lists for the Mini App (.loop/web/miniapp-spec.md §2.9): a section label, then rows on
// one solid card with hairlines between them. A row is 64 px high (56 at least), the whole row is the touch
// target, and it ends in a chevron. Pressing tints the row (no scale: rows sit edge to edge on the card).

import { Children, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { chunk, PagedRows } from "./paged-rows";

export function ListGroup({
  label,
  action,
  footer,
  children,
  className,
  id,
  pageSize,
  pageLabel,
}: {
  label?: ReactNode;
  /** A small control on the label's line (right). */
  action?: ReactNode;
  /** A note under the card. */
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
  id?: string;
  /** More rows than this become pages you swipe (PagedRows), with dots under the card. */
  pageSize?: number;
  pageLabel?: (n: number, of: number) => string;
}) {
  const rows = Children.toArray(children);
  const paged = pageSize !== undefined && pageLabel !== undefined && rows.length > pageSize;
  return (
    <section aria-labelledby={label && id ? id : undefined} className={cn("grid min-w-0 gap-2", className)}>
      {label && (
        <div className="flex min-h-6 items-end justify-between gap-3 px-1">
          <h2 id={id} className="text-label tracking-[0.02em] text-ink-2">
            {label}
          </h2>
          {action}
        </div>
      )}
      {paged ? (
        <PagedRows pages={chunk(rows, pageSize)} pageLabel={pageLabel} />
      ) : (
        <div className="surface min-w-0 overflow-hidden rounded-card">
          <ul className="grid min-w-0 divide-y divide-stroke">{children}</ul>
        </div>
      )}
      {footer && <p className="px-1 text-small text-ink-3">{footer}</p>}
    </section>
  );
}

export function ListRow({
  onClick,
  leading,
  title,
  badge,
  subtitle,
  meta,
  trailing,
  chevron = true,
  label,
}: {
  onClick?: () => void;
  leading?: ReactNode;
  title: ReactNode;
  /** A small tag right after the title ("Needs you"). */
  badge?: ReactNode;
  subtitle?: ReactNode;
  /** A third line: a status chip. */
  meta?: ReactNode;
  /** Right side, before the chevron: a status chip, an amount. */
  trailing?: ReactNode;
  chevron?: boolean;
  /** Accessible name when the visible text is not enough. */
  label?: string;
}) {
  const body = (
    <>
      {leading && <span className="flex shrink-0 items-center">{leading}</span>}
      <span className="grid min-w-0 flex-1 gap-1 text-left">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate text-body font-medium text-ink">{title}</span>
          {badge}
        </span>
        {subtitle && <span className="flex min-w-0 items-center gap-2 text-small text-ink-2">{subtitle}</span>}
        {meta && <span className="flex min-w-0 items-center gap-2 pt-0.5">{meta}</span>}
      </span>
      {trailing && <span className="flex shrink-0 items-center">{trailing}</span>}
      {chevron && onClick && <ChevronRight aria-hidden className="size-4 shrink-0 text-ink-3" />}
    </>
  );
  const cls = "flex min-h-16 w-full min-w-0 items-center gap-3 px-4 py-3";
  return (
    <li className="min-w-0">
      {onClick ? (
        <button
          type="button"
          onClick={onClick}
          aria-label={label}
          className={cn(
            cls,
            "transition-colors duration-(--dur-press) ease-q active:bg-glass-strong focus-visible:-outline-offset-2 [@media(hover:hover)]:hover:bg-glass",
          )}
        >
          {body}
        </button>
      ) : (
        <div className={cls}>{body}</div>
      )}
    </li>
  );
}

/** A 36 px round mark at the start of a row: an icon on glass-strong. */
export function RowMark({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span aria-hidden className={cn("glass-strong grid size-9 shrink-0 place-items-center rounded-full text-ink [&>svg]:size-4", className)}>
      {children}
    </span>
  );
}

/** The inverted "Needs you" tag. */
export function NeedsYou({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex h-5 shrink-0 items-center rounded-full bg-ink px-2 text-[0.6875rem] leading-none font-semibold text-ink-inverse">
      {children}
    </span>
  );
}

/** A tappable card that leads somewhere (Your channel, Esep): icon, title, one line, chevron. */
export function LinkCard({
  onClick,
  icon,
  title,
  body,
  trailing,
  className,
}: {
  onClick: () => void;
  icon: ReactNode;
  title: ReactNode;
  body?: ReactNode;
  trailing?: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "glass flex min-h-18 w-full min-w-0 items-center gap-3 rounded-card px-4 py-3.5 text-left",
        "transition-[background-color,scale] duration-(--dur-press) ease-q active:scale-[0.99] active:bg-glass-strong",
        className,
      )}
    >
      <RowMark>{icon}</RowMark>
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="text-body font-medium text-ink">{title}</span>
        {body && <span className="text-small text-ink-2">{body}</span>}
      </span>
      {trailing ?? <ChevronRight aria-hidden className="size-4 shrink-0 text-ink-3" />}
    </button>
  );
}
