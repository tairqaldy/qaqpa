"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { CoinMark } from "@/lib/coin/coin";
import type { StageAnchors, StageHandle, StageScene } from "@/lib/coin/stage";
import { cn } from "@/lib/utils";

export type { StageAnchors, StageHandle, StageScene } from "@/lib/coin/stage";

/** The exported still of a scene in a state (public/coin/stage/), rendered by the same code. */
export function stageStill(scene: StageScene, state?: string) {
  return `/coin/stage/${scene}${state ? `-${state}` : ""}.webp`;
}

type Props = {
  scene: StageScene;
  /** The scene's state (see sceneInfo); changes play the move into the new state. */
  state?: string;
  /** 0..1 for progress-driven scenes: edge-roll (confirmations), form-gate (scroll). */
  progress?: number;
  /** rain-stack: coins in the pile; counter: the figure; edge-roll: number of ticks. */
  value?: number;
  mark?: CoinMark;
  /** orbit: the coin brought to the front (or null). */
  focus?: number | null;
  /** slide: the two DOM anchors in CSS px from the canvas's top-left. */
  anchors?: StageAnchors | null;
  /** Render the settled pose once, no motion. */
  still?: boolean;
  /** Override prefers-reduced-motion (the lab's toggle). */
  reducedMotion?: boolean;
  /** Play the move into the first state on mount (default true). */
  intro?: boolean;
  /** Pick the coin under the pointer (orbit) and report it through onFocus. */
  hover?: boolean;
  /** Accessible name; leave out when the scene is decoration next to text that says the same. */
  label?: string;
  /** Still image shown until WebGL is ready and kept when it is missing; null for none. */
  stillSrc?: string | null;
  className?: string;
  onHandle?: (h: StageHandle | null) => void;
  onFocus?: (i: number | null) => void;
  onClick?: () => void;
};

/**
 * A coin move or multi-coin scene (three.js, loaded on demand), one WebGL canvas per instance; a page
 * may run at most two live canvases (stage.js MAX_LIVE), past that the still stays. Size it with className.
 */
export function CoinStage({
  scene,
  state,
  progress,
  value,
  mark,
  focus,
  anchors,
  still,
  reducedMotion,
  intro,
  hover,
  label,
  stillSrc,
  className,
  onHandle,
  onFocus,
  onClick,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const handleRef = useRef<StageHandle | null>(null);
  const [ready, setReady] = useState(false);
  const initial = useRef({ scene, state, progress, value, mark, anchors, still, reducedMotion, intro });
  const cb = useRef({ onHandle, onFocus });
  cb.current = { onHandle, onFocus };

  useEffect(() => {
    let cancelled = false;
    let h: StageHandle | null = null;
    Promise.all([import("@/lib/coin/stage"), import("@/lib/coin/coin")])
      .then(([{ createStage }, { hasWebGL }]) => {
        if (cancelled || !canvasRef.current || !hasWebGL()) return;
        const o = initial.current;
        try {
          h = createStage(canvasRef.current, {
            scene: o.scene,
            state: o.state,
            progress: o.progress,
            value: o.value,
            mark: o.mark,
            anchors: o.anchors,
            still: o.still,
            intro: o.intro,
            reducedMotion: o.reducedMotion,
            onReady: () => !cancelled && setReady(true),
            onFocus: (i) => cb.current.onFocus?.(i),
          });
        } catch {
          return; // no WebGL context, or too many live stages: the still stays
        }
        handleRef.current = h;
        cb.current.onHandle?.(h);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      cb.current.onHandle?.(null);
      handleRef.current = null;
      h?.dispose();
    };
  }, []);

  useEffect(() => {
    if (state) handleRef.current?.setState(state);
  }, [state]);
  useEffect(() => {
    if (progress != null) handleRef.current?.setProgress(progress);
  }, [progress]);
  useEffect(() => {
    if (value != null) handleRef.current?.setValue(value);
  }, [value]);
  useEffect(() => {
    if (mark) handleRef.current?.setMark(mark);
  }, [mark]);
  useEffect(() => {
    if (focus !== undefined) handleRef.current?.setFocus(focus);
  }, [focus]);
  useEffect(() => {
    if (anchors !== undefined) handleRef.current?.setAnchors(anchors);
  }, [anchors]);
  useEffect(() => {
    if (reducedMotion !== undefined) handleRef.current?.setReducedMotion(reducedMotion);
  }, [reducedMotion]);

  const pick = (e: ReactPointerEvent<HTMLDivElement>) => {
    const h = handleRef.current;
    if (!hover || !h || !canvasRef.current) return;
    const r = canvasRef.current.getBoundingClientRect();
    h.setFocus(h.pick(e.clientX - r.left, e.clientY - r.top));
  };

  const src = stillSrc === undefined ? stageStill(scene, state) : stillSrc;
  return (
    <div
      className={cn("relative", onClick && "cursor-pointer", className)}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      onPointerMove={hover ? pick : undefined}
      onPointerLeave={hover ? () => handleRef.current?.setFocus(null) : undefined}
      onClick={onClick}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          draggable={false}
          className={cn(
            "pointer-events-none absolute inset-0 h-full w-full object-contain transition-opacity duration-300",
            ready && "opacity-0",
          )}
        />
      ) : null}
      <canvas
        ref={canvasRef}
        className={cn("absolute inset-0 h-full w-full transition-opacity duration-300", ready ? "opacity-100" : "opacity-0")}
      />
    </div>
  );
}
