"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import { Check, Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import { payKit } from "@/lib/i18n/flow/pay-kit";
import { cn } from "@/lib/utils";

/** Off-white paper and near-black ink in both themes (flow spec §1.4): scanners want dark on light. */
const PAPER = "#F4F2EE";
const INK = "var(--qr-ink)";
/** The white disc behind the coin, as a share of the code's width; the coin itself fills ~18% of it. */
const DISC = 0.22;
/** turn-00.png has ~13% transparent padding each side, so 24% of the width draws a coin of ~18%. */
const COIN = 0.24;
/** One module of quiet zone inside the 16 px padding: together about 4 modules, as the QR spec asks. */
const MARGIN = 1;

/**
 * The QR as one SVG path, drawn in render (no flash, no effect). Error correction H, so the coin in the
 * centre costs nothing: the modules under the disc are left out and the code still reads.
 */
function useQrPath(uri: string): { path: string; view: number } | null {
  return useMemo(() => {
    try {
      const qr = QRCode.create(uri, { errorCorrectionLevel: "H" });
      const n = qr.modules.size;
      const view = n + MARGIN * 2;
      const c = view / 2;
      const r = (view * DISC) / 2 + 0.5;
      let d = "";
      for (let y = 0; y < n; y++) {
        let x = 0;
        while (x < n) {
          const skip = (xx: number) => Math.hypot(xx + MARGIN + 0.5 - c, y + MARGIN + 0.5 - c) < r;
          if (!qr.modules.get(y, x) || skip(x)) {
            x++;
            continue;
          }
          let run = 1;
          while (x + run < n && qr.modules.get(y, x + run) && !skip(x + run)) run++;
          d += `M${x + MARGIN} ${y + MARGIN}h${run}v1h-${run}z`;
          x += run;
        }
      }
      return { path: d, view };
    } catch {
      return null;
    }
  }, [uri]);
}

function QrArt({ uri }: { uri: string }) {
  const qr = useQrPath(uri);
  return (
    <span className="relative block aspect-square w-full">
      {qr ? (
        <svg
          viewBox={`0 0 ${qr.view} ${qr.view}`}
          className="block size-full"
          shapeRendering="crispEdges"
          aria-hidden
          focusable="false"
        >
          <path d={qr.path} fill={INK} />
        </svg>
      ) : (
        <span className="block size-full rounded-chip bg-black/[0.06]" />
      )}
      <span
        aria-hidden
        className="absolute top-1/2 left-1/2 grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.06)]"
        style={{ width: `${DISC * 100}%`, height: `${DISC * 100}%` }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- a fixed 512 px still, drawn at ~40 px */}
        <img
          src="/coin/turn-00.png"
          alt=""
          draggable={false}
          className="pointer-events-none max-w-none select-none"
          style={{ width: `${(COIN / DISC) * 100}%`, height: `${(COIN / DISC) * 100}%` }}
        />
      </span>
    </span>
  );
}

/**
 * A payment QR on an off-white tile (flow spec §1.4, R10): radius 20, padding 16, a 1 px hairline, the
 * chrome gate coin on a white disc in the centre, the same in both themes. `size` is the tile's width.
 * A tap calls `onOpen` (the pay panel opens a Tray with <QrTileLarge>); with no `onOpen` the tile is a
 * plain image and the caption drops "or tap to enlarge". `label` is the accessible name, e.g.
 * "QR code: pay 0.00641309 TAZ for pass 1042"; the address and amount are also shown as text nearby.
 */
export function QrTile({
  uri,
  label,
  size = 216,
  onOpen,
  className,
}: {
  uri: string;
  label: string;
  size?: 216 | 180;
  onOpen?: () => void;
  className?: string;
}) {
  const t = useT(payKit);
  const tile = "block rounded-card border border-black/[0.08] p-4 shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]";
  return (
    <figure data-slot="qr-tile" className={cn("m-0 grid justify-items-center gap-2", className)} style={{ width: size }}>
      {onOpen ? (
        <button
          type="button"
          onClick={onOpen}
          aria-label={t("qr.open", { label })}
          className={cn(tile, "w-full transition-[scale] duration-(--dur-press) ease-q active:scale-[0.98] motion-reduce:active:scale-100")}
          style={{ backgroundColor: PAPER }}
        >
          <QrArt uri={uri} />
        </button>
      ) : (
        <span role="img" aria-label={label} className={cn(tile, "w-full")} style={{ backgroundColor: PAPER }}>
          <QrArt uri={uri} />
        </span>
      )}
      <figcaption className="text-small text-center text-balance">{onOpen ? t("qr.caption") : t("qr.captionPlain")}</figcaption>
    </figure>
  );
}

/**
 * "Copy payment link" (secondary): copies the raw ZIP-321 URI, the icon turns to a check for 1200 ms and
 * "Payment link copied" is said politely. The enlarged QR tray and the pay panel's wide column use it.
 */
export function CopyLinkButton({ uri, size = "lg", className }: { uri: string; size?: "lg" | "default"; className?: string }) {
  const t = useT(payKit);
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  async function copy() {
    try {
      await navigator.clipboard.writeText(uri);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1200);
    } catch {
      setCopied(false);
    }
  }
  return (
    <>
      <Button type="button" variant="secondary" size={size} onClick={copy} data-slot="copy-link" className={className}>
        {copied ? <Check aria-hidden /> : <Link2 aria-hidden />}
        {t("qr.copyLink")}
      </Button>
      <span role="status" aria-live="polite" className="sr-only">
        {copied ? t("qr.linkCopied") : ""}
      </span>
    </>
  );
}

/**
 * The body of the enlarged QR tray (flow spec §1.4): the code as large as the screen allows, up to 480 px,
 * the caption "Scan this from another phone" and a secondary "Copy payment link" (copies the raw URI).
 * The parent puts it in a <Tray>.
 */
export function QrTileLarge({ uri, label, className }: { uri: string; label: string; className?: string }) {
  const t = useT(payKit);
  return (
    <div data-slot="qr-large" className={cn("grid justify-items-center gap-4", className)}>
      <span
        role="img"
        aria-label={label}
        className="block rounded-card border border-black/[0.08] p-4"
        style={{ backgroundColor: PAPER, width: "min(100%, 90vw, calc(88dvh - 168px), 480px)" }}
      >
        <QrArt uri={uri} />
      </span>
      <p className="text-small text-center">{t("qr.big")}</p>
      <CopyLinkButton uri={uri} className="w-full sm:w-auto" />
    </div>
  );
}
