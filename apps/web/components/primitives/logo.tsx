import Link from "next/link";
import { cn } from "@/lib/utils";

/** Chrome dot + serif word mark. Our own mark, never the Zcash logo (design.md §8). */
export function Logo({ label = "Qaqpa", href = "/", suffix, className }: { label?: string; href?: string | null; suffix?: React.ReactNode; className?: string }) {
  const inner = (
    <>
      <span
        aria-hidden
        className="inline-block size-[22px] rounded-full shadow-[inset_0_0_0_1px_var(--stroke-strong)]"
        style={{ background: "radial-gradient(circle at 35% 30%, var(--chrome-a), var(--chrome-b) 55%, var(--chrome-c))" }}
      />
      <span className="font-serif text-[22px] leading-none">{label}</span>
      {suffix}
    </>
  );
  const cls = cn("inline-flex items-center gap-2", className);
  return href ? (
    <Link href={href} className={cls}>
      {inner}
    </Link>
  ) : (
    <span className={cls}>{inner}</span>
  );
}

/** Small uppercase mono pill (Testnet, Buyer, Seller …). */
export function Pill({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("rounded-full border border-stroke-strong px-2 py-1 font-mono text-[10.5px] leading-none tracking-[0.08em] text-ink-2 uppercase", className)}>
      {children}
    </span>
  );
}
