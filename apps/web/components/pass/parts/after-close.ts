"use client";

// When a control that opens a Tray has to give way to a line (Delete my data after a 401, Renew after a paused plan's
// 409), the swap waits until the tray is gone. Swapping while it is open, or still leaving, would remove the element
// Radix returns focus to when the tray closes, and the keyboard would land on <body>. Once the swap happens the line
// takes focus if it was lost (focusIfLost).

import { useEffect, useState } from "react";

/** The tray leaves in 180 ms (§1.3 `tray`); Radix then returns focus to the trigger. This is well past both. */
export const SWAP_MS = 400;

/**
 * True while no tray is open and SWAP_MS has passed since the last one closed; true from the start when `open`
 * starts false. A caller swaps its trigger for its line only when this is true.
 */
export function useAfterClose(open: boolean): boolean {
  const [settled, setSettled] = useState(!open);
  const [prev, setPrev] = useState(open);
  if (prev !== open) {
    setPrev(open);
    setSettled(false);
  }
  useEffect(() => {
    if (open || settled) return;
    const id = setTimeout(() => setSettled(true), SWAP_MS);
    return () => clearTimeout(id);
  }, [open, settled]);
  return settled;
}

/** Focus `el` when the keyboard has nowhere to be (the element that had focus was just removed). */
export function focusIfLost(el: HTMLElement | null) {
  const a = document.activeElement;
  if (el && (!a || a === document.body)) el.focus({ preventScroll: true });
}
