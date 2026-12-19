"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { CoinHandle } from "@/lib/coin/coin";
import { cn } from "@/lib/utils";

// The Zcash brandmark's Z (same outline as lib/coin/coin.js ZEC_Z), in a 24-unit box centred at 12,12.
const Z = [
  [10.992, 4.418], [13.006, 4.418], [13.006, 6.432], [16.281, 6.43], [16.281, 8.256],
  [11.201, 15.145], [16.281, 15.145], [16.281, 17.568], [13.006, 17.568], [13.006, 19.574],
  [10.994, 19.574], [10.994, 17.568], [7.72, 17.568], [7.72, 15.742], [12.794, 8.854],
  [7.719, 8.854], [7.719, 6.432], [10.992, 6.432],
];
const Z_PATH = "M" + Z.map(([x, y]) => `${(x - 12).toFixed(3)} ${(y - 12).toFixed(3)}`).join("L") + "Z";
// Mark disc radius 12 in Z units; the coin is 12 / 0.74 ≈ 16.2 (lib/coin EXTENT).
const DISC = "M12 0A12 12 0 1 0 -12 0A12 12 0 1 0 12 0Z";

/**
 * The gold ZEC coin as a flat SVG: the still for the live coin and the small coins in the explainer.
 * Gold here is the coin itself (contract: the ZEC coin is gold), never a UI accent.
 */
export function ZecCoinSvg({ size = 32, className, title }: { size?: number; className?: string; title?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg
      viewBox="-17 -17 34 34"
      width={size}
      height={size}
      className={cn("shrink-0", className)}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <defs>
        <radialGradient id={`${id}b`} cx="0.34" cy="0.26" r="0.85">
          <stop offset="0" stopColor="#FFF1B8" />
          <stop offset="0.35" stopColor="#F7C744" />
          <stop offset="0.75" stopColor="#D29A16" />
          <stop offset="1" stopColor="#8F6107" />
        </radialGradient>
        <linearGradient id={`${id}r`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFE9A3" />
          <stop offset="0.5" stopColor="#B8820F" />
          <stop offset="1" stopColor="#6E4A05" />
        </linearGradient>
        <linearGradient id={`${id}m`} x1="0.15" y1="0" x2="0.85" y2="1">
          <stop offset="0" stopColor="#FFE38A" />
          <stop offset="0.55" stopColor="#E8AE22" />
          <stop offset="1" stopColor="#A87407" />
        </linearGradient>
      </defs>
      {/* rim */}
      <circle r="16.4" fill={`url(#${id}r)`} />
      {/* face */}
      <circle r="15.3" fill={`url(#${id}b)`} />
      <circle r="15.3" fill="none" stroke="#7A5206" strokeOpacity="0.35" strokeWidth="0.35" />
      {/* raised mark: the disc with the Z knocked out, a soft shadow under it */}
      <path d={DISC + Z_PATH} transform="translate(0.35 0.5)" fill="#6E4A05" fillOpacity="0.35" fillRule="evenodd" />
      <path d={DISC + Z_PATH} fill={`url(#${id}m)`} fillRule="evenodd" />
      <path d={DISC} fill="none" stroke="#FFF4C7" strokeOpacity="0.55" strokeWidth="0.3" transform="translate(-0.15 -0.2)" />
    </svg>
  );
}

/**
 * The live gold coin (three.js through lib/coin, mark "zec") over the SVG still. The still stays when
 * WebGL is missing, and the canvas fades in only once the coin is lit (onReady), so the chrome
 * placeholder never shows. `onHandle` gets the live coin for scroll-driven control (setDrive).
 */
export function ZecCoinLive({
  size,
  className,
  label,
  onHandle,
}: {
  size: number;
  className?: string;
  label?: string;
  onHandle?: (coin: CoinHandle | null) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const onHandleRef = useRef(onHandle);
  useEffect(() => {
    onHandleRef.current = onHandle;
  }, [onHandle]);

  useEffect(() => {
    let cancelled = false;
    let coin: CoinHandle | null = null;
    import("@/lib/coin/coin")
      .then(({ createCoin, hasWebGL }) => {
        if (cancelled || !canvasRef.current || !hasWebGL()) return;
        try {
          coin = createCoin(canvasRef.current, {
            mark: "zec",
            state: "waiting",
            size,
            turnPeriod: 12,
            float: true,
            onReady: () => !cancelled && setReady(true),
          });
        } catch {
          return;
        }
        onHandleRef.current?.(coin);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      onHandleRef.current?.(null);
      coin?.dispose();
    };
  }, [size]);

  return (
    <div
      className={cn("relative grid shrink-0 place-items-center", className)}
      style={{ width: size, height: size }}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {/* The live coin fills about 80% of its box; the still matches that. */}
      <ZecCoinSvg
        size={Math.round(size * 0.8)}
        className={cn("absolute transition-opacity duration-500 ease-q drop-shadow-[0_18px_30px_rgba(0,0,0,0.45)]", ready && "opacity-0")}
      />
      <canvas
        ref={canvasRef}
        className={cn("absolute inset-0 h-full w-full transition-opacity duration-500 ease-q", ready ? "opacity-100" : "opacity-0")}
      />
    </div>
  );
}
