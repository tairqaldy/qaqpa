"use client";

import { useSyncExternalStore } from "react";

// prefers-reduced-motion, live (a user can switch it while the page is open). The server and the
// hydrating render read false, then the real value follows.
const RM = "(prefers-reduced-motion: reduce)";
function subscribeRM(cb: () => void) {
  const m = window.matchMedia(RM);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
}
export const usePrefersReducedMotion = () =>
  useSyncExternalStore(subscribeRM, () => window.matchMedia(RM).matches, () => false);

// The page theme (next-themes puts .light on <html>), live.
function subscribeTheme(cb: () => void) {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => mo.disconnect();
}
export const useLightPage = () =>
  useSyncExternalStore(subscribeTheme, () => document.documentElement.classList.contains("light"), () => false);
