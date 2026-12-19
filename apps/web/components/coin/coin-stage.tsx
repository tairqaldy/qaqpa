"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CoinMark } from "@/lib/coin/coin";
import { SCENE_META, introFrom } from "@/lib/coin/scene-meta";
import type { StageAnchors, StageHandle, StageScene } from "@/lib/coin/stage";
import { cn } from "@/lib/utils";
import { useLightPage, usePrefersReducedMotion } from "./use-coin-env";

export type { StageAnchors, StageHandle, StageScene } from "@/lib/coin/stage";

/** Landscape stills are 1920x1200, portrait ones (boxes narrower than 0.85:1) 780x1040, both 2x. */
export type StillOrientation = "land" | "port";

/**
 * The exported still of a scene in a state (public/coin/stage/), rendered by the same code:
 * `<scene>-<state>[-p][-light].webp`. Scenes that draw in the ink colour (SCENE_META.ink) have a light-page set.
 */
export function stageStill(scene: StageScene, state?: string, orient: StillOrientation = "land", light = false) {
  const s = state ?? SCENE_META[scene]?.initial;
  const l = light && SCENE_META[scene]?.ink ? "-light" : "";
  return `/coin/stage/${scene}${s ? `-${s}` : ""}${orient === "port" ? "-p" : ""}${l}.webp`;
}

/** How long the canvas and the still crossfade; the move holds its first pose a little longer. */
const FADE_MS = 150;
const INTRO_DELAY_MS = 170;

type Props = {
  scene: StageScene;
  /** The scene's state (see sceneInfo); changes play the move into the new state. */
  state?: string;
  /** 0..1 for progress-driven scenes: edge-roll (confirmations). */
  progress?: number;
  /** rain-stack: coins in the pile; edge-roll: number of ticks. */
  value?: number;
  mark?: CoinMark;
  /** slide: the two DOM anchors in CSS px from the canvas's top-left. */
  anchors?: StageAnchors | null;
  /** Render the settled pose once, no motion. */
  still?: boolean;
  /** Override prefers-reduced-motion (the lab's toggle). */
  reducedMotion?: boolean;
  /** Play the move into the first state on mount (default true). */
  intro?: boolean;
  /** Accessible name; leave out when the scene is decoration next to text that says the same. */
  label?: string;
  /** Still image shown until WebGL is ready and kept when it is missing; null for none. Default: the exported still. */
  stillSrc?: string | null;
  /** Measure GPU time and frame gaps (the lab). */
  profile?: boolean;
  className?: string;
  onHandle?: (h: StageHandle | null) => void;
  onClick?: () => void;
};

/**
 * A coin move or multi-coin scene (three.js, loaded on demand), one WebGL canvas per instance. A page runs at
 * most two live WebGL canvases (coin.js MAX_CONTEXTS, live Coins included); past that the still stays. Size it
 * with className.
 *
 * While it loads it shows the still of the pose the intro starts from (so nothing flashes the end of the move
 * first); the canvas fades in on its first compiled frame and the move starts once the fade is done. Under
 * prefers-reduced-motion it is a plain image of the final pose (no three.js, no WebGL), except for scenes whose
 * pose follows a number (edge-roll, rain-stack), which keep a still WebGL stage. A lost WebGL context shows the
 * still again and rebuilds the stage on a fresh canvas (twice at most).
 */
