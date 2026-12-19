"use client";

import { motion } from "motion/react";
import type { DealStatus } from "@/lib/dto";
import { cn } from "@/lib/utils";

/** Where the coin is: with the buyer, held by Kepil, or out to one side. */
export function coinSide(status: DealStatus): "buyer" | "held" | "seller" {
  if (["offered", "awaiting_payment", "cancelled", "expired", "refunded"].includes(status)) return "buyer";
  if (status === "released") return "seller";
  return "held";
}

/**
 * The deal moment (design.md §5): buyer · Kepil · seller on one track. When money is held the coin
 * sits under the lock; on release the lock opens and the coin slides to the seller, on refund back to
 * the buyer. One short animation; MotionConfig makes it static with reduced motion.
 */
export function DealMoment({ status, role }: { status: DealStatus; role: "buyer" | "seller" }) {
  const side = coinSide(status);
  const open = status === "released" || status === "refunded" || status === "releasing" || status === "refunding";
  const gold = status === "released" || status === "refunded";
  const x = side === "buyer" ? "-100%" : side === "seller" ? "100%" : "0%";
  const label = (who: "buyer" | "seller") => (who === role ? "You" : who === "buyer" ? "Buyer" : "Seller");

  return (
    <div className="grid gap-2" aria-hidden>
      <div className="relative grid h-16 grid-cols-3 items-center">
        <div className="absolute inset-x-[16.6%] top-1/2 h-px -translate-y-1/2 bg-stroke" />
        <span className="z-10 justify-self-center rounded-full border border-stroke-strong bg-background px-2.5 py-1 text-xs text-ink-2">{label("buyer")}</span>
        <div className="z-10 grid justify-items-center">
          <Lock open={open} />
        </div>
        <span className="z-10 justify-self-center rounded-full border border-stroke-strong bg-background px-2.5 py-1 text-xs text-ink-2">{label("seller")}</span>
        <motion.span
          className={cn(
            "absolute top-1/2 left-1/3 z-20 -mt-[13px] grid size-[26px] w-1/3 place-items-center",
          )}
          initial={false}
          animate={{ x }}
          transition={{ duration: 0.9, ease: [0.2, 0.8, 0.2, 1], delay: open ? 0.45 : 0 }}
        >
          <span
            className={cn(
              "grid size-[26px] place-items-center rounded-full font-serif text-[13px] shadow-[inset_0_0_0_1px_var(--stroke-strong)]",
              // Before payment the money is still the buyer's: no coin on the track yet.
              (side === "held" || (side === "buyer" && status !== "refunded")) && "opacity-0",
            )}
            style={{
              background: gold
                ? "radial-gradient(circle at 34% 28%, #ffe7a3, var(--gold) 55%, #8a5d00)"
                : "radial-gradient(circle at 34% 28%, var(--chrome-a), var(--chrome-b) 52%, var(--chrome-c))",
              color: "var(--chrome-c)",
            }}
          >
            q
          </span>
        </motion.span>
      </div>
    </div>
  );
}

function Lock({ open }: { open: boolean }) {
  return (
    <span className="grid size-12 place-items-center rounded-full border border-stroke-strong bg-bg-2">
      <svg viewBox="0 0 68 68" className="size-7" fill="none" stroke="currentColor" strokeWidth={4} strokeLinecap="round">
        <motion.path
          d="M22 30V22a12 12 0 0 1 24 0v8"
          initial={false}
          animate={open ? { y: -7, rotate: 24 } : { y: 0, rotate: 0 }}
          style={{ transformBox: "fill-box", originX: 1, originY: 1 }}
          transition={{ duration: 0.6, ease: [0.2, 0.8, 0.2, 1] }}
        />
        <rect x="14" y="30" width="40" height="28" rx="6" fill="var(--glass-strong)" />
        <circle cx="34" cy="44" r="3.5" fill="currentColor" stroke="none" />
      </svg>
    </span>
  );
}
