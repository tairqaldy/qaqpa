"use client";

// Delayed (flow spec §1.4, §7.1, R29, job F4): a skeleton that never flashes. `children` (the skeleton) shows
// only if `show` stays true for `delay` ms (200), and once shown it stays at least `minimum` ms (400), even if
// the answer comes sooner. While loading, the region carries aria-busy="true". Pass the loaded content as
// `ready`: it renders once `show` is false and the skeleton has had its minimum. Without `ready`, the region is
// empty when not loading and the caller renders the content beside it (use `useDelayed` to know when).

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

export const SKELETON_DELAY_MS = 200;
export const SKELETON_MINIMUM_MS = 400;

/**
 * True while the skeleton should be on screen: after `delay` ms of `show`, for at least `minimum` ms.
 * `onChange(visible, at)` runs when the skeleton appears or goes (`at` = performance.now()).
 */
export function useDelayed(
  show: boolean,
  delay = SKELETON_DELAY_MS,
  minimum = SKELETON_MINIMUM_MS,
  onChange?: (visible: boolean, at: number) => void,
): boolean {
  const [visible, setVisible] = useState(false);
  const shownAt = useRef(0);
  const report = useRef(onChange);
  useLayoutEffect(() => {
    report.current = onChange;
  });

  useEffect(() => {
    if (show && !visible) {
      const id = setTimeout(() => {
        shownAt.current = performance.now();
        setVisible(true);
        report.current?.(true, shownAt.current);
      }, delay);
      return () => clearTimeout(id);
    }
    if (!show && visible) {
      const rest = Math.max(0, minimum - (performance.now() - shownAt.current));
      const id = setTimeout(() => {
        setVisible(false);
        report.current?.(false, performance.now());
      }, rest);
      return () => clearTimeout(id);
    }
    return undefined;
  }, [show, visible, delay, minimum]);

  return visible;
}

export interface DelayedProps {
  /** Loading right now. */
  show: boolean;
  /** The skeleton. */
  children: ReactNode;
  /** The loaded content, shown once loading is over and the skeleton has had its minimum. */
  ready?: ReactNode;
  delay?: number;
  minimum?: number;
  /** The skeleton appeared (true) or went (false), at performance.now(). */
  onSkeletonChange?: (visible: boolean, at: number) => void;
  className?: string;
}

export function Delayed({
  show,
  children,
  ready,
  delay = SKELETON_DELAY_MS,
  minimum = SKELETON_MINIMUM_MS,
  onSkeletonChange,
  className,
}: DelayedProps) {
  const visible = useDelayed(show, delay, minimum, onSkeletonChange);
  const busy = show || visible;
  return (
    <div className={className} aria-busy={busy ? "true" : undefined} data-delayed={visible ? "skeleton" : busy ? "waiting" : "ready"}>
      {visible ? children : busy ? null : ready}
    </div>
  );
}
