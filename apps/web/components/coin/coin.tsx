"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CoinHandle, CoinMark, CoinOptions, CoinState } from "@/lib/coin/coin";
import { cn } from "@/lib/utils";
import { usePrefersReducedMotion } from "./use-coin-env";

/** One place to switch the mark: "gate" (B-10, the CSS spinner matches it) or "q" (C-2). */
export const COIN_MARK: CoinMark = "gate";

// The still shown until WebGL is ready (and kept without it or under reduced motion), per mark: the same
// coin at its rest pose. The gate render (Blender) fills 73% of its frame and the live coin 80% of the box,
// hence the scale; the ZEC stills are snapshots of the live coin itself, so they line up as they are.
const STILLS: Record<CoinMark, { src: string; scale?: string }> = {
  gate: { src: "/coin/turn-00.png", scale: "scale-[1.095]" },
  q: { src: "/coin/turn-00.png", scale: "scale-[1.095]" },
  zec: { src: "/coin/zec-00.webp" },
};
/** The ZEC coin while its money is pending (waiting, seen): silver. */
const ZEC_PENDING_STILL = "/coin/zec-silver-00.webp";

type Props = {
  state?: CoinState;
  /** Square size in CSS px. Leave out to fill the element's box (set its size with className). */
  size?: number;
  mark?: CoinMark;
  /** Gentle float, for heroes. */
  float?: boolean;
  /** 0..1: the coin leans toward the pointer. */
  pointerTilt?: number;
  turnPeriod?: number;
  diameter?: number;
  /**
   * mark="zec": silver while waiting or seen, gold over 0.35 s on "confirmed" (gold means confirmed
   * money). Default true; false keeps it gold in every state.
   */
  pendingSilver?: boolean;
  /** Override prefers-reduced-motion (true: the still only, no WebGL). */
  reducedMotion?: boolean;
  /** Accessible name; leave out when the coin is decoration next to text that says the same. */
  label?: string;
  className?: string;
  /** Receives the live coin (or null) for scroll-driven control: setDrive, setLayout, setPointer. */
  onHandle?: (coin: CoinHandle | null) => void;
};

/**
 * The live chrome coin (three.js, loaded on demand), or the ZEC coin with mark="zec". Shows a still until
 * WebGL is ready, and keeps the still when WebGL is missing, the page already runs two live canvases, or the
 * user prefers reduced motion (then no three.js loads at all). Many small coins (size <= 64) share one WebGL
 * context. A lost context shows the still again and rebuilds once.
 */
export function Coin({
  state = "waiting",
  size,
  mark = COIN_MARK,
  float,
  pointerTilt,
  turnPeriod,
  diameter,
  pendingSilver = true,
  reducedMotion,
  label,
  className,
  onHandle,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const coinRef = useRef<CoinHandle | null>(null);
  const [ready, setReady] = useState(false);
  const [gen, setGen] = useState(0);
  const prefersReduced = usePrefersReducedMotion();
  const reduced = reducedMotion ?? prefersReduced;
  // Small coins draw through the one shared context into a 2D canvas; the choice is made at creation, so a
  // size that crosses 64 px needs a new canvas.
  const sharedMode = !!size && size <= 64;
  // The newest props, read when the coin is built (three.js loads asynchronously; a change made meanwhile must not be lost).
  const latest = useRef({ state, mark, size, float, pointerTilt, turnPeriod, diameter, pendingSilver });
  const onHandleRef = useRef(onHandle);
  useLayoutEffect(() => {
    latest.current = { state, mark, size, float, pointerTilt, turnPeriod, diameter, pendingSilver };
    onHandleRef.current = onHandle;
  });

  useEffect(() => {
    if (reduced) return;
    let cancelled = false;
    let coin: CoinHandle | null = null;
    import("@/lib/coin/coin")
      .then(({ createCoin, hasWebGL }) => {
        if (cancelled || !canvasRef.current || !hasWebGL()) return;
        const o = latest.current;
        const opts: CoinOptions = {
          mark: o.mark,
          state: o.state,
          size: o.size,
          float: o.float,
          pointerTilt: o.pointerTilt,
          turnPeriod: o.turnPeriod,
          diameter: o.diameter,
          pendingSilver: o.pendingSilver,
          onReady: () => !cancelled && setReady(true),
          onLost: () => {
            if (cancelled) return;
            setReady(false);
            onHandleRef.current?.(null);
            coinRef.current = null;
            coin?.dispose();
            coin = null;
            if (gen < 1) setTimeout(() => !cancelled && setGen((g) => g + 1), 800);
          },
        };
        try {
          coin = createCoin(canvasRef.current, opts);
        } catch {
          return; // no WebGL context after all, or too many live canvases: the still stays
        }
        coinRef.current = coin;
        onHandleRef.current?.(coin);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (coinRef.current) onHandleRef.current?.(null);
      coinRef.current = null;
      coin?.dispose();
      setReady(false);
    };
  }, [gen, reduced, sharedMode]);

  useEffect(() => {
    coinRef.current?.setState(state);
  }, [state]);

  useEffect(() => {
    coinRef.current?.setMark(mark);
  }, [mark]);

  // Options that can change on a live coin (no rebuild).
  useEffect(() => {
    coinRef.current?.setOptions({ size, float, diameter, turnPeriod, pointerTilt, pendingSilver });
  }, [size, float, diameter, turnPeriod, pointerTilt, pendingSilver]);

  useEffect(() => {
    if (!pointerTilt || reduced) return;
    const move = (e: PointerEvent) => coinRef.current?.setPointer((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
    const leave = () => coinRef.current?.setPointer(0, 0);
    window.addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("pointerleave", leave);
    return () => {
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
    };
  }, [pointerTilt, reduced]);

  const box = size ? { width: size, height: size } : undefined;
  const still = STILLS[mark] ?? STILLS.gate;
  const stillSrc = mark === "zec" && pendingSilver && state !== "confirmed" ? ZEC_PENDING_STILL : still.src;
  const live = !reduced && ready;
  return (
    <div
      className={cn("relative inline-block shrink-0", className)}
      style={box}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={stillSrc}
        alt=""
        draggable={false}
        className={cn(
          "pointer-events-none absolute inset-0 h-full w-full object-contain transition-opacity duration-150",
          still.scale,
          live && "opacity-0",
        )}
      />
      {reduced ? null : (
        <canvas
          key={`${gen}-${sharedMode ? "s" : "o"}`}
          ref={canvasRef}
          className={cn("absolute inset-0 h-full w-full transition-opacity duration-150", ready ? "opacity-100" : "opacity-0")}
        />
      )}
    </div>
  );
}
