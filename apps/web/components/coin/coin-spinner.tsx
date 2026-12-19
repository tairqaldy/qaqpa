"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import "./coin-spinner.css";

export type CoinSpinnerState = "waiting" | "seen" | "confirmed";

const FRAMES = 36;

/**
 * Turns the coin to its next face-on frame before the gate opens on "confirmed",
 * and slows the turn while the payment is seen (brand/motion/css/README.md).
 */
function setCoinState(el: HTMLElement, state: CoinSpinnerState) {
  if (el.dataset.state === state) return;
  const turns = el
    .getAnimations({ subtree: true })
    .filter((a) => (a as CSSAnimation).animationName === "qcoin-frames");
  if (state === "confirmed") {
    const p = turns[0]?.effect?.getComputedTiming().progress;
    let k = p == null ? 0 : Math.floor(p * FRAMES);
    if (k === 0) k = FRAMES;
    const n = Math.max(1, FRAMES - k);
    const settle = k === FRAMES ? 0 : n * Math.min(50, 1100 / n);
    el.style.setProperty("--k", String(k));
    el.style.setProperty("--n", String(n));
    el.style.setProperty("--settle", `${Math.round(settle)}ms`);
  } else {
    turns.forEach((a) => a.updatePlaybackRate(state === "seen" ? 0.6 : 1));
  }
  el.dataset.state = state;
}

type Props = {
  state?: CoinSpinnerState;
  /** Coin diameter in px. 24, 48 and 96 are tuned; any size works. */
  size?: number;
  /** Visible status text under the coin. Leave out for a quiet coin (the label stays for screen readers). */
  labels?: Partial<Record<CoinSpinnerState, string>>;
  showLabel?: boolean;
  /** Inside a button or next to live text: no live region of its own. */
  decorative?: boolean;
  className?: string;
};

const DEFAULT_LABELS: Record<CoinSpinnerState, string> = {
  waiting: "Waiting for payment",
  seen: "Payment seen",
  confirmed: "You're in",
};

/** The chrome coin as a CSS sprite loader: cheap, works without WebGL and in Telegram's browser. */
export function CoinSpinner({ state = "waiting", size = 48, labels, showLabel = false, decorative = false, className }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const text = { ...DEFAULT_LABELS, ...labels };

  useEffect(() => {
    if (ref.current) setCoinState(ref.current, state);
  }, [state]);

  return (
    <div
      ref={ref}
      // data-state is set once here and then only by setCoinState, so the strips never restart.
      data-state="waiting"
      className={cn("qcoin", size > 48 && "qcoin--hd", size <= 32 && "qcoin--sm", !showLabel && "qcoin--quiet", className)}
      style={{ ["--coin-size" as string]: `${size}px` }}
      aria-hidden={decorative || undefined}
    >
      <div className="qcoin__art" aria-hidden="true">
        <i className="qcoin__strip qcoin__strip--turn" />
        <i className="qcoin__glow">
          <i className="qcoin__strip qcoin__strip--light" />
        </i>
        <i className="qcoin__strip qcoin__strip--open" />
      </div>
      {!decorative && (
        <p className="qcoin__label" role="status" aria-live="polite">
          <span data-for="waiting">{text.waiting}</span>
          <span data-for="seen">{text.seen}</span>
          <span data-for="confirmed">{text.confirmed}</span>
        </p>
      )}
    </div>
  );
}
