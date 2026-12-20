"use client";

// TgProvider (.loop/web/miniapp-spec.md §2.2): the Mini App's lifecycle.
//   mount → load the SDK (or the fake in mock mode) → theme → expand() → ready() → the app fetches /me.
// Vertical swipes are turned off (7.7+): the content scrolls in its own area, and a swipe down there should
// scroll, not minimize the app (UNVERIFIED on a device; Telegram's header still swipes it down).
// It keeps Telegram's chrome painted in our colours, mirrors the viewport and safe areas into CSS variables,
// adopts the Telegram language once when no language was chosen, and hands the app one API client, haptics
// and link openers. initData stays inside the SDK: the API reads it per request and nothing here stores it.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { useNetwork } from "@/components/primitives/network";
import { LANG_COOKIE, normalizeLang, useLang, useT } from "@/lib/i18n";
import { tg as tgDict } from "@/lib/i18n/tg";
import { createLiveApi, createMockApi, type MockPersona, type TgApi } from "./api";
import {
  browserView,
  disableVerticalSwipes,
  haptics as makeHaptics,
  inTelegramClient,
  openTgLink,
  openWebLink,
  type Haptics,
  type TgEventHandler,
  type TgScheme,
  type TgWebApp,
} from "./bridge";
import type { FakeWebApp } from "./mock";
import type { MockForce } from "./nav";
import { loadTelegramSdk, readInitData } from "./sdk";
import { applyScheme, applyViewportVars, paintChrome, schemeOf, viewportVars } from "./theme";

export type TgPhase = "loading" | "ready" | "outside";

export interface TgMockConfig {
  persona: MockPersona;
  force: MockForce | null;
}

export interface TgContextValue {
  phase: TgPhase;
  app: TgWebApp | null;
  /** The fake WebApp in mock mode (its chrome is drawn in the page). */
  fake: FakeWebApp | null;
  mock: TgMockConfig | null;
  /** Inside a /styleguide/tg preview frame: no intro write, no haptics, links become toasts. */
  frame: boolean;
  /**
   * Signed launch data in a plain browser (docs/miniapp.md §5.2): no Telegram client draws the header or the bottom
   * buttons, so the app skips the intro and draws Back, the gear and the main button in the page.
   */
  browser: boolean;
  /**
   * The API runs in demo mode (pnpm demo:all: GET /api/health `demo`, or /api/tg/me `demo`). Without a bot token its
   * bot is the server's in-process fake, with no account on Telegram: in a plain browser (`browser`) openTelegram
   * says so in a toast instead of opening an empty Telegram page. Not proof of a fake bot on its own: a demo server
   * with a token polls the real one.
   */
  demo: boolean;
  /** The app reports /api/tg/me's `demo` here (the health read may have missed). */
  noteDemo(demo: boolean): void;
  scheme: TgScheme;
  api: TgApi;
  startParam: string | null;
  haptics: Haptics;
  openWeb(url: string): void;
  openTelegram(url: string): void;
  online: boolean;
}

const Ctx = createContext<TgContextValue | null>(null);

export function useTelegram(): TgContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useTelegram outside <TgProvider>");
  return v;
}

/** Events that move the viewport or the insets (not the colours). */
const VIEWPORT_EVENTS = ["viewportChanged", "safeAreaChanged", "contentSafeAreaChanged"] as const;

