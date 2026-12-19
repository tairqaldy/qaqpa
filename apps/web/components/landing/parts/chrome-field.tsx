"use client";

import "./chrome-field.css";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { MotionValue } from "motion/react";
import { usePrefersReducedMotion } from "@/components/coin/use-coin-env";
import { cn } from "@/lib/utils";
import { FIELD_FRAG, FIELD_VERT } from "./chrome-field-shader";
import { hasWebGL2, useNearViewport } from "./scene-slot";

/** Stills of the field, rendered from the shader itself (landscape 1920 x 1080, portrait 900 x 1600). */
export const FIELD_STILL = {
  land: "/landing/hero-wordmark/field-land.webp",
  port: "/landing/hero-wordmark/field-port.webp",
} as const;

export type FieldMode = "poster" | "live" | "still";

const DPR_CAP = 1.5;
/** Drawing-buffer pixels at most (about 1920 x 1350): a 4K screen renders at a lower scale, never more. */
const PIXEL_BUDGET = 2.6e6;
/** No pointer, scroll or intro for this long: the field drops to IDLE_FPS. */
const IDLE_MS = 2500;
const IDLE_FPS = 30;
/** No input for this long: the field holds its last frame until the next pointer move, scroll or tab switch (landing spec §1.6). */
const HOLD_MS = 6000;
const INTRO_S = 1.3;
/** The governor steps the resolution back up after this long of fast frames (doubling after each relapse). */
const GOV_UP_MS = 5000;
/** A field that failed while live stays on screen at most this long while its still loads. */
const HANDOVER_MAX_MS = 2500;

/** The still that fits a box: portrait below an aspect of 0.85. */
function stillFor(el: Element): string {
  const r = el.getBoundingClientRect();
  return r.width / Math.max(r.height, 1) < 0.85 ? FIELD_STILL.port : FIELD_STILL.land;
}

/** A phone or laptop that should not run a full-screen shader: few cores, little memory, or Save-Data on. */
function lowPower(): boolean {
  const n = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  if (n.connection?.saveData) return true;
  if ((n.hardwareConcurrency ?? 8) < 4) return true;
  if ((n.deviceMemory ?? 8) < 4) return true;
  return false;
}

type Props = {
  className?: string;
  /** 0..1: how far the hero has scrolled away. The field defocuses and dims with it. */
  progress?: MotionValue<number>;
  /** Override prefers-reduced-motion (true: the still only, no WebGL). */
  reducedMotion?: boolean;
};

/**
 * The liquid chrome field behind the wordmark hero: a full-bleed WebGL2 fragment shader of glossy black and
 * silver droplets (chrome-field-shader.ts). Decorative (aria-hidden), never the LCP element (a canvas).
 *
 * Budget (landing-spec §1.4, §1.6): it takes one of the page's two live WebGL contexts (claimContext from
 * lib/coin/coin, the same count the coins use), renders at a device pixel ratio of at most 1.5 and within a
 * pixel budget, drops to 30 fps after 2.5 s without input and holds its last frame after 6 s (any pointer
 * move, scroll or tab switch resumes it, with no jump: its clock only runs while it draws), stops while off
 * screen or in a hidden tab, and unmounts when the hero is more than one and a half viewports away. A frame-time governor lowers the
 * resolution, then falls back to the still if the device cannot keep up.
 *
 * Fallbacks: a CSS poster first (no JS, and while the shader warms up), then either the live shader or a
 * still rendered from it (reduced motion, no WebGL2, a low-power device, no free context, a lost context).
 * The still is drawn into a 2D canvas, not an <img>, so it can never become the page's LCP element. When the
 * field fails after it has been live, the still takes over with no fade, under the last live frame, which
 * stays until the still has drawn (the still is prefetched on idle once the field runs), so the background
 * never blanks.
 */
export function ChromeField({ className, progress, reducedMotion }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const { far } = useNearViewport(boxRef);
  const prefersReduced = usePrefersReducedMotion();
  const reduced = reducedMotion ?? prefersReduced;
  const [capable, setCapable] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  const [liveRan, setLiveRan] = useState(false);
  const [stillShown, setStillShown] = useState(false);

  // Probed once after mount, in the next frame (never on the server or in render).
  useEffect(() => {
    const id = requestAnimationFrame(() => setCapable(hasWebGL2() && !lowPower()));
    return () => cancelAnimationFrame(id);
  }, []);

  const mode: FieldMode = far || capable === null ? "poster" : !reduced && capable && !failed ? "live" : "still";
  // After a live run the failed canvas stays mounted (its last frame on top) until the still has drawn.
  const handover = mode === "still" && failed && liveRan && !stillShown;

  useEffect(() => {
    if (!handover) return;
    const id = window.setTimeout(() => setStillShown(true), HANDOVER_MAX_MS);
    return () => window.clearTimeout(id);
  }, [handover]);

  return (
    <div ref={boxRef} aria-hidden className={cn("cf-root", className)} data-field={mode}>
      <div className="cf-poster" />
      {mode === "still" && <FieldStill instant={failed && liveRan} onShown={() => setStillShown(true)} />}
      {(mode === "live" || handover) && <FieldLive progress={progress} onFail={() => setFailed(true)} onLive={() => setLiveRan(true)} />}
    </div>
  );
}

