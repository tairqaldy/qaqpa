import { Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Privacy-label chips (research R24): a party "sees" this (solid outline, eye) or "never sees" it
 * (dashed outline, eye-off). Same style on /privacy, /how-it-works and the landing, so they read as one system.
 */
export function SeeChip({ children, never = false, className }: { children: React.ReactNode; never?: boolean; className?: string }) {
  const Icon = never ? EyeOff : Eye;
  return (
    <li
      className={cn(
        "inline-flex max-w-full items-start gap-1.5 rounded-chip border px-2.5 py-1.5 text-small",
        never ? "border-dashed border-stroke-strong text-ink-2" : "border-stroke-strong bg-glass text-ink",
        className,
      )}
    >
      <Icon className={cn("mt-[3px] size-3.5 shrink-0", never ? "text-ink-3" : "text-ink-2")} aria-hidden />
      <span>{children}</span>
    </li>
  );
}

/** A labelled group of chips: "Sees" / "Never sees". */
export function ChipGroup({ label, items, never = false }: { label: string; items: string[]; never?: boolean }) {
  return (
    <div className="grid gap-2">
      <p className="text-label">{label}</p>
      <ul className="flex flex-wrap gap-1.5" aria-label={label}>
        {items.map((s) => (
          <SeeChip key={s} never={never}>
            {s}
          </SeeChip>
        ))}
      </ul>
    </div>
  );
}
