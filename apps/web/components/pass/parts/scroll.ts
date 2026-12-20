// Window scrolling for the pass page's moment (pass-screen.tsx "in view", youre-in.tsx focus).
//
// Not the browser's smooth scrolling: Motion measures `height: auto` animations (the Collapse blocks, the pay card's
// fold) in a frame of their own and then puts scrollY back with an instant window.scrollTo, which cancels a native
// smooth scroll started around the same frame. A scroll that Motion drives frame by frame survives that: the value it
// puts back is the one this animation has just set.

import { animate } from "motion/react";

const EASE = [0.2, 0.8, 0.2, 1] as const;
/** Long enough to read as a move, short enough to land before the You're in button rises (520 ms). */
const SCROLL_S = 0.45;

/** The bottom edge of the sticky site header in the viewport (0 without one). */
export function headerBottom(): number {
  return document.querySelector("header")?.getBoundingClientRect().bottom ?? 0;
}

/** Scroll the window so `top` (viewport px) sits under the header. Returns a stop function. */
export function scrollUnderHeader(top: number, reduced: boolean): () => void {
  const from = window.scrollY;
  const to = Math.max(0, Math.round(from + top - headerBottom()));
  if (to === from) return () => {};
  if (reduced) {
    window.scrollTo(0, to);
    return () => {};
  }
  const controls = animate(from, to, { duration: SCROLL_S, ease: EASE, onUpdate: (y) => window.scrollTo(0, y) });
  // A wheel, touch or key from the reader wins over the move.
  const stop = () => controls.stop();
  const opts = { passive: true, once: true } as const;
  window.addEventListener("wheel", stop, opts);
  window.addEventListener("touchstart", stop, opts);
  window.addEventListener("keydown", stop, opts);
  void controls.finished.then(() => {
    window.removeEventListener("wheel", stop);
    window.removeEventListener("touchstart", stop);
    window.removeEventListener("keydown", stop);
  });
  return stop;
}
