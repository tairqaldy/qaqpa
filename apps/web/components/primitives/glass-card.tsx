"use client";

import { useRef } from "react";
import { cn } from "@/lib/utils";

/**
 * Frosted glass card with a soft spotlight that follows the pointer
 * (a light stand-in for React Bits Spotlight Card; swap in the real one during polish).
 */
export function GlassCard({
  className,
  spotlight = true,
  as: Tag = "div",
  children,
  ...rest
}: React.HTMLAttributes<HTMLElement> & { spotlight?: boolean; as?: "div" | "section" | "article" | "aside" }) {
  const ref = useRef<HTMLElement>(null);
  return (
    <Tag
      ref={ref as never}
      onPointerMove={
        spotlight
          ? (e: React.PointerEvent<HTMLElement>) => {
              const el = ref.current;
              if (!el) return;
              const r = el.getBoundingClientRect();
              el.style.setProperty("--mx", `${e.clientX - r.left}px`);
              el.style.setProperty("--my", `${e.clientY - r.top}px`);
            }
          : undefined
      }
      className={cn(
        "glass overflow-hidden",
        spotlight &&
          "before:pointer-events-none before:absolute before:inset-0 before:opacity-0 before:transition-opacity before:duration-300 hover:before:opacity-100 before:bg-[radial-gradient(260px_circle_at_var(--mx,50%)_var(--my,0%),var(--glass-strong),transparent_70%)]",
        className,
      )}
      {...rest}
    >
      {children}
    </Tag>
  );
}
