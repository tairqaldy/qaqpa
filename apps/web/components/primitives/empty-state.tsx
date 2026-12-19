// EmptyState (flow spec §1.4, §7.2, R28, job F4): a list with nothing in it yet. A solid card (radius 20,
// padding 32 on top and bottom, 24 at the sides on a phone and 32 from 640 px), centred, at least 280 px tall:
// a 20 px icon in a 48 px glass-strong circle, a text-h2 title, one text-body sentence in text-2 (44ch at
// most), then up to two actions 12 px apart. `children` holds starter cards or a ghost preview under them.
// The copy comes from the caller's dictionary (§7.2 lists it per screen).

import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export interface EmptyStateProps {
  icon: LucideIcon;
  title: ReactNode;
  body?: ReactNode;
  /** The main action: usually a primary Button or a Button asChild link. */
  action?: ReactNode;
  /** A second, quieter action. */
  secondary?: ReactNode;
  /** Starter cards or a ghost preview under the actions. */
  children?: ReactNode;
  /** The title's heading level; the look stays text-h2. */
  level?: 2 | 3;
  className?: string;
}

export function EmptyState({ icon: Icon, title, body, action, secondary, children, level = 2, className }: EmptyStateProps) {
  const Heading = level === 3 ? "h3" : "h2";
  return (
    <div
      data-slot="empty-state"
      className={cn("surface flex min-h-[280px] flex-col items-center justify-center px-6 py-8 text-center sm:px-8", className)}
    >
      <span aria-hidden className="glass-strong grid size-12 shrink-0 place-items-center rounded-full text-ink">
        <Icon className="size-5" strokeWidth={1.75} />
      </span>
      <Heading className="mt-4 text-h2 text-ink">{title}</Heading>
      {body && <p className="mt-2 max-w-[44ch] text-body text-ink-2">{body}</p>}
      {(action || secondary) && (
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {action}
          {secondary}
        </div>
      )}
      {children && <div className="mt-6 w-full">{children}</div>}
    </div>
  );
}
