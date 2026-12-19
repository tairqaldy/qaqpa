"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { cn } from "@/lib/utils";

/**
 * SVG QR of a ZIP-321 URI on a white rounded card, in both themes (scanners want dark on light).
 * The card's padding is the quiet zone (at least 4 modules at the default size). `label` is the
 * accessible name, e.g. "QR code: pay 0.0063 TAZ to pass 1042". The address and amount must also be
 * shown as copyable text next to it (CopyField).
 */
export function QrCode({ value, label, size = 224, className }: { value: string; label: string; size?: number; className?: string }) {
  const [svg, setSvg] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    QRCode.toString(value, { type: "svg", errorCorrectionLevel: "M", margin: 0, color: { dark: "#0a0a0aff", light: "#ffffff00" } })
      .then((s) => {
        if (alive) {
          setSvg(s);
          setFailed(false);
        }
      })
      .catch(() => {
        if (alive) {
          setSvg(null);
          setFailed(true);
        }
      });
    return () => {
      alive = false;
    };
  }, [value]);
  return (
    <div
      role="img"
      aria-label={label}
      data-slot="qr"
      className={cn(
        "relative aspect-square w-full rounded-card bg-(--qr-paper) p-[7%] shadow-[0_1px_0_rgba(255,255,255,0.6)_inset,0_10px_30px_-12px_rgba(0,0,0,0.5)] ring-1 ring-black/5",
        "[&_svg]:block [&_svg]:size-full",
        className,
      )}
      style={{ maxWidth: size }}
    >
      {svg ? (
        // qrcode returns a self-contained <svg>; the input is our own URI, not user HTML.
        <div className="size-full" dangerouslySetInnerHTML={{ __html: svg }} />
      ) : (
        <div className={cn("size-full rounded-chip bg-black/[0.06]", !failed && "animate-[q-skel_1.4s_ease-in-out_3]")} />
      )}
    </div>
  );
}
