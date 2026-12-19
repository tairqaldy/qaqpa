"use client";

import { useRef } from "react";
import type { PassDTO } from "@/lib/dto";
import { formatDate, formatKzt, periodLabel } from "@/lib/format";
import { cn } from "@/lib/utils";

/** The pass as an object you can tilt (stand-in for React Bits Holo / Reflective Card, design.md §4.4). */
export function PassCard({ pass, className }: { pass: PassDTO; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const paid = pass.payments.find((p) => p.confirmations > 0);
  const status = statusBadge(pass);

  return (
    <div
      ref={ref}
      onPointerMove={(e) => {
        const el = ref.current;
        if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        const r = el.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width;
        const y = (e.clientY - r.top) / r.height;
        el.style.setProperty("--ry", `${(x - 0.5) * 14}deg`);
        el.style.setProperty("--rx", `${(0.5 - y) * 10}deg`);
        el.style.setProperty("--sheen", `${x * 100}%`);
      }}
      onPointerLeave={() => {
        ref.current?.style.setProperty("--rx", "0deg");
        ref.current?.style.setProperty("--ry", "0deg");
      }}
      className={cn(
        "relative grid min-h-[196px] content-between gap-4 overflow-hidden rounded-[22px] border border-stroke-strong p-[18px] shadow-[var(--shadow-q)] transition-transform duration-300",
        pass.status === "expired" && "opacity-60 grayscale",
        className,
      )}
      style={{
        background:
          "linear-gradient(115deg, transparent 20%, rgba(255,255,255,.14) 40%, transparent 55%) var(--sheen,0%) 0 / 250% 100%, linear-gradient(160deg, var(--glass-strong), var(--glass))",
        transform: "perspective(700px) rotateX(var(--rx,0deg)) rotateY(var(--ry,0deg))",
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="eyebrow">Qaqpa pass</p>
          <h2 className="mt-1.5 font-serif text-[26px] leading-none">{pass.plan.title}</h2>
        </div>
        <span className={cn("rounded-full border px-2.5 py-1.5 font-mono text-[11px] leading-none tracking-[0.06em] uppercase", status.cls)}>
          {status.label}
        </span>
      </div>
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-xs text-ink-3">Pass</dt>
          <dd className="font-mono">№ {pass.number}</dd>
        </div>
        <div>
          <dt className="text-xs text-ink-3">Valid until</dt>
          <dd className="font-mono num">{pass.lifetime ? "Forever" : pass.expiresAt ? formatDate(pass.expiresAt) : "—"}</dd>
        </div>
        {paid && (
          <div>
            <dt className="text-xs text-ink-3">Last paid</dt>
            <dd className="font-mono num text-gold-ink">{formatKzt(paid.kzt)}</dd>
          </div>
        )}
        <div>
          <dt className="text-xs text-ink-3">Plan</dt>
          <dd>{pass.plan.periodDays === null ? "One payment" : `${periodLabel(1, pass.plan.periodDays)} at a time`}</dd>
        </div>
      </dl>
    </div>
  );
}

export function statusBadge(pass: PassDTO): { label: string; cls: string } {
  switch (pass.status) {
    case "active":
      return { label: pass.lifetime ? "Lifetime" : "Active", cls: "border-gold bg-gold-soft text-gold-ink" };
    case "grace":
      return { label: `Grace · ${pass.plan.graceDays} days`, cls: "border-warn text-warn" };
    case "expired":
      return { label: "Expired", cls: "border-stroke-strong text-ink-2" };
    case "partial":
      return { label: "Part paid", cls: "border-warn text-warn" };
    default:
      return { label: "Not paid yet", cls: "border-stroke-strong text-ink-2" };
  }
}
