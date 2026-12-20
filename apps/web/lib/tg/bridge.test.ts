import { afterEach, describe, expect, it, vi } from "vitest";
import { browserView, closeApp, inTelegramClient, openTgLink, openWebLink, supports, type TgWebApp } from "./bridge";

/** Telegram's SDK as a client of Bot API 8.0 has it: every member the Mini App uses. */
function sdk(): TgWebApp {
  const button = { isVisible: false, onClick: vi.fn(), offClick: vi.fn(), show: vi.fn(), hide: vi.fn() };
  return {
    initData: "auth_date=1&user=%7B%7D&hash=x",
    initDataUnsafe: { user: { id: 100002, first_name: "Aru" }, start_param: "d_7" },
    version: "8.0",
    platform: "weba",
    colorScheme: "dark",
    themeParams: { bg_color: "#0a0a0a" },
    viewportStableHeight: 700,
    isVersionAtLeast: (v: string) => Number(v) <= 8,
    ready: vi.fn(),
    expand: vi.fn(),
    close: vi.fn(),
    showConfirm: vi.fn(),
    disableVerticalSwipes: vi.fn(),
    openLink: vi.fn(),
    openTelegramLink: vi.fn(),
    onEvent: vi.fn(),
    offEvent: vi.fn(),
    MainButton: {} as TgWebApp["MainButton"],
    SecondaryButton: {} as TgWebApp["MainButton"],
    BackButton: button,
    SettingsButton: button,
    HapticFeedback: { impactOccurred: vi.fn(), notificationOccurred: vi.fn(), selectionChanged: vi.fn() },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("inTelegramClient", () => {
  it("is false in a plain top-level browser window", () => {
    const w = { external: {} } as unknown as Window & typeof globalThis;
    (w as unknown as { parent: unknown }).parent = w;
    vi.stubGlobal("window", w);
    expect(inTelegramClient()).toBe(false);
  });
  it("is true in Telegram's webview (TelegramWebviewProxy) and in a frame (Telegram Web)", () => {
    const app = { TelegramWebviewProxy: { postEvent() {} } } as unknown as Window & typeof globalThis;
    (app as unknown as { parent: unknown }).parent = app;
    vi.stubGlobal("window", app);
    expect(inTelegramClient()).toBe(true);
    vi.stubGlobal("window", { parent: {} });
    expect(inTelegramClient()).toBe(true);
  });
});

describe("browserView", () => {
  it("keeps the launch data, the version and the scheme", () => {
    const v = browserView(sdk());
    expect(v.initData).toBe("auth_date=1&user=%7B%7D&hash=x");
    expect(v.initDataUnsafe.start_param).toBe("d_7");
    expect(v.version).toBe("8.0");
    expect(v.colorScheme).toBe("dark");
    expect(v.isVersionAtLeast("7.10")).toBe(true);
  });
  it("drops what only a Telegram client draws, so the app uses its in-page fallbacks", () => {
    const full = sdk();
    const v = browserView(full);
    for (const f of ["back", "settings", "secondary", "popup", "haptics", "verticalSwipes"] as const) {
      expect(supports(full, f)).toBe(true);
      expect(supports(v, f)).toBe(false);
    }
    expect(v.viewportStableHeight).toBeUndefined();
  });
  it("opens links with window.open and has nothing to close", () => {
    const open = vi.fn();
    vi.stubGlobal("window", { open });
    const full = sdk();
    const v = browserView(full);
    openWebLink(v, "http://localhost:3200/esep?lang=ru");
    openTgLink(v, "https://t.me/qaqpa_demo_bot");
    closeApp(v);
    expect(open.mock.calls.map((c) => c[0])).toEqual(["http://localhost:3200/esep?lang=ru", "https://t.me/qaqpa_demo_bot"]);
    expect(full.openLink).not.toHaveBeenCalled();
    expect(full.openTelegramLink).not.toHaveBeenCalled();
    expect(full.close).not.toHaveBeenCalled();
  });
});