export function CoinStage({
  scene,
  state,
  progress,
  value,
  mark,
  anchors,
  still,
  reducedMotion,
  intro,
  label,
  stillSrc,
  profile,
  className,
  onHandle,
  onClick,
}: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const handleRef = useRef<StageHandle | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [gen, setGen] = useState(0);
  const [orient, setOrient] = useState<StillOrientation | null>(null);
  const prefersReduced = usePrefersReducedMotion();
  const light = useLightPage();
  const reduced = reducedMotion ?? prefersReduced;
  const meta = SCENE_META[scene];
  // The exported stills show the scene's default coin; with another mark there is no still to fall back on.
  const hasStill = stillSrc !== undefined ? stillSrc !== null : !mark || mark === meta?.mark;
  const staticOnly = reduced && hasStill && !meta?.live;
  // Scenes whose pose follows a number (edge-roll, rain-stack) were exported at the scene's initial numbers:
  // with other numbers the still would crossfade into a coin somewhere else, so they show no still while
  // loading (only when WebGL fails, as better than nothing).
  const numbersMatch =
    !meta?.live ||
    ((value == null || value === meta.value?.initial) &&
      (progress == null || Math.abs(progress - (meta.progress?.initial ?? 0)) < 1e-3));

  // The newest props, read when the stage is built (it loads asynchronously; a change made meanwhile must not be lost).
  const latest = useRef({ state, progress, value, mark, anchors, reducedMotion: reduced, intro, still, profile });
  const cb = useRef({ onHandle });
  useLayoutEffect(() => {
    latest.current = { state, progress, value, mark, anchors, reducedMotion: reduced, intro, still, profile };
    cb.current = { onHandle };
  });

  // Which still fits the box (the scene frames portrait boxes differently).
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const fit = () => {
      const r = el.getBoundingClientRect();
      if (r.width && r.height) setOrient(r.width / r.height < 0.85 ? "port" : "land");
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (staticOnly) return;
    let cancelled = false;
    let h: StageHandle | null = null;
    Promise.all([import("@/lib/coin/stage"), import("@/lib/coin/coin")])
      .then(([{ createStage }, { hasWebGL }]) => {
        if (cancelled || !canvasRef.current) return;
        if (!hasWebGL()) return setFailed(true);
        const o = latest.current;
        try {
          h = createStage(canvasRef.current, {
            scene,
            state: o.state,
            progress: o.progress,
            value: o.value,
            mark: o.mark,
            anchors: o.anchors,
            still: o.still,
            intro: o.intro,
            introDelay: INTRO_DELAY_MS,
            reducedMotion: o.reducedMotion,
            profile: o.profile,
            onReady: () => !cancelled && setReady(true),
            onLost: () => {
              if (cancelled) return;
              setReady(false);
              cb.current.onHandle?.(null);
              handleRef.current = null;
              h?.dispose();
              h = null;
              // A fresh canvas gets a fresh context; give up after two tries and keep the still.
              if (gen < 2) setTimeout(() => !cancelled && setGen((g) => g + 1), 800);
              else setFailed(true);
            },
          });
        } catch {
          return setFailed(true); // no WebGL context, or too many live canvases: the still stays
        }
        handleRef.current = h;
        cb.current.onHandle?.(h);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      if (handleRef.current) cb.current.onHandle?.(null);
      handleRef.current = null;
      h?.dispose();
      setReady(false);
      setFailed(false);
    };
    // scene, still and gen rebuild the stage; everything else goes through the setters below.
  }, [scene, still, staticOnly, gen]);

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
    if (anchors !== undefined) handleRef.current?.setAnchors(anchors);
  }, [anchors]);
  useEffect(() => {
    handleRef.current?.setReducedMotion(reduced);
  }, [reduced]);

  // The still: the intro's first pose while loading; the final pose under reduced motion or without WebGL.
  const settledStill = staticOnly || failed || intro === false || still;
  const stillState = settledStill ? state : introFrom(scene, state);
  const src =
    stillSrc === undefined ? (orient && hasStill && (numbersMatch || failed) ? stageStill(scene, stillState, orient, light) : null) : stillSrc;
  const showCanvas = !staticOnly && !failed;
  // A soft top edge (rain-stack: coins fall in from above the frame).
  const fade = meta?.fadeTop ? `linear-gradient(to bottom, transparent 0, #000 ${Math.round(meta.fadeTop * 100)}%)` : undefined;
  return (
    <div
      ref={boxRef}
      className={cn("relative", onClick && "cursor-pointer", className)}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      onClick={onClick}
    >
      {src ? <StillImage src={src} hidden={showCanvas && ready} /> : null}
      {showCanvas ? (
        <canvas
          key={gen}
          ref={canvasRef}
          className="absolute inset-0 h-full w-full transition-opacity ease-out"
          style={{ opacity: ready ? 1 : 0, transitionDuration: `${FADE_MS}ms`, maskImage: fade, WebkitMaskImage: fade }}
        />
      ) : null}
    </div>
  );
}

/**
 * The still, crossfading when it changes (reduced motion: state changes are crossfades, not moves). Two
 * image slots take turns: the new still loads into the hidden one, then the two swap opacity together, so
 * transparent stills never show both coins and nothing remounts (no blank frame).
 */
function StillImage({ src, hidden }: { src: string; hidden: boolean }) {
  const [slots, setSlots] = useState<[string, string | null]>([src, null]);
  const [active, setActive] = useState(0);
  const [prev, setPrev] = useState({ src, hidden });
  // Adjust to a new src while rendering (React's pattern for state that follows a prop).
  if (prev.src !== src || prev.hidden !== hidden) {
    setPrev({ src, hidden });
    if (slots[active] !== src) {
      const other = active === 0 ? 1 : 0;
      // Behind the live canvas, or just as it goes away (it showed this pose), there is nothing to crossfade.
      if (hidden || prev.hidden) setSlots(active === 0 ? [src, slots[1]] : [slots[0], src]);
      else if (slots[other] === src) setActive(other);
      else setSlots(other === 0 ? [src, slots[1]] : [slots[0], src]);
    }
  }
  const loaded = (i: number) => {
    if (i !== active && slots[i] === src) requestAnimationFrame(() => setActive(i));
  };
  const cls = "pointer-events-none absolute inset-0 h-full w-full object-contain transition-opacity ease-out";
  return (
    <>
      {slots.map((s, i) =>
        s ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={i}
            src={s}
            alt=""
            draggable={false}
            className={cls}
            style={{ opacity: !hidden && i === active ? 1 : 0, transitionDuration: `${FADE_MS}ms` }}
            onLoad={() => loaded(i)}
          />
        ) : null,
      )}
    </>
  );
}
