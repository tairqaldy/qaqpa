"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Check, Loader2 } from "lucide-react";
import { motion, useReducedMotionConfig } from "motion/react";
import { formatKzt, formatKztApprox, formatZec } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { payKit } from "@/lib/i18n/flow/pay-kit";
import { cn } from "@/lib/utils";
import { useCoinUnit } from "./network";

/** Smallest auto-fit scale (flow spec §1.2): below this the amount would stop reading as the hero. */
const MIN_SCALE = 0.6;
const COPIED_MS = 1200;
const SHEEN_MS = 1200;

/** "0999" + 1 → "1000": adds one to a string of digits (no floats, any length). */
function incrementDigits(d: string): string {
  const out = d.split("");
  for (let i = out.length - 1; i >= 0; i--) {
    if (out[i] !== "9") {
      out[i] = String(Number(out[i]) + 1);
      return out.join("");
    }
    out[i] = "0";
  }
  return "1" + out.join("");
}

/**
 * "0.00641309" → "0.0064": a confirmed hero shows at most 4 decimals (§1.2), rounded half up on the exact
 * decimal string (no floats). An amount that would round to 0 keeps its exact digits.
 */
function fourDecimals(zec: string): string {
  const m = /^(\d+)(?:\.(\d+))?$/.exec(zec.trim());
  if (!m) return zec;
  const frac = (m[2] ?? "").slice(0, 8).padEnd(8, "0");
  let digits = m[1] + frac.slice(0, 4);
  if (frac[4] >= "5") digits = incrementDigits(digits);
  const int = digits.slice(0, -4).replace(/^0+(?=\d)/, "") || "0";
  const out = `${int}.${digits.slice(-4)}`;
  return /^0\.0000$/.test(out) && /[1-9]/.test(frac) ? zec : out;
}

/**
 * The big amount of a pay or result card (flow spec §1.4):
 *   label (text-label) · 8 · the amount line · 8 · the tenge line (text-small) + `footer` after " · ".
 * - The amount line is one button: a tap copies the raw `zec` string (no grouping, no unit) and the unit turns
 *   into a check for 1200 ms. No toast; "Copied" is announced politely.
 * - One line always: a ResizeObserver scales the line down to fit its box, never below 0.6.
 * - `exact` shows up to 8 decimals (an amount someone must send); otherwise at most 4 (a confirmed hero).
 * - `confirmed` turns the digits gold (the unit stays text-2). With `sheen`, one light sweep runs across the
 *   digits each time `confirmed` turns true (on mount included); never with reduced motion.
 * - `layoutId` lets the amount move between cards (the pass page's fold, §1.5).
 * Sans with tabular figures, never mono. The unit comes from the network: TAZ on testnet, ZEC on mainnet.
 */
