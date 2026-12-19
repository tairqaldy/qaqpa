"use client";

import { cn } from "@/lib/utils";
import { useSpecular } from "./use-specular";

/**
 * A card on the system's materials.
 * - `variant="glass"` (default): the frame layer (.glass). One or two per screen at most.
 * - `variant="strong"`: .glass-strong, for attention notes and overlays.
 * - `variant="solid"`: .surface, for money, the QR, addresses, forms and tables (contract: money on solid).
 * `spotlight` adds the pointer-follow specular highlight (off on touch and with reduced motion).
 */
export function GlassCard({
  className,
  spotlight = true,
  variant = "glass",
  as: Tag = "div",
  children,
  ...rest
}: React.HTMLAttributes<HTMLElement> & {
  spotlight?: boolean;
  variant?: "glass" | "strong" | "solid";
  as?: "div" | "section" | "article" | "aside" | "li";
}) {
  const ref = useSpecular<HTMLElement>();
  return (
    <Tag
      ref={spotlight ? (ref as never) : undefined}
      className={cn(
        "relative",
        variant === "glass" && "glass",
        variant === "strong" && "glass-strong",
        variant === "solid" && "surface",
        spotlight && "specular",
        className,
      )}
      {...rest}
    >
      {children}
    </Tag>
  );
}
