"use client";

import { useId } from "react";
import Link from "next/link";
import { common } from "@/lib/i18n/common";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/**
 * The Qaqpa mark: the chrome gate coin (brand/mark.svg; components/coin COIN_MARK = "gate"), drawn
 * inline so it is crisp at 20 px and needs no request. Our own mark, never the Zcash logo.
 * `mono` draws brand/mark-mono.svg in currentColor (for print and tiny sizes).
 */
export function LogoMark({ size = 26, mono = false, className, title }: { size?: number; mono?: boolean; className?: string; title?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const a11y = title ? { role: "img" as const, "aria-label": title } : { "aria-hidden": true as const };
  if (mono) {
    return (
      <svg viewBox="0 0 512 512" width={size} height={size} className={cn("shrink-0", className)} {...a11y}>
        <clipPath id={`${uid}l`}>
          <rect width="249" height="512" />
        </clipPath>
        <clipPath id={`${uid}r`}>
          <rect x="263" width="249" height="512" />
        </clipPath>
        <circle cx="256" cy="256" r="236" fill="none" stroke="currentColor" strokeWidth="36" />
        <path clipPath={`url(#${uid}l)`} d="M150 396V232a106 106 0 0 1 212 0v164z" fill="currentColor" />
        <path clipPath={`url(#${uid}r)`} d="M150 396V232a106 106 0 0 1 212 0v164z" fill="currentColor" />
        <rect x="136" y="396" width="240" height="16" rx="8" fill="currentColor" />
      </svg>
    );
  }
  const id = (n: string) => `${uid}${n}`;
  return (
    <svg viewBox="0 0 512 512" width={size} height={size} className={cn("shrink-0", className)} {...a11y}>
      <defs>
        <radialGradient id={id("face")} cx="38%" cy="28%" r="80%">
          <stop offset="0" stopColor="#2b2a28" />
          <stop offset=".55" stopColor="#141413" />
          <stop offset="1" stopColor="#0a0a0a" />
        </radialGradient>
        <linearGradient id={id("rim")} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fafaf9" />
          <stop offset=".28" stopColor="#8a847f" />
          <stop offset=".5" stopColor="#e7e5e4" />
          <stop offset=".72" stopColor="#57534e" />
          <stop offset="1" stopColor="#d6d3d1" />
        </linearGradient>
        <linearGradient id={id("chrome")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset=".38" stopColor="#cfccc9" />
          <stop offset=".52" stopColor="#5c5752" />
          <stop offset=".56" stopColor="#3a3632" />
          <stop offset=".72" stopColor="#a8a29e" />
          <stop offset="1" stopColor="#e7e5e4" />
        </linearGradient>
        <linearGradient id={id("light")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".95" />
          <stop offset="1" stopColor="#fff" stopOpacity=".2" />
        </linearGradient>
        <clipPath id={id("arch")}>
          <path d="M150 396V232a106 106 0 0 1 212 0v164z" />
        </clipPath>
      </defs>
      <circle cx="256" cy="256" r="244" fill={`url(#${id("rim")})`} />
      <circle cx="256" cy="256" r="222" fill={`url(#${id("face")})`} />
      <g clipPath={`url(#${id("arch")})`}>
        <rect x="249" y="120" width="14" height="276" fill={`url(#${id("light")})`} />
        <rect x="150" y="120" width="99" height="276" fill={`url(#${id("chrome")})`} />
        <rect x="263" y="120" width="99" height="276" fill={`url(#${id("chrome")})`} />
      </g>
      <rect x="136" y="396" width="240" height="12" rx="6" fill={`url(#${id("rim")})`} />
    </svg>
  );
}

/** Mark + "Qaqpa" in Geist 600 with tight tracking. `label` swaps the word (e.g. "Kepil" on deal pages). */
export function Logo({
  label = "Qaqpa",
  href = "/",
  suffix,
  size = 26,
  onClick,
  className,
}: {
  label?: string;
  href?: string | null;
  suffix?: React.ReactNode;
  size?: number;
  onClick?: () => void;
  className?: string;
}) {
  const t = useT(common);
  const inner = (
    <>
      <LogoMark size={size} />
      <span className="min-w-0 truncate text-h3 leading-none tracking-[-0.035em]">{label}</span>
      {suffix && <span className="min-w-0 shrink truncate">{suffix}</span>}
    </>
  );
  // As a link it is a 44 px target (contract §10); as plain text it keeps its own height.
  const cls = cn("inline-flex min-w-0 max-w-full items-center gap-2 rounded-control text-ink", href && "min-h-11", className);
  return href ? (
    <Link href={href} onClick={onClick} className={cls} aria-label={label === "Qaqpa" ? t("nav.home") : undefined}>
      {inner}
    </Link>
  ) : (
    <span className={cls}>{inner}</span>
  );
}

/** Small neutral pill (Testnet, Buyer, Seller …). Sentence case: the contract has no uppercase eyebrows. */
export function Pill({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex h-7 items-center rounded-full border border-stroke-strong px-2.5 text-label leading-none whitespace-nowrap text-ink-2", className)}>
      {children}
    </span>
  );
}