export function AmountHero({
  zec,
  label,
  exact = false,
  confirmed = false,
  sheen = false,
  kzt,
  kztApprox = false,
  footer,
  layoutId,
  copyable = true,
  busy = false,
  renderDigits,
  className,
}: {
  zec: string;
  label: string;
  /** Up to 8 decimals, for an amount someone must send. Default: at most 4 (a confirmed hero). */
  exact?: boolean;
  /** Money confirmed for the viewer: gold digits (flow spec D3: at most one gold text per viewport). */
  confirmed?: boolean;
  /** One light sweep across the gold digits when `confirmed` turns true. */
  sheen?: boolean;
  /** Tenge: exact from a plan price ("2 000 ₸"), or with `kztApprox` "≈ 2 000 ₸" (hidden when the rate is missing). */
  kzt?: string | number | null;
  kztApprox?: boolean;
  /** Inline after the tenge, joined by " · " (period words, RateHold). */
  footer?: ReactNode;
  layoutId?: string;
  /** Receipts show the amount without the copy action. */
  copyable?: boolean;
  /** A new quote is on its way: a 14 px spinner right of the amount (the digits stay). */
  busy?: boolean;
  /** Draw the digits yourself, e.g. `(text) => <DigitRoll text={text} />` when a re-quote should roll. */
  renderDigits?: (text: string) => ReactNode;
  className?: string;
}) {
  const t = useT(payKit);
  const unit = useCoinUnit();
  const reduced = useReducedMotionConfig();
  const raw = zec.trim();
  const digits = formatZec(exact ? raw : fourDecimals(raw));

  // ---------- auto-fit: scale = clamp(box / natural width, 0.6, 1)
  const boxRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<HTMLElement | null>(null);
  const setLine = useCallback((el: HTMLElement | null) => {
    lineRef.current = el;
  }, []);
  const busyRef = useRef(busy);
  const [scale, setScale] = useState(1);
  const [tooWide, setTooWide] = useState(false);
  const fit = useCallback(() => {
    const box = boxRef.current;
    const line = lineRef.current;
    if (!box || !line) return;
    const current = Number.parseFloat(line.style.fontSize) || 1;
    // Measure the digits and the unit themselves, not the line: the line is capped at the box width, and
    // the copy button's 6 px padding is cancelled by its -6 px margins.
    const digitsEl = line.querySelector<HTMLElement>("[data-slot=amount-digits]");
    const unitEl = line.querySelector<HTMLElement>("[data-slot=amount-unit]");
    if (!digitsEl || !unitEl) return;
    const gap = Number.parseFloat(getComputedStyle(unitEl).marginLeft) || 0;
    const natural = (digitsEl.getBoundingClientRect().width + unitEl.getBoundingClientRect().width + gap) / current;
    // A busy spinner (14 px + 8 px gap) sits right of the amount.
    const room = box.clientWidth - (busyRef.current ? 22 : 0);
    if (!natural || room <= 0) return;
    const next = Math.min(1, Math.max(MIN_SCALE, Math.floor((room / natural) * 1000) / 1000));
    setScale((s) => (Math.abs(s - next) > 0.002 ? next : s));
    setTooWide(natural * MIN_SCALE > room + 0.5);
  }, []);
  useLayoutEffect(() => {
    busyRef.current = busy;
    fit();
  }, [fit, digits, unit, busy]);
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const ro = new ResizeObserver(() => fit());
    ro.observe(box);
    // Geist arrives after first paint on a cold load; measure again once it has.
    document.fonts?.ready.then(() => fit()).catch(() => {});
    return () => ro.disconnect();
  }, [fit]);

  // ---------- copy
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  async function copy() {
    try {
      await navigator.clipboard.writeText(raw);
      setFailed(false);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), COPIED_MS);
    } catch {
      setFailed(true);
    }
  }

  // ---------- sheen: one sweep each time `confirmed` turns true
  const sheenRef = useRef<HTMLSpanElement>(null);
  const play = confirmed && sheen && !reduced;
  useEffect(() => {
    const el = sheenRef.current;
    if (!play || !el || typeof el.animate !== "function") return;
    const run = el.animate(
      [
        { backgroundPosition: "100% 0", opacity: 1 },
        { backgroundPosition: "0% 0", opacity: 1 },
      ],
      { duration: SHEEN_MS, easing: "linear" },
    );
    return () => run.cancel();
  }, [play]);

  const tenge = kzt === undefined || kzt === null || kzt === "" ? null : kztApprox ? formatKztApprox(kzt) : formatKzt(kzt);
  const hasSub = Boolean(tenge) || Boolean(footer);

  const digitsNode = (
    <span
      className={cn("relative transition-opacity duration-(--dur-ui) ease-q", confirmed && "text-gold-ink", busy && "opacity-60")}
      data-slot="amount-digits"
    >
      {renderDigits ? renderDigits(digits) : digits}
      {confirmed && sheen && (
        <span
          ref={sheenRef}
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-clip-text text-transparent opacity-0 [--sheen:rgba(255,246,222,0.95)] light:[--sheen:#f4b728]"
          style={{
            backgroundImage: "linear-gradient(105deg, transparent 44%, var(--sheen) 50%, transparent 56%)",
            backgroundSize: "250% 100%",
            backgroundRepeat: "no-repeat",
            backgroundPosition: "100% 0",
          }}
        >
          {digits}
        </span>
      )}
    </span>
  );

  const unitNode = (
    <span className="amount-unit inline-grid" data-slot="amount-unit">
      <span
        aria-hidden={copied || undefined}
        className={cn("col-start-1 row-start-1 transition-opacity duration-(--dur-ui) ease-q", copied && "opacity-0")}
      >
        {unit}
      </span>
      <Check
        aria-hidden
        className={cn(
          "col-start-1 row-start-1 size-3.5 self-center text-ink opacity-0 transition-opacity duration-(--dur-ui) ease-q",
          copied && "opacity-100",
        )}
      />
    </span>
  );

  const lineClass = cn(
    "inline-flex max-w-full items-baseline text-left whitespace-nowrap",
    // Even at 0.6 it doesn't fit (a huge amount in a tiny box): the unit drops under the digits.
    tooWide && "flex-wrap",
  );
  // The button is named by its own content, so its name holds the visible text (axe label-content-name-mismatch:
  // an aria-label of "Copy amount 0.0198 TAZ" did not contain the visible "0.0198TAZ"). The words of
  // "Copy amount {amount} {unit}" around the amount are sr-only (in KK they come after it), and a no-break space
  // separates the digits from the unit. A template without both placeholders keeps the aria-label.
  const copyWords = t("amount.copy", { amount: "\uE000", unit: "\uE001" }).split(/\uE000\s*\uE001/);
  const named = copyWords.length === 2;
  const line = copyable ? (
    <button
      ref={setLine}
      type="button"
      onClick={copy}
      aria-label={named ? undefined : t("amount.copy", { amount: raw, unit })}
      style={{ fontSize: `${scale}em` }}
      // auto-fit can shrink the line below 44 px tall: the ::before keeps the touch target 44 px (§10)
      className={cn(
        lineClass,
        "relative -mx-1.5 rounded-chip px-1.5 transition-colors duration-(--dur-ui) ease-q hover:bg-glass-strong",
        "before:absolute before:inset-x-0 before:top-1/2 before:h-11 before:min-h-full before:-translate-y-1/2",
      )}
    >
      {named && copyWords[0].trim() && <span className="sr-only">{copyWords[0].trimEnd()} </span>}
      {digitsNode}
      {named && <span className="sr-only">{"\u00a0"}</span>}
      {unitNode}
      {named && copyWords[1].trim() && <span className="sr-only"> {copyWords[1].trimStart()}</span>}
    </button>
  ) : (
    <span ref={setLine} style={{ fontSize: `${scale}em` }} className={lineClass}>
      {digitsNode}
      <span className="amount-unit" data-slot="amount-unit">
        {unit}
      </span>
    </span>
  );

  const amountRow = (
    <div ref={boxRef} className="flex min-w-0 items-baseline gap-2 text-amount-xl" data-slot="amount-line" aria-busy={busy || undefined}>
      {line}
      {busy && (
        <Loader2 role="status" aria-label={t("amount.updating")} className="size-3.5 shrink-0 animate-spin text-ink-2" />
      )}
    </div>
  );

  return (
    <div data-slot="amount-hero" className={cn("grid min-w-0 gap-2", className)}>
      <span className="text-label">{label}</span>
      {layoutId ? (
        <motion.div layoutId={layoutId} transition={{ duration: 0.32, ease: [0.2, 0.8, 0.2, 1] }} className="min-w-0">
          {amountRow}
        </motion.div>
      ) : (
        amountRow
      )}
      {hasSub && (
        <p className="text-small tabular-nums">
          {tenge && <span className="whitespace-nowrap">{tenge}</span>}
          {tenge && footer ? <span aria-hidden>{" · "}</span> : null}
          {footer}
        </p>
      )}
      {copyable && (
        <span role="status" aria-live="polite" className={cn("text-small", failed ? "text-danger" : "sr-only")}>
          {failed ? t("amount.copyFailed") : copied ? t("amount.copied") : ""}
        </span>
      )}
    </div>
  );
}
