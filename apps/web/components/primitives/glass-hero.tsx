"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { useSpecular } from "./use-specular";

/*
 * Hero glass: the landing hero panel and the pay panel only (contract).
 *
 * Everyone gets .glass-hero (globals.css): blur + saturate, a curved specular band, a caustic and a
 * bevelled rim. On top of that, desktop Chromium gets real refraction: an SVG filter used as
 * `backdrop-filter: url(#id)` whose feDisplacementMap bends the backdrop near the panel's edge, like a
 * thick lens. The displacement map is drawn once per size on a half-resolution canvas (a rounded-rect
 * distance field: zero in the middle, strongest at the rim, pointing inward).
 *
 * Why so guarded (research/liquid-glass-web.md, kube.io "liquid glass css svg"): only Chromium applies an
 * SVG filter as a backdrop-filter; Safari and Firefox draw nothing, and @supports says yes anyway. So we
 * check navigator.userAgentData (Chromium only), a fine pointer (desktop; phones keep the cheaper blur),
 * and no reduced transparency or more contrast. Everything else keeps the plain .glass-hero.
 */

function canRefract(): boolean {
  if (typeof window === "undefined") return false;
  const uad = (navigator as Navigator & { userAgentData?: { brands?: { brand: string }[] } }).userAgentData;
  const chromium = Boolean(uad?.brands?.some((b) => /Chromium|Google Chrome|Microsoft Edge/.test(b.brand)));
  if (!chromium) return false;
  if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return false;
  if (matchMedia("(prefers-reduced-transparency: reduce)").matches) return false;
  if (matchMedia("(prefers-contrast: more)").matches) return false;
  return true;
}

/** Displacement map for a w×h rounded rectangle. R and G hold x and y offsets (128 = none). */
function buildMap(w: number, h: number, radius: number, bezel: number): string {
  const k = 0.5; // half resolution; feImage stretches it back
  const W = Math.max(4, Math.round(w * k));
  const H = Math.max(4, Math.round(h * k));
  const r = Math.min(radius * k, W / 2, H / 2);
  const b = Math.max(1, bezel * k);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  const img = ctx.createImageData(W, H);
  const d = img.data;
  const cx = W / 2;
  const cy = H / 2;
  const hx = cx - r;
  const hy = cy - r;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const px = x + 0.5 - cx;
      const py = y + 0.5 - cy;
      const qx = Math.abs(px) - hx;
      const qy = Math.abs(py) - hy;
      // signed distance to the rounded rect (negative inside)
      const ox = Math.max(qx, 0);
      const oy = Math.max(qy, 0);
      const sd = Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - r;
      const inside = -sd;
      let nx = 0;
      let ny = 0;
      let mag = 0;
      if (inside > 0 && inside < b) {
        if (qx > 0 && qy > 0) {
          const len = Math.hypot(qx, qy) || 1;
          nx = (qx / len) * Math.sign(px);
          ny = (qy / len) * Math.sign(py);
        } else if (qx > qy) nx = Math.sign(px);
        else ny = Math.sign(py);
        const t = 1 - inside / b;
        mag = t * t * (3 - 2 * t); // smoothstep: gentle inside, strongest at the rim
      }
      const i = (y * W + x) * 4;
      // sample from further inside (−normal): the rim shows the backdrop squeezed, like a thick lens
      d[i] = 128 - nx * mag * 127;
      d[i + 1] = 128 - ny * mag * 127;
      d[i + 2] = 128;
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL("image/png");
}

export function GlassHero({
  as: Tag = "div",
  className,
  style,
  children,
  refraction = true,
  specular = true,
  radius = 28,
  bezel = 26,
  strength = 1,
  ...rest
}: React.HTMLAttributes<HTMLElement> & {
  as?: "div" | "section" | "article" | "aside";
  /** Chromium-only lens edge; the plain .glass-hero shows everywhere else. */
  refraction?: boolean;
  /** Pointer-follow highlight (off on touch and with reduced motion). */
  specular?: boolean;
  /** Must match the element's border radius (28 = the contract's hero radius). */
  radius?: number;
  /** Width of the refracting rim in px. */
  bezel?: number;
  /** 0..2: how far the rim bends the backdrop. */
  strength?: number;
}) {
  const rawId = useId();
  const id = `qglass${rawId.replace(/[^a-zA-Z0-9]/g, "")}`;
  const elRef = useRef<HTMLElement | null>(null);
  const specRef = useSpecular<HTMLElement>();
  const [lens, setLens] = useState<{ w: number; h: number; map: string } | null>(null);
  const setRef = useCallback(
    (node: HTMLElement | null) => {
      elRef.current = node;
      const cleanup = specular ? specRef(node) : undefined;
      return () => {
        elRef.current = null;
        cleanup?.();
      };
    },
    [specular, specRef],
  );

  useEffect(() => {
    const el = elRef.current;
    if (!el || !refraction || !canRefract()) return;
    let raf = 0;
    let last = { w: 0, h: 0 };
    const rebuild = () => {
      raf = 0;
      const w = Math.round(el.offsetWidth);
      const h = Math.round(el.offsetHeight);
      if (w < 8 || h < 8 || (Math.abs(w - last.w) < 2 && Math.abs(h - last.h) < 2)) return;
      last = { w, h };
      const map = buildMap(w, h, radius, bezel);
      if (map) setLens({ w, h, map });
    };
    const ro = new ResizeObserver(() => {
      if (!raf) raf = requestAnimationFrame(rebuild);
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [refraction, radius, bezel]);

  const scale = Math.round(Math.min(bezel, 40) * 3 * Math.max(0, Math.min(2, strength)));
  const lensStyle: React.CSSProperties | undefined = lens
    ? { WebkitBackdropFilter: `url(#${id})`, backdropFilter: `url(#${id})` }
    : undefined;

  return (
    <Tag
      ref={setRef as never}
      data-refraction={lens ? "on" : "off"}
      className={cn("glass-hero relative", specular && "specular", className)}
      style={{ ...style, ...lensStyle }}
      {...rest}
    >
      {lens && (
        <svg aria-hidden width="0" height="0" className="pointer-events-none absolute" focusable="false">
          <filter id={id} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
            <feImage href={lens.map} x="0" y="0" width={lens.w} height={lens.h} preserveAspectRatio="none" result="map" />
            {/* frost first, then bend: the rim shows the backdrop pulled inward, the middle stays calm */}
            <feGaussianBlur in="SourceGraphic" stdDeviation="9" result="frost" />
            <feDisplacementMap in="frost" in2="map" scale={scale} xChannelSelector="R" yChannelSelector="G" result="bent" />
            <feColorMatrix in="bent" type="saturate" values="1.6" />
          </filter>
        </svg>
      )}
      {children}
    </Tag>
  );
}
