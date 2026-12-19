"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { cn } from "@/lib/utils";

/**
 * SVG QR of a ZIP-321 URI (design.md §7: the QR is SVG, and the address and amount are
 * always shown as copyable text next to it). Dark modules on a light tile for scanners.
 */
export function QrCode({ value, label, className }: { value: string; label: string; className?: string }) {
  const [svg, setSvg] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    QRCode.toString(value, { type: "svg", errorCorrectionLevel: "M", margin: 0, color: { dark: "#0a0a0aff", light: "#00000000" } })
      .then((s) => alive && setSvg(s))
      .catch(() => alive && setSvg(null));
    return () => {
      alive = false;
    };
  }, [value]);
  return (
    <div
      role="img"
      aria-label={label}
      className={cn("aspect-square w-full max-w-[200px] rounded-2xl bg-[#f5f5f4] p-3 [&_svg]:size-full", className)}
      // qrcode returns a self-contained <svg>; the input is our own URI, not user HTML.
      dangerouslySetInnerHTML={svg ? { __html: svg } : undefined}
    >
      {svg ? undefined : <div className="size-full animate-pulse rounded-lg bg-black/10" />}
    </div>
  );
}
