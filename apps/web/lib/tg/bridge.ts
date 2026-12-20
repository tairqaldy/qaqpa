"use client";

// The typed edge of Telegram's WebApp object (.loop/web/miniapp-spec.md §2.4, §2.5). Only the members the
// Mini App uses. Every call checks the Bot API version first (isVersionAtLeast) and is a no-op when the client
// is older or the member is missing, so an old Telegram never throws. The same interface is implemented by the
// fake in lib/tg/mock.ts, which is how the mock mode draws Telegram's header and bottom bar.
// Versions and member names: https://core.telegram.org/bots/webapps (fetched 20 Dec 2026).

import { useEffect, useRef } from "react";

export type TgScheme = "dark" | "light";

export interface TgInsets {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface TgBottomButtonParams {
  text?: string;
  color?: string;
  text_color?: string;
  is_active?: boolean;
  is_visible?: boolean;
  /** SecondaryButton only (7.10): "left" | "right" | "top" | "bottom". */
  position?: "left" | "right" | "top" | "bottom";
  has_shine_effect?: boolean;
}

/** MainButton and SecondaryButton (BottomButton). */
export interface TgBottomButton {
  text: string;
  color?: string;
  textColor?: string;
  isVisible: boolean;
  isActive: boolean;
  isProgressVisible?: boolean;
  setText(text: string): unknown;
  onClick(cb: () => void): unknown;
  offClick(cb: () => void): unknown;
  show(): unknown;
  hide(): unknown;
  enable(): unknown;
  disable(): unknown;
  showProgress(leaveActive?: boolean): unknown;
  hideProgress(): unknown;
  setParams(params: TgBottomButtonParams): unknown;
}

/** BackButton (6.1) and SettingsButton (7.0). */
export interface TgHeaderButton {
  isVisible: boolean;
  onClick(cb: () => void): unknown;
  offClick(cb: () => void): unknown;
  show(): unknown;
  hide(): unknown;
}

export interface TgHaptics {
  impactOccurred(style: "light" | "medium" | "heavy" | "rigid" | "soft"): unknown;
  notificationOccurred(type: "error" | "success" | "warning"): unknown;
  selectionChanged(): unknown;
}

export type TgEvent =
  | "themeChanged"
  | "viewportChanged"
  | "safeAreaChanged"
  | "contentSafeAreaChanged"
  | "settingsButtonClicked"
  | "backButtonClicked"
  | "mainButtonClicked";

/** viewportChanged passes { isStateStable }; the other events pass nothing we read. */
export type TgEventHandler = (payload?: { isStateStable?: boolean }) => void;

export interface TgWebAppUserUnsafe {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
}

export interface TgWebApp {
  initData: string;
  initDataUnsafe: { user?: TgWebAppUserUnsafe; start_param?: string };
  version: string;
  platform: string;
  colorScheme: TgScheme;
  themeParams: Record<string, string | undefined>;
  isExpanded?: boolean;
  viewportHeight?: number;
  viewportStableHeight?: number;
  safeAreaInset?: Partial<TgInsets>;
  contentSafeAreaInset?: Partial<TgInsets>;
  isVersionAtLeast(version: string): boolean;
  ready(): unknown;
  expand(): unknown;
  close?(): unknown;
  setHeaderColor?(color: string): unknown;
  setBackgroundColor?(color: string): unknown;
  setBottomBarColor?(color: string): unknown;
  enableClosingConfirmation?(): unknown;
  disableClosingConfirmation?(): unknown;
  /** 6.2: a native "OK / Cancel" window; the callback gets true for OK. */
  showConfirm?(message: string, callback?: (ok: boolean) => void): unknown;
  /** 7.7: stop a vertical swipe on the content from minimizing or closing the Mini App. */
  disableVerticalSwipes?(): unknown;
  isVerticalSwipesEnabled?: boolean;
  openLink?(url: string, options?: { try_instant_view?: boolean }): unknown;
  openTelegramLink?(url: string): unknown;
  onEvent(event: TgEvent, cb: TgEventHandler): unknown;
  offEvent(event: TgEvent, cb: TgEventHandler): unknown;
  MainButton: TgBottomButton;
  SecondaryButton?: TgBottomButton;
  BackButton?: TgHeaderButton;
  SettingsButton?: TgHeaderButton;
  HapticFeedback?: TgHaptics;
}

/** The Bot API versions each feature needs (core.telegram.org/bots/webapps). */
export const TG_VERSION = {
  back: "6.1",
  haptics: "6.1",
  headerColor: "6.1",
  /** setHeaderColor with any #RRGGBB (before: only the keywords bg_color / secondary_bg_color). */
  headerHex: "6.9",
  backgroundColor: "6.1",
  closingConfirmation: "6.2",
  /** showConfirm (and the other popups). */
  popup: "6.2",
  settings: "7.0",
  /** openTelegramLink no longer closes the Mini App. */
  telegramLinkKeepsOpen: "7.0",
  secondary: "7.10",
  bottomBarColor: "7.10",
  /** disableVerticalSwipes. */
  verticalSwipes: "7.7",
  safeArea: "8.0",
} as const;

export type TgFeature = keyof typeof TG_VERSION;

/** isVersionAtLeast that never throws (a fake or a very old client may not have it). */
export function versionAtLeast(app: TgWebApp | null | undefined, version: string): boolean {
  if (!app) return false;
  try {
    return typeof app.isVersionAtLeast === "function" ? app.isVersionAtLeast(version) : false;
  } catch {
    return false;
  }
}

export function supports(app: TgWebApp | null | undefined, feature: TgFeature): boolean {
  if (!app || !versionAtLeast(app, TG_VERSION[feature])) return false;
  switch (feature) {
    case "back":
      return Boolean(app.BackButton);
    case "settings":
      return Boolean(app.SettingsButton);
    case "secondary":
      return Boolean(app.SecondaryButton);
    case "haptics":
      return Boolean(app.HapticFeedback);
    case "popup":
      return typeof app.showConfirm === "function";
    case "verticalSwipes":
      return typeof app.disableVerticalSwipes === "function";
    default:
      return true;
  }
}

/**
 * True inside a Telegram client: its webview injects TelegramWebviewProxy (iOS, Android, Desktop, macOS), Telegram
 * Web runs the Mini App in an iframe, and old Windows Phone clients had window.external.notify. These are the
 * channels Telegram's own script sends its events through. Signed launch data opened in a plain browser
 * (docs/miniapp.md §5.2) has none of them: every call the SDK makes goes nowhere.
 */
export function inTelegramClient(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (window.parent !== window) return true;
  } catch {
    return true; // a cross-origin parent: a frame all the same
  }
  const w = window as unknown as { TelegramWebviewProxy?: unknown; external?: unknown };
  if (w.TelegramWebviewProxy !== undefined) return true;
  return typeof w.external === "object" && w.external !== null && "notify" in w.external;
}

