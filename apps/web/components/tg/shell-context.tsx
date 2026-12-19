"use client";

// What the Mini App's root shares with its screen containers: navigation, the signed-in user, the clock, a
// refresh beat, the global auth-error switch, a small cache, and the registry of Telegram's bottom buttons.
//
// Why a registry: while one screen slides out and the next slides in, both are mounted. If each drove
// MainButton itself, the leaving screen's clean-up would hide the button the arriving one just showed.
// So screens only *declare* their buttons (useChrome) under their own key, and the root drives the real
// MainButton and SecondaryButton from the declaration of the screen on top (or of the open sheet).

import { createContext, useContext, useEffect, useRef } from "react";
import type { MainButtonSpec } from "@/lib/tg/bridge";
import type { NavState, TgScreen, TgSheet } from "@/lib/tg/nav";
import type { TgMeDTO } from "@/lib/tg/types";

export interface ChromeSpec {
  main: MainButtonSpec | null;
  secondary: MainButtonSpec | null;
}

export interface ShellValue {
  nav: NavState;
  push(screen: TgScreen): void;
  /** Swap the top screen (intro → home). */
  replace(screen: TgScreen): void;
  back(): void;
  openSheet(sheet: TgSheet): void;
  closeSheet(): void;
  /** Null only on the intro, which doesn't wait for it. */
  me: TgMeDTO | null;
  /** The clock for every date on screen (D9): fixed in mock mode. */
  now: number;
  /** Goes up when the Mini App comes back to the front (after paying in the browser): reload. */
  beat: number;
  /** A 401 from a read: switches the whole app to "open Qaqpa again". Returns true when it handled `e`. */
  fail(e: unknown): boolean;
  /** Last good data per screen, so going back shows it at once while it reloads. */
  cache: Map<string, unknown>;
  register(owner: string, spec: ChromeSpec | null): void;
}

export const ShellContext = createContext<ShellValue | null>(null);

export function useShell(): ShellValue {
  const v = useContext(ShellContext);
  if (!v) throw new Error("useShell outside the Mini App shell");
  return v;
}

function signature(b: MainButtonSpec | null): string {
  if (!b) return "-";
  return [b.text, b.visible !== false, b.enabled !== false, Boolean(b.progress), b.color ?? "", b.textColor ?? ""].join("|");
}

/**
 * Declares this screen's bottom buttons. `owner` is the screen's key (lib/tg/nav.ts screenKey). The latest
 * onClick is always the one called; a new declaration is sent only when text, state or colour change.
 */
export function useChrome(owner: string, spec: ChromeSpec) {
  const { register } = useShell();
  const latest = useRef(spec);
  useEffect(() => {
    latest.current = spec;
  });
  const sig = `${signature(spec.main)}#${signature(spec.secondary)}`;
  const hasMain = spec.main !== null;
  const hasSecondary = spec.secondary !== null;
  useEffect(() => {
    const s = latest.current;
    register(owner, {
      main: hasMain && s.main ? { ...s.main, onClick: () => latest.current.main?.onClick() } : null,
      secondary: hasSecondary && s.secondary ? { ...s.secondary, onClick: () => latest.current.secondary?.onClick() } : null,
    });
  }, [owner, sig, hasMain, hasSecondary, register]);
  useEffect(() => () => register(owner, null), [owner, register]);
}
