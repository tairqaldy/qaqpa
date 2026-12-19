"use client";

import { useEffect, useRef, useState } from "react";
import { Clock } from "lucide-react";
import { common } from "@/lib/i18n/common";
import { useT } from "@/lib/i18n";
import { formatCountdown, secondsUntil } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * "29:59" until `until`, tabular. Calls `onExpire` once at zero. Under a minute it says so with the
 * clock icon and full-strength text (attention, never amber). `title` explains what runs out.
 * Screen readers get the time on focus/hover through the label, not a live ticking region.
 */
export function Countdown({
  until,
  onExpire,
  title,
  className,
}: {
  until: string;
  onExpire?: () => void;
  /** e.g. t("time.quoteValid", { duration: durationLabel(30 / 1440, lang) }) */
  title?: string;
  className?: string;
}) {
  const t = useT(common);
  const [left, setLeft] = useState<number | null>(null);
  const onExpireRef = useRef(onExpire);
  useEffect(() => {
    onExpireRef.current = onExpire;
  });
  useEffect(() => {
    let fired = false;
    const tick = () => {
      const s = secondsUntil(until);
      setLeft(s);
      if (s === 0 && !fired) {
        fired = true;
        onExpireRef.current?.();
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [until]);
  const text = left === null ? "--:--" : formatCountdown(left);
  const low = left !== null && left < 60;
  return (
    <span
      role="timer"
      aria-label={left === 0 ? t("time.expired") : t("time.left", { time: text })}
      title={title}
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-label tabular-nums",
        low ? "border-stroke-strong bg-glass-strong text-ink" : "border-stroke text-ink-2",
        className,
      )}
    >
      <Clock className="size-3.5" aria-hidden />
      <span aria-hidden>{left === 0 ? t("time.expired") : text}</span>
    </span>
  );
}
