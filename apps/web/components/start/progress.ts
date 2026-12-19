"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Tutorial progress, kept in this browser (localStorage) so a reload or a trip to the checkout resumes.
 * It never holds the wallet address: the address check runs in memory and only "it was valid" is kept.
 * The practice pass token is kept so the page can show that pass again instead of making a new one
 * (the token is the pass link, the same thing a bookmark would keep).
 */
export interface StartProgress {
  v: 1;
  /** Ticked "I have a testnet wallet". */
  wallet: boolean;
  /** A pasted address passed the in-browser check (it also counts as having a wallet). */
  addressOk: boolean;
  /** Ticked "My wallet shows test coins". */
  coins: boolean;
  /** The practice pass made from this page, if any. */
  pass: { token: string; number?: number } | null;
  /** The practice pass was seen paid (active, grace or expired) at least once. */
  paid: boolean;
}

export type StepId = 1 | 2 | 3;

const KEY = "qaqpa.start.v1";
const EVENT = "qaqpa:start-progress";
export const EMPTY: StartProgress = { v: 1, wallet: false, addressOk: false, coins: false, pass: null, paid: false };

let cacheRaw: string | null | undefined;
let cacheValue: StartProgress = EMPTY;

function read(): StartProgress {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return cacheValue;
  }
  if (raw === cacheRaw) return cacheValue;
  cacheRaw = raw;
  try {
    const p = raw ? (JSON.parse(raw) as Partial<StartProgress>) : null;
    cacheValue =
      p && p.v === 1
        ? {
            v: 1,
            wallet: !!p.wallet,
            addressOk: !!p.addressOk,
            coins: !!p.coins,
            pass: p.pass && typeof p.pass.token === "string" ? { token: p.pass.token, number: p.pass.number } : null,
            paid: !!p.paid,
          }
        : EMPTY;
  } catch {
    cacheValue = EMPTY;
  }
  return cacheValue;
}

function subscribe(cb: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY || e.key === null) cb();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(EVENT, cb);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(EVENT, cb);
  };
}

function write(next: StartProgress | null) {
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch {
    // Private mode or storage full: progress just won't survive a reload.
    cacheRaw = undefined;
    cacheValue = next ?? EMPTY;
  }
  window.dispatchEvent(new Event(EVENT));
}

/** [progress, update, reset, hydrated]. Server render and the first client render use EMPTY. */
export function useStartProgress() {
  const progress = useSyncExternalStore(subscribe, read, () => EMPTY);
  const hydrated = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
  const update = useCallback((patch: Partial<StartProgress> | ((p: StartProgress) => Partial<StartProgress>)) => {
    const cur = read();
    const delta = typeof patch === "function" ? patch(cur) : patch;
    write({ ...cur, ...delta, v: 1 });
  }, []);
  const reset = useCallback(() => write(null), []);
  return { progress, update, reset, hydrated };
}

/** Progress as stored right now (for work that runs right after an update, before React re-renders). */
export function readProgress(): StartProgress {
  return read();
}

function noopSubscribe() {
  return () => {};
}

/** A paid practice pass means the reader had a wallet and coins, ticked or not. */
export function stepsDone(p: StartProgress): Record<StepId, boolean> {
  return { 1: p.wallet || p.addressOk || p.paid, 2: p.coins || p.paid, 3: p.paid };
}

/** The first step not done yet, or 4 when all three are. */
export function currentStep(p: StartProgress): StepId | 4 {
  const d = stepsDone(p);
  return !d[1] ? 1 : !d[2] ? 2 : !d[3] ? 3 : 4;
}

/* Media queries, hydration-safe: the server and the first client render both say "no", then the real
   answer applies. motion's useReducedMotion reads it during the first render, which makes the server
   HTML and the client tree differ. */
function useMatchMedia(query: string): boolean {
  const subscribe = useCallback(
    (cb: () => void) => {
      const m = window.matchMedia(query);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

export function useReducedMotionSafe(): boolean {
  return useMatchMedia("(prefers-reduced-motion: reduce)");
}

/** Two columns side by side (Tailwind md). */
export function useWide(): boolean {
  return useMatchMedia("(min-width: 768px)");
}
