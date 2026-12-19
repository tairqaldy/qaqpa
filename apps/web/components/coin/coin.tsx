"use client";

import { useEffect, useRef, useState } from "react";
import type { CoinHandle, CoinMark, CoinOptions, CoinState } from "@/lib/coin/coin";
import { cn } from "@/lib/utils";

/** One place to switch the mark: "gate" (B-10, the CSS spinner matches it) or "q" (C-2). */
export const COIN_MARK: CoinMark = "gate";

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
  /** Accessible name; leave out when the coin is decoration next to text that says the same. */
  label?: string;
  className?: string;
  /** Receives the live coin (or null) for scroll-driven control: setDrive, setLayout, setPointer. */
  onHandle?: (coin: CoinHandle | null) => void;
};

/**
 * The live chrome coin (three.js, loaded on demand). Shows a still render until WebGL is
 * ready, and keeps the still when WebGL is missing. Many small coins share one WebGL context.
 */
export function Coin({ state = "waiting", size, mark = COIN_MARK, float, pointerTilt, turnPeriod, diameter, label, className, onHandle }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const coinRef = useRef<CoinHandle | null>(null);
  const [ready, setReady] = useState(false);
  // The first state goes in as an option; later changes go through setState (below).
  const initial = useRef({ state, mark, size, float, pointerTilt, turnPeriod, diameter });
  const onHandleRef = useRef(onHandle);
  onHandleRef.current = onHandle;

  useEffect(() => {
    let cancelled = false;
    let coin: CoinHandle | null = null;
    import("@/lib/coin/coin")
      .then(({ createCoin, hasWebGL }) => {
        if (cancelled || !canvasRef.current || !hasWebGL()) return;
        const o = initial.current;
        const opts: CoinOptions = {
          mark: o.mark,
          state: o.state,
          size: o.size,
          float: o.float,
          pointerTilt: o.pointerTilt,
          turnPeriod: o.turnPeriod,
          diameter: o.diameter,
          onReady: () => !cancelled && setReady(true),
        };
        try {
          coin = createCoin(canvasRef.current, opts);
        } catch {
          return; // no WebGL context after all: the still stays
        }
        coinRef.current = coin;
        onHandleRef.current?.(coin);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      onHandleRef.current?.(null);
      coinRef.current = null;
      coin?.dispose();
    };
  }, []);

  useEffect(() => {
    coinRef.current?.setState(state);
  }, [state]);

  useEffect(() => {
    coinRef.current?.setMark(mark);
  }, [mark]);

  useEffect(() => {
    if (!pointerTilt) return;
    const move = (e: PointerEvent) => coinRef.current?.setPointer((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
    const leave = () => coinRef.current?.setPointer(0, 0);
    window.addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("pointerleave", leave);
    return () => {
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
    };
  }, [pointerTilt]);

  const box = size ? { width: size, height: size } : undefined;
  return (
    <div
      className={cn("relative inline-block shrink-0", className)}
      style={box}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {/* The still is the same coin rendered in Blender, so the swap is invisible. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/coin/turn-00.png"
        alt=""
        draggable={false}
        className={cn(
          // The render fills 73% of its frame and the live coin 80% of the box: scale 1.095 lines them up.
          "pointer-events-none absolute inset-0 h-full w-full scale-[1.095] object-contain transition-opacity duration-300",
          ready && "opacity-0",
        )}
      />
      <canvas
        ref={canvasRef}
        className={cn("absolute inset-0 h-full w-full transition-opacity duration-300", ready ? "opacity-100" : "opacity-0")}
      />
    </div>
  );
}
