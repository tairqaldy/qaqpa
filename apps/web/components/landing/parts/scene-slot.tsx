"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { CoinStage, stageStill, type StageHandle, type StageScene, type StillOrientation } from "@/components/coin/coin-stage";
import type { CoinMark } from "@/lib/coin/coin";
import { SCENE_META } from "@/lib/coin/scene-meta";
import { cn } from "@/lib/utils";

/**
 * Where a box is against the viewport (spec §1.4, §1.5). `near` turns true once the box comes within one
 * viewport of the screen (rootMargin 100%) and false again only when it is more than one and a half
 * viewports away (rootMargin 150%), so a stage never flickers on and off at one edge. `far` is true while
 * the box is more than one and a half viewports away. Both start false (server, first render).
 *   const { near, far } = useNearViewport(boxRef);
 *
 * A ref is read once, after the first render: its element must be rendered from the start. For an element
 * that appears later (conditional markup), pass the element itself from a callback ref instead:
 *   const [box, setBox] = useState<HTMLDivElement | null>(null);
 *   const { near } = useNearViewport(box);   …   <div ref={setBox} />
 */
export function useNearViewport(target: RefObject<Element | null> | Element | null): { near: boolean; far: boolean } {
  const [near, setNear] = useState(false);
  const [far, setFar] = useState(false);

  useEffect(() => {
    const el = target && "current" in target ? target.current : target;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const enter = new IntersectionObserver(
      (entries) => {
        if (entries[entries.length - 1]?.isIntersecting) setNear(true);
      },
      { rootMargin: "100% 0px" },
    );
    const leave = new IntersectionObserver(
      (entries) => {
        const e = entries[entries.length - 1];
        if (!e) return;
        setFar(!e.isIntersecting);
        if (!e.isIntersecting) setNear(false);
      },
      { rootMargin: "150% 0px" },
    );
    enter.observe(el);
    leave.observe(el);
    return () => {
      enter.disconnect();
      leave.disconnect();
    };
  }, [target]);
  return { near, far };
}

// WebGL2, checked once per page, and only when a slot first comes near (never on the server, never in render).
// Exported for parts that pick their own fallback when the stage can never go live (VaultPanel's crossfade).
let webgl2: boolean | undefined;
export function hasWebGL2(): boolean {
  if (webgl2 === undefined) {
    try {
      const gl = document.createElement("canvas").getContext("webgl2");
      webgl2 = !!gl;
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
      webgl2 = false;
    }
  }
  return webgl2;
}

// prefers-reduced-motion and the page theme (next-themes puts .light on <html>), live; the server and the
// hydrating render read false, then the real value follows.
const RM = "(prefers-reduced-motion: reduce)";
function subscribeRM(cb: () => void) {
  const m = window.matchMedia(RM);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
}
function subscribeTheme(cb: () => void) {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => mo.disconnect();
}
const useReducedMotionLive = () => useSyncExternalStore(subscribeRM, () => window.matchMedia(RM).matches, () => false);
const useLightPage = () => useSyncExternalStore(subscribeTheme, () => document.documentElement.classList.contains("light"), () => false);

/**
 * The state whose exported still this is, else null: `still` must equal stageStill(scene, state) for one of
 * the scene's states. Compared through stageStill, so the coin lab's file names live in one place.
 */
function exportedState(scene: StageScene, still: string): string | null {
  return SCENE_META[scene]?.states.find((s) => stageStill(scene, s) === still) ?? null;
}

const IMG = "pointer-events-none absolute inset-0 size-full object-contain";

type Props = {
  scene: StageScene;
  state?: string;
  progress?: number;
  mark?: CoinMark;
  /** Play the move into the first state on mount; pass false for form-gate and the vault. */
  intro?: boolean;
  /**
   * What shows when not live, and under the canvas while it loads. A scene's exported still
   * (stageStill(scene, state)) follows the box and the theme like CoinStage's: the portrait set for narrow
   * boxes, the -light set on a light page for scenes drawn in ink (vault). Any other path shows as given.
   */
  still: string;
  /** Accessible name; leave out when text beside it says the same. */
  label?: string;
  /** Must fix the box, e.g. "relative aspect-[16/10] w-full". */
  className: string;
  onHandle?: (h: StageHandle | null) => void;
};

/**
 * A landing coin scene that is live only near the viewport (spec §1.5): CoinStage mounts once the box is
 * within one viewport of the screen and unmounts when it is more than one and a half away; otherwise, under
 * reduced motion, or without WebGL2 it is a lazy still. So a page never holds more than the hero coin and
 * one scene. The wrapper is role="img" with the label, or aria-hidden without one.
 *
 * The still's theme is chosen in CSS (the `light:` variant), so the server HTML is already right and a
 * light page never fetches the dark still: a lazy image under display:none is not loaded.
 */
export function SceneSlot({ scene, state, progress, mark, intro, still, label, className, onHandle }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const { near } = useNearViewport(boxRef);
  const reduced = useReducedMotionLive();
  const light = useLightPage();
  const [orient, setOrient] = useState<StillOrientation>("land");
  const [gl2, setGl2] = useState<boolean | null>(null);

  // Which still fits the box (CoinStage frames boxes narrower than 0.85:1 as portrait).
  useEffect(() => {
    const el = boxRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      if (r.width && r.height) setOrient(r.width / r.height < 0.85 ? "port" : "land");
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // WebGL2 is probed the first time the box comes near: in the next frame, off the render and commit path.
  useEffect(() => {
    if (!near || reduced || gl2 !== null) return;
    const id = requestAnimationFrame(() => setGl2(hasWebGL2()));
    return () => cancelAnimationFrame(id);
  }, [near, gl2, reduced]);

  const live = near && !reduced && gl2 === true;
  const exported = exportedState(scene, still);
  const darkSrc = exported ? stageStill(scene, exported, orient, false) : still;
  const lightSrc = exported ? stageStill(scene, exported, orient, true) : still;
  const themed = lightSrc !== darkSrc;
  // The still of the current state: CoinStage picks it per box and theme (and the intro's first pose).
  const own = exported !== null && exported === (state ?? SCENE_META[scene]?.initial);

  return (
    <div
      ref={boxRef}
      className={cn("relative", className)}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      data-live={live ? "" : undefined}
    >
      {live ? (
        <CoinStage
          scene={scene}
          state={state}
          progress={progress}
          mark={mark}
          intro={intro}
          stillSrc={own ? undefined : light ? lightSrc : darkSrc}
          className="absolute inset-0"
          onHandle={onHandle}
        />
      ) : (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={darkSrc}
            alt=""
            loading="lazy"
            decoding="async"
            draggable={false}
            className={cn(IMG, themed && "light:hidden")}
          />
          {themed && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={lightSrc} alt="" loading="lazy" decoding="async" draggable={false} className={cn(IMG, "hidden light:block")} />
          )}
        </>
      )}
    </div>
  );
}