/**
 * The exported still, cover-fitted into a 2D canvas (landscape or portrait by the box). instant: no fade in
 * (it replaces a live field that was on screen).
 */
function FieldStill({ instant, onShown }: { instant?: boolean; onShown?: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [shown, setShown] = useState(false);
  const shownCb = useRef(onShown);
  useLayoutEffect(() => {
    shownCb.current = onShown;
  });

  useEffect(() => {
    const cv = ref.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !ctx) return;
    let img: HTMLImageElement | null = null;
    let cancelled = false;
    const pick = () => stillFor(cv);
    const draw = () => {
      if (!img) return;
      const r = cv.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, DPR_CAP);
      const w = Math.max(1, Math.round(r.width * dpr));
      const h = Math.max(1, Math.round(r.height * dpr));
      if (cv.width !== w || cv.height !== h) {
        cv.width = w;
        cv.height = h;
      }
      const s = Math.max(w / img.naturalWidth, h / img.naturalHeight);
      const dw = img.naturalWidth * s;
      const dh = img.naturalHeight * s;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
    };
    let src = "";
    const load = (next: string) => {
      src = next;
      const im = new Image();
      im.decoding = "async";
      im.onload = () => {
        if (cancelled || src !== next) return;
        img = im;
        draw();
        setShown(true);
        shownCb.current?.();
      };
      im.onerror = () => !cancelled && shownCb.current?.();
      im.src = next;
    };
    load(pick());
    const ro = new ResizeObserver(() => {
      const next = pick();
      if (next !== src) load(next);
      else draw();
    });
    ro.observe(cv);
    return () => {
      cancelled = true;
      ro.disconnect();
    };
  }, []);

  return <canvas ref={ref} className={cn("cf-layer", shown && "cf-in", instant && "cf-instant")} />;
}

/** The live shader. Claims a WebGL context first; any failure hands over to the still. */
function FieldLive({ progress, onFail, onLive }: { progress?: MotionValue<number>; onFail: () => void; onLive?: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [shown, setShown] = useState(false);
  const latest = useRef({ progress, onFail, onLive });
  useLayoutEffect(() => {
    latest.current = { progress, onFail, onLive };
  });

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let disposed = false;
    let release: (() => void) | null = null;
    let stop: (() => void) | null = null;
    let idle = 0;
    const ric = typeof window.requestIdleCallback === "function"; // Safari may have none
    const fail = () => {
      if (!disposed) latest.current.onFail();
    };
    // Once the field runs, fetch the still that would replace it (about 30 KB, on idle, low priority), so a
    // lost context later swaps to it at once.
    const prefetch = () => {
      const im = new Image();
      im.fetchPriority = "low";
      im.src = stillFor(canvas);
    };
    import("@/lib/coin/coin")
      .then(({ claimContext }) => {
        if (disposed) return;
        try {
          release = claimContext();
        } catch {
          fail(); // two live canvases already: the still
          return;
        }
        try {
          stop = runField(canvas, {
            progress: () => latest.current.progress?.get() ?? 0,
            onReady: () => {
              if (disposed) return;
              setShown(true);
              latest.current.onLive?.();
              idle = ric ? window.requestIdleCallback(prefetch, { timeout: 4000 }) : window.setTimeout(prefetch, 2000);
            },
            onFail: fail,
          });
        } catch (err) {
          if (process.env.NODE_ENV !== "production") console.warn("[chrome-field]", err);
          release();
          release = null;
          fail();
        }
      })
      .catch(fail);
    return () => {
      disposed = true;
      if (ric) window.cancelIdleCallback(idle);
      else window.clearTimeout(idle);
      stop?.();
      release?.();
    };
  }, []);

  return <canvas ref={ref} className={cn("cf-layer", shown && "cf-in")} />;
}

// ---------------------------------------------------------------- the WebGL loop (no React)

type RunOptions = { progress: () => number; onReady: () => void; onFail: () => void };

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type);
  if (!sh) throw new Error("createShader failed");
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(`shader: ${log}`);
  }
  return sh;
}