function osScheme(): TgScheme {
  if (typeof window === "undefined") return "dark";
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

function hasLangCookie(): boolean {
  return typeof document !== "undefined" && document.cookie.split(/;\s*/).some((c) => c.startsWith(`${LANG_COOKIE}=`));
}

/** A relative URL of the sample data, made absolute for a new tab. */
function absolute(url: string): string {
  try {
    return new URL(url, window.location.origin).toString();
  } catch {
    return url;
  }
}

/**
 * A page of this site opened from the Mini App carries ?lang=, as the bot's links do: Telegram's openLink opens an
 * outside browser that has no language cookie, so the page would open in another language. Other sites as given.
 */
export function withLang(url: string, lang: string): string {
  if (typeof window === "undefined") return url;
  try {
    const u = new URL(url, window.location.origin);
    if (u.origin !== window.location.origin) return url;
    u.searchParams.set("lang", lang);
    return /^https?:\/\//.test(url) ? u.toString() : `${u.pathname}${u.search}${u.hash}`;
  } catch {
    return url;
  }
}

/** "https://t.me/qaqpa_demo_bot?start=…" → "t.me/qaqpa_demo_bot": the start parameter carries a pass or deal key. */
export function tgLinkLabel(url: string): string {
  return url.replace(/^https?:\/\//, "").replace(/[?#].*$/, "");
}

/** A t.me link other than Telegram's share page (t.me/share/url?…): a bot, a channel or an invite. */
export function isBotLink(url: string): boolean {
  return /^https:\/\/t\.me\//.test(url) && !/^https:\/\/t\.me\/share(?:[/?#]|$)/.test(url);
}

/** The demo server's stand-in bot (packages/core/src/fake-telegram.ts botUsername()); it has no account on Telegram. */
export const DEMO_BOT_USERNAME = "qaqpa_demo_bot";

/**
 * The sample's pass and deal pages (/p/demo-…, /d/demo-…) exist only on the web's own mock server
 * (NEXT_PUBLIC_USE_MOCKS=1). Against the API (pnpm demo:all) they are dead links: say where they lead instead.
 */
const SAMPLE_PAGES_LIVE = process.env.NEXT_PUBLIC_USE_MOCKS === "1";

export function TgProvider({
  mock,
  theme,
  frame = false,
  children,
}: {
  mock: TgMockConfig | null;
  /** Mock only: the scheme the fake Telegram reports (?theme=). */
  theme?: TgScheme | null;
  frame?: boolean;
  children: ReactNode;
}) {
  const t = useT(tgDict);
  const { lang, setLang } = useLang();
  const net = useNetwork();
  const [phase, setPhase] = useState<TgPhase>("loading");
  const [app, setApp] = useState<TgWebApp | null>(null);
  const [scheme, setScheme] = useState<TgScheme>(theme ?? "dark");
  const [online, setOnline] = useState(true);
  const [browser, setBrowser] = useState(false);
  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  });

  const persona = mock?.persona ?? null;
  const force = mock?.force ?? null;
  const [meDemo, setMeDemo] = useState(false);
  const demo = !persona && (net.demo || meDemo);
  // The sample answers in the reader's language (lib/tg/mock.ts): a new mock client when the language changes.
  const mockLang = persona ? lang : null;

  // The mock's links: a toast in a preview frame, for Telegram's own links and for sample pages this site doesn't
  // serve; a new tab otherwise (Esep, How it works, the dashboard exist on this site).
  const onMockLink = useCallback(
    (kind: "web" | "telegram", url: string) => {
      const deadSample = !SAMPLE_PAGES_LIVE && /^\/[pd]\/demo-/.test(url);
      if (frame || kind === "telegram" || deadSample) {
        toast(tRef.current(kind === "web" ? "toasts.mockWeb" : "toasts.mockTelegram", { url: url.replace(/\?lang=[a-z]+$/, "") }));
        return;
      }
      window.open(absolute(url), "_blank", "noopener,noreferrer");
    },
    [frame],
  );

  // Load the SDK (or build the fake), then theme → expand → ready.
  useEffect(() => {
    let cancelled = false;
    const root = document.documentElement;
    let off: (() => void) | null = null;

    const start = (next: TgWebApp) => {
      // Colours only when the theme changes: Telegram's chrome is repainted through the client, so not on every
      // viewport event (those fire continuously while the sheet is dragged).
      const onTheme = () => {
        const s = schemeOf(next, theme ?? "dark");
        applyScheme(root, s);
        paintChrome(next, s);
        setScheme(s);
      };
      // Insets on every viewport event; the height only once the drag has settled (isStateStable).
      const onViewport: TgEventHandler = (e) => {
        const vars = viewportVars(next, window.innerHeight);
        if (e?.isStateStable === false) delete vars["--tg-vh"];
        applyViewportVars(root, vars);
      };
      // Listen before expand(): its viewportChanged must not fire into the void (a clipped screen on Android).
      next.onEvent("themeChanged", onTheme);
      for (const e of VIEWPORT_EVENTS) next.onEvent(e, onViewport);
      const resync = () => applyViewportVars(root, viewportVars(next, window.innerHeight));
      window.addEventListener("resize", resync);
      const timers = [300, 1200].map((ms) => window.setTimeout(resync, ms));
      onTheme();
      applyViewportVars(root, viewportVars(next, window.innerHeight));
      try {
        next.expand();
      } catch {
        /* older client */
      }
      disableVerticalSwipes(next);
      try {
        next.ready();
      } catch {
        /* older client */
      }
      // next-themes (root Providers) may re-apply the web's stored theme; keep Telegram's scheme on <html>.
      const keep = new MutationObserver(() => applyScheme(root, schemeOf(next, theme ?? "dark")));
      keep.observe(root, { attributes: true, attributeFilter: ["class"] });
      off = () => {
        next.offEvent("themeChanged", onTheme);
        for (const e of VIEWPORT_EVENTS) next.offEvent(e, onViewport);
        window.removeEventListener("resize", resync);
        for (const id of timers) window.clearTimeout(id);
        keep.disconnect();
      };
      setApp(next);
    };

    (async () => {
      if (persona) {
        root.dataset.tgMock = "";
        const m = await import("./mock");
        if (cancelled) return;
        const fake = m.createFakeWebApp({
          persona,
          scheme: theme ?? osScheme(),
          onLink: onMockLink,
          onClose: () => toast(tRef.current("toasts.mockClose")),
          haptics: !frame,
        });
        start(fake);
        setPhase(force === "outside" ? "outside" : "ready");
        return;
      }
      let sdk: TgWebApp;
      try {
        sdk = await loadTelegramSdk();
      } catch {
        if (!cancelled) setPhase("outside");
        return;
      }
      if (cancelled) return;
      if (!readInitData(sdk)) {
        // Telegram's script also loads in a normal browser; with no launch data there is nobody to sign in. Inside
        // Telegram all the same (a reply-keyboard web_app button, Telegram's in-app browser: the platform is known)
        // the page still tells Telegram it is ready, so the placeholder goes, and keeps the SDK for its links.
        if (sdk.platform && sdk.platform !== "unknown") {
          try {
            sdk.ready();
            sdk.expand();
          } catch {
            /* older client */
          }
          setApp(sdk);
        }
        setPhase("outside");
        return;
      }
      // Launch data but no Telegram client around the page (a test URL opened in a browser): a view of the SDK
      // without the client-only members, so the app draws its in-page fallbacks.
      const plain = !inTelegramClient();
      start(plain ? browserView(sdk) : sdk);
      setBrowser(plain);
      setPhase("ready");
    })();

    return () => {
      cancelled = true;
      off?.();
      delete root.dataset.tgMock;
    };
  }, [persona, force, theme, frame, onMockLink]);

  // §2.8: no explicit choice (cookie) → Telegram's language_code, once, if it differs from what rendered.
  const adopted = useRef(false);
  useEffect(() => {
    if (!app || adopted.current || persona) return;
    adopted.current = true;
    if (hasLangCookie()) return;
    const tgLang = normalizeLang(app.initDataUnsafe?.user?.language_code);
    if (tgLang && tgLang !== lang) setLang(tgLang);
  }, [app, persona, lang, setLang]);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  // initData is read from the SDK on every call, never kept here.
  const api = useMemo<TgApi>(
    () => (persona ? createMockApi(persona, force, mockLang ?? "en") : createLiveApi(() => readInitData(app))),
    [persona, force, mockLang, app],
  );

  // Stable per client, so effects that fire a haptic once don't fire again when other context values change.
  const hap = useMemo(() => makeHaptics(app, !frame), [app, frame]);
  const openWeb = useCallback((url: string) => openWebLink(app, withLang(url, lang)), [app, lang]);
  const openTelegram = useCallback(
    (url: string) => {
      // The demo server's bot is not on Telegram (docs/miniapp.md §5.2): say where the link leads, as the mock does.
      // Only in a plain browser: a launch from a real Telegram client is signed with a real bot token, so the server
      // runs that bot even in demo mode. Telegram's share page (t.me/share/…) is not the bot and opens as usual.
      if (demo && browser && isBotLink(url)) {
        toast(tRef.current("toasts.demoTelegram", { url: tgLinkLabel(url) }));
        return;
      }
      openTgLink(app, url);
    },
    [app, demo, browser],
  );

  const value = useMemo<TgContextValue>(
    () => ({
      phase,
      app,
      fake: persona && app ? (app as FakeWebApp) : null,
      mock: persona ? { persona, force } : null,
      frame,
      browser,
      demo,
      noteDemo: setMeDemo,
      scheme,
      api,
      startParam: app?.initDataUnsafe?.start_param ?? null,
      haptics: hap,
      openWeb,
      openTelegram,
      online,
    }),
    [phase, app, persona, force, frame, browser, demo, scheme, api, online, hap, openWeb, openTelegram],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
