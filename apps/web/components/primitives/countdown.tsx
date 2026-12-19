"use client";

import { useEffect, useState } from "react";
import { Clock } from "lucide-react";
import { formatCountdown, secondsUntil } from "@/lib/format";
import { cn } from "@/lib/utils";

/** "29:59" until `until`. Calls `onExpire` once when it reaches zero. */
export function Countdown({ until, onExpire, className }: { until: string; onExpire?: () => void; className?: string }) {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    let fired = false;
    const tick = () => {
      const s = secondsUntil(until);
      setLeft(s);
      if (s === 0 && !fired) {
        fired = true;
        onExpire?.();
      }
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [until, onExpire]);
  return (
    <span
      className={cn("inline-flex items-center gap-1.5 rounded-lg bg-glass-strong px-2 py-1 font-mono text-[13px] num", className)}
      title="Quote valid for 30 minutes"
    >
      <Clock className="size-3.5" aria-hidden />
      <span aria-live="off">{left === null ? "--:--" : formatCountdown(left)}</span>
    </span>
  );
}
