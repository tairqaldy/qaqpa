"use client";

import { useEffect, useRef } from "react";
import { animate } from "motion/react";
import { formatZec } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useCoinUnit } from "./network";

const EASE = [0.2, 0.8, 0.2, 1] as const;

/**
 * Number ticker (contract: amount changes tick over 600 ms). Renders the final text on the server and
 * with reduced motion; otherwise counts from the previous value (or `from` on mount) to `value`.
 * `format` turns the in-between number into text; the exact final text is `children ?? format(value)`.
 */
export function CountUp({
  value,
  from = 0,
  decimals = 0,
  duration = 600,
  delay = 0,
  format,
  className,
}: {
  value: number;
  from?: number;
  decimals?: number;
  duration?: number;
  delay?: number;
  format?: (n: number) => string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef<number>(from);
  const fmt = format ?? ((n: number) => n.toFixed(decimals));
  const final = fmt(value);
  const fmtRef = useRef(fmt);
  useEffect(() => {
    fmtRef.current = fmt;
  });
  useEffect(() => {
    const el = ref.current;
    const start = prev.current;
    prev.current = value;
    if (!el || start === value || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      if (el) el.textContent = fmtRef.current(value);
      return;
    }
    const controls = animate(start, value, {
      duration: duration / 1000,
      delay: delay / 1000,
      ease: EASE as unknown as [number, number, number, number],
      onUpdate: (v) => {
        el.textContent = fmtRef.current(v);
      },
      onComplete: () => {
        el.textContent = fmtRef.current(value);
      },
    });
    return () => controls.stop();
  }, [value, duration, delay]);
  return (
    <span ref={ref} className={cn("tabular-nums", className)}>
      {final}
    </span>
  );
}

/**
 * A coin amount that counts up once when money lands ("numbers count up when money lands").
 * Unit from the network (TAZ on testnet). The final text keeps the exact digits of the string.
 */
export function CountUpZec({ zec, decimals = 4, className }: { zec: string; decimals?: number; className?: string }) {
  const unit = useCoinUnit();
  const ref = useRef<HTMLSpanElement>(null);
  const final = formatZec(zec, { unit, minDecimals: Math.min(decimals, 2) });
  useEffect(() => {
    const el = ref.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const target = Number(zec);
    if (!Number.isFinite(target)) return;
    const fmt = new Intl.NumberFormat("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: false });
    const controls = animate(0, target, {
      duration: 0.6,
      delay: 0.15,
      ease: EASE as unknown as [number, number, number, number],
      onUpdate: (v) => {
        el.textContent = `${fmt.format(v)}\u00A0${unit}`;
      },
      onComplete: () => {
        el.textContent = final;
      },
    });
    return () => controls.stop();
  }, [zec, decimals, final, unit]);
  return (
    <span ref={ref} className={cn("tabular-nums", className)}>
      {final}
    </span>
  );
}
