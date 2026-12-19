"use client";

import Link from "next/link";
import { Activity, ArrowRight, ArrowUpRight, BookOpen, Clock, FileText, House, KeyRound, Languages, ShieldCheck, type LucideIcon } from "lucide-react";
import { useT } from "@/lib/i18n";
import { content } from "@/lib/i18n/content";
import { cn } from "@/lib/utils";

/** Building blocks shared by the content pages (/how-it-works, /privacy, /creators, /terms, /status, 404). */

/** The column every content page sits in: wide for diagrams, prose stays at 64ch inside. */
export function ContentPage({ children, className }: { children: React.ReactNode; className?: string }) {
  // The shell's landing width brings no side padding, so it lives here (same 16/24 px as the header bar).
  // A page header that is a direct child sits closer to the first section than the 80/128 px section rhythm.
  return (
    <div className={cn("mx-auto grid w-full max-w-landing gap-20 px-4 pt-6 pb-16 sm:gap-32 sm:px-6 sm:pt-10 sm:pb-24 [&>header]:-mb-6 sm:[&>header]:-mb-14", className)}>
      {children}
    </div>
  );
}

export function ContentHeader({ label, title, lead, children }: { label: string; title: string; lead?: string; children?: React.ReactNode }) {
  const t = useT(content);
  return (
    <header className="grid max-w-read gap-4 animate-enter">
      <p className="text-label">{label}</p>
      <h1 className="text-display-2">{title}</h1>
      {lead && <p className="text-lead prose-width">{lead}</p>}
      {/* KK covers titles and labels only; say so once instead of letting RU body text surprise the reader. */}
      {t.lang === "kk" && (
        <p className="flex items-center gap-2 text-small">
          <Languages className="size-4 shrink-0" aria-hidden />
          {t("shared.kkNote")}
        </p>
      )}
      {children}
    </header>
  );
}

export function ContentSection({
  id,
  label,
  title,
  lead,
  children,
  className,
}: {
  id: string;
  label?: string;
  title: string;
  lead?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={cn("grid scroll-mt-20 gap-6 sm:gap-8", className)}>
      <div className="grid max-w-read gap-2">
        {label && <p className="text-label">{label}</p>}
        <h2 id={`${id}-title`} className="text-h1">
          {title}
        </h2>
        {lead && <p className="text-lead prose-width">{lead}</p>}
      </div>
      {children}
    </section>
  );
}

/** "On this page" chips that jump to sections. */
export function JumpNav({ label, items }: { label: string; items: { href: string; text: string }[] }) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-2 pt-2">
      {items.map((i) => (
        <a
          key={i.href}
          href={i.href}
          className="inline-flex h-11 items-center rounded-full border border-stroke-strong px-3.5 sm:h-9 text-small text-ink transition-colors duration-(--dur-ui) ease-q hover:bg-glass-strong"
        >
          {i.text}
        </a>
      ))}
    </nav>
  );
}

/** A quiet fact chip under a step: "Every 10 s" with a clock, or another icon (or none) when it isn't a time. */
export function TimeChip({ children, icon: Icon = Clock, className }: { children: React.ReactNode; icon?: LucideIcon | null; className?: string }) {
  return (
    <span className={cn("inline-flex w-fit items-center gap-1.5 rounded-full border border-stroke px-2.5 py-1 text-small", className)}>
      {Icon && <Icon className="size-3.5 shrink-0" aria-hidden />}
      <span>{children}</span>
    </span>
  );
}

/** A link that leaves the site: opens in a new tab, says so with an arrow. */
export function OutLink({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={cn("inline-flex items-center gap-1 underline decoration-stroke-strong underline-offset-4 transition-colors hover:decoration-ink", className)}
    >
      {children}
      <ArrowUpRight className="size-3.5 shrink-0" aria-hidden />
    </a>
  );
}

/** An inside link with an arrow, for "read more" lines. */
export function MoreLink({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) {
  return (
    <Link
      href={href}
      className={cn("inline-flex w-fit items-center gap-1 text-body font-medium underline decoration-stroke-strong underline-offset-4 transition-colors hover:decoration-ink", className)}
    >
      {children}
      <ArrowRight className="size-4 shrink-0" aria-hidden />
    </Link>
  );
}

const PAGES = {
  home: { href: "/", icon: House },
  how: { href: "/how-it-works", icon: BookOpen },
  privacy: { href: "/privacy", icon: ShieldCheck },
  creators: { href: "/creators", icon: KeyRound },
  terms: { href: "/terms", icon: FileText },
  status: { href: "/status", icon: Activity },
} as const;
export type PageKey = keyof typeof PAGES;

/** Large link cards to other pages (404 and "Keep reading" at the end of each page). */
export function LinkCards({ keys, className }: { keys: PageKey[]; className?: string }) {
  const t = useT(content);
  return (
    <ul className={cn("grid gap-3 sm:grid-cols-3", className)}>
      {keys.map((k) => {
        const { href, icon: Icon } = PAGES[k];
        return (
          <li key={k}>
            <Link
              href={href}
              className="group surface grid h-full content-start gap-3 p-5 transition-[border-color,background-color] duration-(--dur-ui) ease-q hover:border-stroke-strong hover:bg-surface-2"
            >
              <span className="flex items-center justify-between">
                <span className="grid size-10 place-items-center rounded-control border border-stroke-strong">
                  <Icon className="size-5" aria-hidden />
                </span>
                <ArrowRight className="size-4 text-ink-3 transition-transform duration-(--dur-ui) ease-q group-hover:translate-x-0.5 group-hover:text-ink" aria-hidden />
              </span>
              <span className="grid gap-1">
                <span className="text-h3">{t(`links.${k}.title`)}</span>
                <span className="text-small">{t(`links.${k}.body`)}</span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** The closing block of a content page. */
export function KeepReading({ keys }: { keys: PageKey[] }) {
  const t = useT(content);
  return (
    <section aria-labelledby="keep-reading" className="grid gap-5">
      <h2 id="keep-reading" className="text-h2">
        {t("shared.keepReading")}
      </h2>
      <LinkCards keys={keys} />
    </section>
  );
}
