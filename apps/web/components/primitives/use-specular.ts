"use client";

import { useCallback } from "react";

/**
 * Pointer-follow specular highlight for a card. Put the `specular` class on the element and pass the
 * returned ref: `<div ref={useSpecular()} className="glass specular">`. The hook writes --mx / --my
 * (once per frame) and data-specular="on|off"; globals.css draws the light in ::after.
 * Off with reduced motion and on touch screens (no hover), so it costs nothing there.
 */
export function useSpecular<T extends HTMLElement = HTMLDivElement>() {
  return useCallback((el: T | null) => {
    if (!el || typeof window === "undefined") return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || !matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    let raf = 0;
    let x = 0;
    let y = 0;
    const paint = () => {
      raf = 0;
      el.style.setProperty("--mx", `${x}px`);
      el.style.setProperty("--my", `${y}px`);
    };
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      x = e.clientX - r.left;
      y = e.clientY - r.top;
      if (!raf) raf = requestAnimationFrame(paint);
      if (el.dataset.specular !== "on") el.dataset.specular = "on";
    };
    const leave = () => {
      el.dataset.specular = "off";
    };
    el.addEventListener("pointermove", move, { passive: true });
    el.addEventListener("pointerleave", leave, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
    };
  }, []);
}
