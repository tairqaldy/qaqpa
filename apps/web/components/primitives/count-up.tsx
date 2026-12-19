"use client";

import { useEffect, useRef } from "react";
import { animate } from "motion/react";
import { formatZec } from "@/lib/format";

/**
 * A ZEC amount that counts up once when it mounts (design.md §2: "numbers count up when money lands").
 * Renders the final value on the server and with reduced motion. Exact digits come from the string.
 */
export function CountUpZec({ zec, decimals = 4, className }: { zec: string; decimals?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const final = formatZec(zec, { unit: true, minDecimals: Math.min(decimals, 2) });
  useEffect(() => {
    const el = ref.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const target = Number(zec);
    const fmt = new Intl.NumberFormat("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: false });
    const controls = animate(0, target, {
      duration: 0.9,
      delay: 0.2,
      ease: [0.2, 0.8, 0.2, 1],
      onUpdate: (v) => {
        el.textContent = `${fmt.format(v)} ZEC`;
      },
      onComplete: () => {
        el.textContent = final;
      },
    });
    return () => controls.stop();
  }, [zec, decimals, final]);
  return (
    <span ref={ref} className={className}>
      {final}
    </span>
  );
}