/**
 * The SDK as a plain browser sees it: the launch data, the version, the scheme and the events, without what only a
 * Telegram client draws or does (Back, Settings, SecondaryButton, popups, haptics, openLink, close, the viewport
 * and insets). So supports() is false for those, the app draws its in-page fallbacks (§2.4), links open with
 * window.open, and the layout uses 100dvh.
 */
export function browserView(sdk: TgWebApp): TgWebApp {
  return {
    get initData() {
      return sdk.initData;
    },
    get initDataUnsafe() {
      return sdk.initDataUnsafe;
    },
    get version() {
      return sdk.version;
    },
    get platform() {
      return sdk.platform;
    },
    get colorScheme() {
      return sdk.colorScheme;
    },
    get themeParams() {
      return sdk.themeParams;
    },
    isVersionAtLeast: (v) => versionAtLeast(sdk, v),
    ready: () => undefined,
    expand: () => undefined,
    onEvent: (e, cb) => sdk.onEvent(e, cb),
    offEvent: (e, cb) => sdk.offEvent(e, cb),
    get MainButton() {
      return sdk.MainButton;
    },
  };
}

/** Run a call on the client, swallowing what an old or odd client throws. */
function safe(fn: () => unknown) {
  try {
    fn();
  } catch {
    /* an older client without the method: nothing to do */
  }
}

// ---------- haptics (§2.5)

export interface Haptics {
  /** MainButton tap. */
  tap(): void;
  success(): void;
  warning(): void;
  error(): void;
  /** Language change only. */
  selection(): void;
}

export function haptics(app: TgWebApp | null, enabled = true): Haptics {
  const h = enabled && supports(app, "haptics") ? app!.HapticFeedback! : null;
  return {
    tap: () => h && safe(() => h.impactOccurred("light")),
    success: () => h && safe(() => h.notificationOccurred("success")),
    warning: () => h && safe(() => h.notificationOccurred("warning")),
    error: () => h && safe(() => h.notificationOccurred("error")),
    selection: () => h && safe(() => h.selectionChanged()),
  };
}

// ---------- links (§2.7)

/** A web page (pass, deal, Esep, dashboard, docs, explorer): opens in the browser, outside Telegram. */
export function openWebLink(app: TgWebApp | null, url: string) {
  if (app?.openLink) safe(() => app.openLink!(url));
  else if (typeof window !== "undefined") window.open(url, "_blank", "noopener,noreferrer");
}

