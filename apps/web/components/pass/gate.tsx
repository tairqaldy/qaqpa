"use client";

import { motion } from "motion/react";
import { cn } from "@/lib/utils";

/**
 * The gate (қақпа): two chrome panels slide apart once and reveal the coin (design.md §4.1).
 * MotionConfig reducedMotion="user" shows it already open with reduced motion. `replayKey` re-runs it.
 */
export function Gate({ replayKey = 0, className }: { replayKey?: number; className?: string }) {
  const door =
    "absolute inset-y-0 w-1/2 shadow-[inset_0_0_0_1px_var(--stroke-strong)] after:absolute after:inset-y-[18%] after:w-0.5 after:bg-[var(--chrome-c)] after:opacity-50";
  const metal = { background: "linear-gradient(90deg, var(--chrome-c), var(--chrome-b) 30%, var(--chrome-a) 52%, var(--chrome-b) 75%, var(--chrome-c))" };
  return (
    <div
      key={replayKey}
      aria-hidden
      className={cn("relative h-[210px] overflow-hidden rounded-[18px] border border-stroke bg-bg-2", className)}
      style={{ backgroundImage: "radial-gradient(60% 70% at 50% 55%, var(--gold-soft), transparent 70%)" }}
    >
      <div
        className="absolute top-1/2 left-1/2 grid size-[92px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full font-serif text-[40px] text-[var(--chrome-c)] shadow-[inset_0_0_0_2px_var(--stroke-strong),inset_0_-8px_18px_rgba(0,0,0,.35),0_18px_40px_rgba(0,0,0,.4)]"
        style={{ background: "radial-gradient(circle at 34% 28%, var(--chrome-a), var(--chrome-b) 52%, var(--chrome-c) 100%)" }}
      >
        q
      </div>
      <motion.div
        className={cn(door, "left-0 after:right-3.5")}
        style={metal}
        initial={{ x: "0%" }}
        animate={{ x: "-88%" }}
        transition={{ delay: 0.25, duration: 1.1, ease: [0.2, 0.8, 0.2, 1] }}
      />
      <motion.div
        className={cn(door, "right-0 after:left-3.5")}
        style={metal}
        initial={{ x: "0%" }}
        animate={{ x: "88%" }}
        transition={{ delay: 0.25, duration: 1.1, ease: [0.2, 0.8, 0.2, 1] }}
      />
    </div>
  );
}
