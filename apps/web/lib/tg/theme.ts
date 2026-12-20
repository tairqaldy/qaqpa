// Telegram's scheme, our brand (.loop/web/miniapp-spec.md §2.2, §2.3).
// The scheme (dark or light) comes from WebApp.colorScheme. Telegram's own theme colours are not used for
// surfaces, text, links or buttons: we paint Telegram's chrome (header, background, bottom bar, MainButton)
// to match the Qaqpa black/white instead. The <html> class is set directly, never through next-themes, so the
// web's stored theme stays untouched and preview frames don't sync each other through localStorage.

import { supports, type TgInsets, type TgScheme, type TgWebApp } from "./bridge";

/** The page colour of each scheme (globals.css --bg) and the MainButton of each (§2.3). */
export const TG_CHROME: Record<TgScheme, { bg: string; button: string; buttonText: string }> = {
  dark: { bg: "#0a0a0a", button: "#f5f5f4", buttonText: "#0a0a0a" },
  light: { bg: "#fafaf9", button: "#0a0a0a", buttonText: "#fafaf9" },
};

/** The destructive sheet's MainButton (decline). */
export const TG_DESTRUCTIVE = { button: "#f87171", buttonText: "#0a0a0a" } as const;

export function schemeOf(app: Pick<TgWebApp, "colorScheme"> | null | undefined, fallback: TgScheme = "dark"): TgScheme {
  if (app?.colorScheme === "light") return "light";
  if (app?.colorScheme === "dark") return "dark";
  return fallback;
}

/** MainButton colours for a scheme; `destructive` for the decline sheet. */
export function mainButtonColors(scheme: TgScheme, destructive = false): { color: string; textColor: string } {
  if (destructive) return { color: TG_DESTRUCTIVE.button, textColor: TG_DESTRUCTIVE.buttonText };
  const c = TG_CHROME[scheme];
  return { color: c.button, textColor: c.buttonText };
}

/** SecondaryButton ("Report a problem"): a quiet surface under ink text, so MainButton stays the one strong action. */
export function secondaryButtonColors(scheme: TgScheme): { color: string; textColor: string } {
  return scheme === "dark" ? { color: "#1f1f1e", textColor: "#f5f5f4" } : { color: "#e7e5e4", textColor: "#0a0a0a" };
}

/** <html>: drop dark and light, add the scheme, set color-scheme. Returns true when something changed. */
export function applyScheme(root: HTMLElement, scheme: TgScheme): boolean {
  const other = scheme === "dark" ? "light" : "dark";
  const changed = root.classList.contains(other) || !root.classList.contains(scheme) || root.style.colorScheme !== scheme;
  if (!changed) return false;
  root.classList.remove(other);
  root.classList.add(scheme);
  root.style.colorScheme = scheme;
  return true;
}

/** Header, background (6.1) and bottom bar (7.10) in the page colour. Hex header colours need 6.9. */
export function paintChrome(app: TgWebApp, scheme: TgScheme) {
  const bg = TG_CHROME[scheme].bg;
  const call = (fn: (() => unknown) | undefined) => {
    try {
      fn?.();
    } catch {
      /* an older client: leave Telegram's colour */
    }
  };
  if (supports(app, "headerColor")) call(() => app.setHeaderColor?.(supports(app, "headerHex") ? bg : "bg_color"));
  if (supports(app, "backgroundColor")) call(() => app.setBackgroundColor?.(bg));
  if (supports(app, "bottomBarColor")) call(() => app.setBottomBarColor?.(bg));
}

const px = (n: number | undefined) => `${Math.max(0, Math.round(Number.isFinite(n) ? (n as number) : 0))}px`;

/**
 * The CSS variables of §2.2: --tg-vh (viewportStableHeight, else 100dvh) and the insets (safe area plus
 * content safe area on top; safe area on the other sides). Clients before 8.0 have no insets: all 0.
 */
export function viewportVars(
  app: Pick<TgWebApp, "viewportStableHeight" | "safeAreaInset" | "contentSafeAreaInset"> | null,
  windowHeight?: number,
): Record<string, string> {
  const safe: Partial<TgInsets> = app?.safeAreaInset ?? {};
  const content: Partial<TgInsets> = app?.contentSafeAreaInset ?? {};
  const vh = app?.viewportStableHeight;
  // Android can report the height of a sheet still opening (a hundred-odd px) as "stable": the screen would stay
  // clipped under the greeting. A height under half the window is not trusted; the whole window is used instead.
  const trusted = !!vh && vh > 0 && !(windowHeight && windowHeight > 0 && vh < windowHeight * 0.5);
  return {
    "--tg-vh": trusted ? px(vh) : "100dvh",
    "--tg-inset-top": px((safe.top ?? 0) + (content.top ?? 0)),
    "--tg-inset-bottom": px(safe.bottom ?? 0),
    "--tg-inset-left": px(safe.left ?? 0),
    "--tg-inset-right": px(safe.right ?? 0),
  };
}

export function applyViewportVars(root: HTMLElement, vars: Record<string, string>) {
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
}