/** A t.me link (the bot, a share sheet, an invite): handled by Telegram itself. */
export function openTgLink(app: TgWebApp | null, url: string) {
  if (app?.openTelegramLink && /^https:\/\/t\.me\//.test(url)) safe(() => app.openTelegramLink!(url));
  else openWebLink(app, url);
}

// ---------- closing confirmation (§2.6)

export function setClosingConfirmation(app: TgWebApp | null, on: boolean) {
  if (!supports(app, "closingConfirmation")) return;
  safe(() => (on ? app!.enableClosingConfirmation?.() : app!.disableClosingConfirmation?.()));
}

// ---------- confirm, close, swipes

/**
 * Telegram's own OK / Cancel window (6.2+). Resolves true for OK. Rejects when the client has none, so the caller
 * falls back to an in-page sheet.
 */
export function confirmNative(app: TgWebApp | null, message: string): Promise<boolean> {
  return new Promise((resolve, reject) => {
    if (!supports(app, "popup")) return reject(new Error("no popup"));
    try {
      app!.showConfirm!(message, (ok) => resolve(Boolean(ok)));
    } catch (e) {
      reject(e);
    }
  });
}

/** Closes the Mini App (Telegram's close()). */
export function closeApp(app: TgWebApp | null) {
  if (app?.close) safe(() => app.close!());
}

/**
 * 7.7+: content scrolls in its own area (components/tg/tg-app.tsx), so a downward swipe there should scroll, not
 * minimize the app. Telegram's header still swipes the app down. UNVERIFIED on a device.
 */
export function disableVerticalSwipes(app: TgWebApp | null) {
  if (supports(app, "verticalSwipes")) safe(() => app!.disableVerticalSwipes!());
}

// ---------- the button hooks (§2.4): each owns its button and drops the old handler on every change

export interface MainButtonSpec {
  text: string;
  onClick: () => void;
  visible?: boolean;
  enabled?: boolean;
  /** A POST is running: showProgress() and disable(). */
  progress?: boolean;
  color?: string;
  textColor?: string;
}

function useLatest<T>(value: T) {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  });
  return ref;
}

/**
 * Drives one BottomButton from a spec. `spec` null hides it. The click handler is attached once per button
 * and calls the latest `onClick`, so a re-render never stacks handlers; it is removed on unmount.
 */
function useBottomButton(button: TgBottomButton | null | undefined, spec: MainButtonSpec | null, extra?: TgBottomButtonParams) {
  const latest = useLatest(spec);
  useEffect(() => {
    if (!button) return;
    const handler = () => {
      const s = latest.current;
      if (!s || s.enabled === false || s.progress) return;
      s.onClick();
    };
    safe(() => button.onClick(handler));
    return () => {
      safe(() => button.offClick(handler));
    };
  }, [button, latest]);

  const visible = Boolean(spec) && spec?.visible !== false;
  const text = spec?.text ?? "";
  const enabled = spec?.enabled !== false;
  const progress = Boolean(spec?.progress);
  const color = spec?.color;
  const textColor = spec?.textColor;
  const position = extra?.position;
  useEffect(() => {
    if (!button) return;
    if (!visible) {
      safe(() => button.hideProgress());
      safe(() => button.setParams({ is_visible: false }));
      safe(() => button.hide());
      return;
    }
    const params: TgBottomButtonParams = { text, is_active: enabled && !progress, is_visible: true };
    if (color) params.color = color;
    if (textColor) params.text_color = textColor;
    if (position) params.position = position;
    safe(() => button.setParams(params));
    if (progress) safe(() => button.showProgress(false));
    else safe(() => button.hideProgress());
  }, [button, visible, text, enabled, progress, color, textColor, position]);

  useEffect(() => {
    if (!button) return;
    return () => {
      safe(() => button.hideProgress());
      safe(() => button.hide());
    };
  }, [button]);
}

export function useMainButton(app: TgWebApp | null, spec: MainButtonSpec | null) {
  useBottomButton(app?.MainButton ?? null, spec);
}

/** SecondaryButton (7.10). Only the deal's "Report a problem" uses it, placed above the main one. */
export function useSecondaryButton(app: TgWebApp | null, spec: MainButtonSpec | null) {
  useBottomButton(supports(app, "secondary") ? app!.SecondaryButton : null, spec, { position: "top" });
}

function useHeaderButton(button: TgHeaderButton | null | undefined, visible: boolean, onClick: () => void) {
  const latest = useLatest(onClick);
  useEffect(() => {
    if (!button) return;
    const handler = () => latest.current();
    safe(() => button.onClick(handler));
    return () => {
      safe(() => button.offClick(handler));
    };
  }, [button, latest]);
  useEffect(() => {
    if (!button) return;
    safe(() => (visible ? button.show() : button.hide()));
  }, [button, visible]);
  useEffect(() => {
    if (!button) return;
    return () => safe(() => button.hide());
  }, [button]);
}

/** BackButton (6.1): shown while something can be closed or popped. */
export function useBackButton(app: TgWebApp | null, visible: boolean, onClick: () => void) {
  useHeaderButton(supports(app, "back") ? app!.BackButton : null, visible, onClick);
}

/** SettingsButton (7.0): always shown; opens the settings sheet. */
export function useSettingsButton(app: TgWebApp | null, visible: boolean, onClick: () => void) {
  useHeaderButton(supports(app, "settings") ? app!.SettingsButton : null, visible, onClick);
}