/** Starts the field on a canvas; returns stop(). Throws when WebGL2 or the shader is not available. */
function runField(canvas: HTMLCanvasElement, opts: RunOptions): () => void {
  const gl = canvas.getContext("webgl2", {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
    preserveDrawingBuffer: false,
  });
  if (!gl) throw new Error("no WebGL2");
  const vs = compile(gl, gl.VERTEX_SHADER, FIELD_VERT);
  const fs = compile(gl, gl.FRAGMENT_SHADER, FIELD_FRAG);
  const prog = gl.createProgram();
  if (!prog) throw new Error("createProgram failed");
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`link: ${gl.getProgramInfoLog(prog)}`);
  gl.useProgram(prog);
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const u = (name: string) => gl.getUniformLocation(prog, name);
  const U = {
    res: u("uRes"),
    time: u("uTime"),
    ptr: u("uPtr"),
    ptrOn: u("uPtrOn"),
    ripple: u("uRipple"),
    scroll: u("uScroll"),
    intro: u("uIntro"),
    density: u("uDensity"),
  };

  // ---- state
  const t0 = performance.now();
  let raf = 0;
  let running = false;
  let inView = true;
  let disposed = false;
  let halted = false; // the governor gave up: the last frame stays on the canvas until the owner unmounts
  let readySent = false;
  let lastDraw = 0;
  let lastActivity = t0;
  let lastProgress = -1;
  let introStart = -1;
  let clock = 0; // s, advances only while drawing
  let frozen: number | null = null; // dev: a fixed time for stills
  // Pointer, in q units (centre origin, units of the shorter side, y up). Rests top right.
  const ptr = { x: 0.5, y: 0.25, tx: 0.5, ty: 0.25, on: 0, ton: 0, ripple: 0, has: false };
  // Governor: scale applied to the capped DPR, a count of slow frames, and how long frames have been fast
  // (to step the scale back up; the wait doubles each time a step up is followed by a step down).
  let scale = 1;
  let slow = 0;
  let gapAvg = 16.7;
  let fastMs = 0;
  let upWait = GOV_UP_MS;
  let lastUp = -1e9;
  let cssW = 1;
  let cssH = 1;

  const restPtr = () => {
    const m = Math.min(cssW, cssH);
    return { x: (0.5 * cssW * 0.55) / m, y: (0.5 * cssH * 0.55) / m };
  };

  const size = () => {
    const r = canvas.getBoundingClientRect();
    cssW = Math.max(1, r.width);
    cssH = Math.max(1, r.height);
    let s = Math.min(window.devicePixelRatio || 1, DPR_CAP) * scale;
    const px = cssW * cssH * s * s;
    if (px > PIXEL_BUDGET) s *= Math.sqrt(PIXEL_BUDGET / px);
    const w = Math.max(1, Math.round(cssW * s));
    const h = Math.max(1, Math.round(cssH * s));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    if (!ptr.has) {
      const rp = restPtr();
      ptr.x = ptr.tx = rp.x;
      ptr.y = ptr.ty = rp.y;
    }
  };

  const draw = (now: number, dt: number) => {
    if (introStart < 0) introStart = now;
    const intro = Math.min(1, (now - introStart) / 1000 / INTRO_S);
    const introE = 1 - Math.pow(1 - intro, 3);
    // Pointer: critically damped follow, presence fades, ripple decays.
    const kp = 1 - Math.exp(-dt * 5);
    ptr.x += (ptr.tx - ptr.x) * kp;
    ptr.y += (ptr.ty - ptr.y) * kp;
    ptr.on += (ptr.ton - ptr.on) * (1 - Math.exp(-dt * 2.5));
    ptr.ripple *= Math.exp(-dt * 1.1);
    const p = Math.min(1, Math.max(0, opts.progress()));
    const aspect = cssW / cssH;
    // Droplets per unit of the shorter side at the focus depth: a dense bed of small beads, about 20 across a
    // desktop hero and 10 across a phone (the perspective makes them smaller toward the top).
    const density = aspect >= 1 ? 17 : 12;
    clock += dt;
    const t = frozen ?? clock;
    gl.uniform2f(U.res, canvas.width, canvas.height);
    gl.uniform1f(U.time, t);
    gl.uniform2f(U.ptr, ptr.x, ptr.y);
    gl.uniform1f(U.ptrOn, ptr.on);
    gl.uniform1f(U.ripple, Math.min(1, ptr.ripple));
    gl.uniform1f(U.scroll, p);
    gl.uniform1f(U.intro, frozen != null ? 1 : introE);
    gl.uniform1f(U.density, density);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!readySent) {
      readySent = true;
      opts.onReady();
    }
    return intro < 1;
  };

  const loop = (now: number) => {
    if (!running) return;
    raf = requestAnimationFrame(loop);
    const p = opts.progress();
    if (p !== lastProgress) {
      lastProgress = p;
      lastActivity = now;
    }
    const busy = now - lastActivity < IDLE_MS || ptr.ripple > 0.02 || introStart < 0 || now - introStart < INTRO_S * 1000;
    if (!busy && now - lastActivity > HOLD_MS) {
      // Idle: keep the last frame on the canvas and stop asking for frames.
      pause();
      return;
    }
    const gap = lastDraw ? now - lastDraw : 16.7;
    if (!busy && gap < 1000 / IDLE_FPS - 1.5) return;
    // Governor, only while drawing every frame (an idle 30 fps gap is not slowness; a gap after a pause is ignored).
    if (busy && lastDraw && gap < 250) {
      gapAvg = gapAvg * 0.92 + gap * 0.08;
      slow = gapAvg > 28 ? slow + 1 : Math.max(0, slow - 2);
      fastMs = gapAvg < 18 ? fastMs + gap : 0;
      if (slow > 50) {
        slow = 0;
        fastMs = 0;
        gapAvg = 16.7;
        if (now - lastUp < 10000) upWait = Math.min(60000, upWait * 2);
        if (scale > 0.5) {
          scale *= 0.75;
          size();
        } else {
          // Give up: keep this frame on screen and hand over to the still (the owner unmounts us after it).
          halted = true;
          pause();
          opts.onFail();
          return;
        }
      } else if (scale < 1 && fastMs > upWait) {
        fastMs = 0;
        lastUp = now;
        scale = Math.min(1, scale / 0.75);
        size();
      }
    }
    const dt = Math.min(0.1, gap / 1000);
    lastDraw = now;
    draw(now, dt);
  };

  const start = () => {
    if (running || disposed || halted || !inView || document.hidden) return;
    running = true;
    lastDraw = 0;
    raf = requestAnimationFrame(loop);
  };
  const pause = () => {
    running = false;
    cancelAnimationFrame(raf);
  };

  // ---- inputs
  const onMove = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    const m = Math.min(r.width, r.height) || 1;
    const x = (e.clientX - r.left - r.width / 2) / m;
    const y = -(e.clientY - r.top - r.height / 2) / m;
    if (ptr.has) ptr.ripple = Math.min(1, ptr.ripple + Math.min(0.25, Math.hypot(x - ptr.tx, y - ptr.ty) * 1.6));
    ptr.has = true;
    ptr.tx = x;
    ptr.ty = y;
    ptr.ton = e.pointerType === "touch" ? 0.6 : 1;
    resume();
  };
  /** Any input: count it as activity and draw again if the field was holding its frame. */
  const resume = () => {
    lastActivity = performance.now();
    start();
  };
  const onLeave = () => {
    ptr.ton = 0;
    const rp = restPtr();
    ptr.tx = rp.x;
    ptr.ty = rp.y;
    ptr.has = false;
  };
  const onVis = () => (document.hidden ? pause() : resume());
  const onLost = (e: Event) => {
    e.preventDefault();
    stop();
    opts.onFail();
  };
  window.addEventListener("pointermove", onMove, { passive: true });
  window.addEventListener("scroll", resume, { passive: true });
  document.documentElement.addEventListener("pointerleave", onLeave);
  document.addEventListener("visibilitychange", onVis);
  canvas.addEventListener("webglcontextlost", onLost);
  const io = new IntersectionObserver((entries) => {
    inView = entries[entries.length - 1]?.isIntersecting ?? true;
    if (inView) start();
    else pause();
  });
  io.observe(canvas);
  const ro = new ResizeObserver(() => {
    if (halted) return;
    size();
    if (!running && !disposed) draw(performance.now(), 0);
  });
  ro.observe(canvas);

  // Dev only: a fixed frame for exporting the stills (see the preview page).
  const w = window as Window & { __chromeField?: unknown };
  if (process.env.NODE_ENV !== "production") {
    w.__chromeField = {
      freeze: (t: number | null) => {
        frozen = t;
      },
      snapshot: (type = "image/webp", quality = 0.82) => {
        draw(performance.now(), 0);
        return canvas.toDataURL(type, quality);
      },
    };
  }

  size();
  start();

  function stop() {
    if (disposed) return;
    disposed = true;
    pause();
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("scroll", resume);
    document.documentElement.removeEventListener("pointerleave", onLeave);
    document.removeEventListener("visibilitychange", onVis);
    canvas.removeEventListener("webglcontextlost", onLost);
    io.disconnect();
    ro.disconnect();
    if (w.__chromeField) delete w.__chromeField;
    if (gl && !gl.isContextLost()) {
      gl.deleteVertexArray(vao);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    }
  }
  return stop;
}
