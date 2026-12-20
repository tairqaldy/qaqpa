"use client";

// The Mini App's client root (.loop/web/miniapp-spec.md §1, §2, §5): Telegram (or the mock), the screen stack,
// the signed-in user, Telegram's buttons, the settings sheet, motion between screens, and the states around it
// all (outside Telegram, an old session, offline).
//
//   TgApp ─ TgProvider (lib/tg/use-telegram.tsx: SDK, theme, viewport, API, haptics, links)
//         └ Shell ─ loading │ OutsideContainer │ Main
//                                              └ FakeHeader? · scroll area (screens) · FakeBottomBar? · Settings
//
// Main owns Telegram's chrome: BackButton (shown while a sheet or a screen can close), SettingsButton (always),
// and MainButton / SecondaryButton from the declaration of the screen on top (components/tg/shell-context.tsx).

import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ChevronLeft, Database, WifiOff } from "lucide-react";
import { BOT_URL } from "@/components/content/links";
import { TraySheetOnly } from "@/components/primitives/tray";
import { Button } from "@/components/ui/button";
import { useLang, useT } from "@/lib/i18n";
import { tg } from "@/lib/i18n/tg";
import { setMockPlanOverride, type MockPlanOverride } from "@/lib/tg/setup";
import { fetchBot, isBadSignIn, isSessionOld, type MockPersona } from "@/lib/tg/api";
import {
  closeApp,
  openTgLink,
  supports,
  useBackButton,
  useMainButton,
  useSecondaryButton,
  useSettingsButton,
  type MainButtonSpec,
  type TgScheme,
} from "@/lib/tg/bridge";
import {
  INTRO_KEY,
  MOCK_NOW,
  canGoBack,
  initialNav,
  navReducer,
  parseMockScreen,
  screenKey,
  topScreen,
  type NavAction,
  type NavState,
  type TgScreen,
  type TgSheet,
} from "@/lib/tg/nav";
import { mainButtonColors, secondaryButtonColors } from "@/lib/tg/theme";
import type { TgMeDTO } from "@/lib/tg/types";
import { DEMO_BOT_USERNAME, TgProvider, useTelegram } from "@/lib/tg/use-telegram";
import { cn } from "@/lib/utils";
import { CreatorContainer, DealContainer, HomeContainer, IntroContainer, PassContainer, StartContainer } from "./containers";
import { FakeBottomBar, FakeConfirm, FakeHeader } from "./parts/fake-chrome";
import { PageMainBar } from "./parts/page-button";
import { CreatorSkeleton, DetailSkeleton, HomeSkeleton } from "./parts/tg-skeletons";
import { OutsideScreen } from "./screens/outside";
import { SessionScreen, StateScreen } from "./screens/session";
import { SettingsSheet } from "./sheets/settings";
import { ShellContext, type ChromeSpec, type ShellValue } from "./shell-context";

export interface TgAppProps {
  /** ?mock=creator|subscriber|empty|newcreator: sample data and a fake Telegram, no server calls. */
  mock: MockPersona | null;
  /** ?screen= (mock only): the screen or state to open. */
  screen: string | null;
  /** ?theme= (mock only): the scheme the fake Telegram reports. */
  theme: TgScheme | null;
  /** ?frame=1: inside a /styleguide/tg preview. */
  frame: boolean;
  /** ?open=p_<n>|d_<id>|creator: a screen to open, like the bot's start parameter. */
  open: string | null;
  /** ?price=&period= (mock only): the sample plan the website tour shows. */
  plan?: MockPlanOverride | null;
}

export function TgApp({ mock, screen, theme, frame, open, plan = null }: TgAppProps) {
  // Before the first render of any child: the mock API reads it on every call. Cleared outside mock mode.
  setMockPlanOverride(mock ? plan : null);
  const parsed = useMemo(() => (mock ? parseMockScreen(screen) : null), [mock, screen]);
  const force = parsed?.force ?? null;
  const mockConfig = useMemo(() => (mock ? { persona: mock, force } : null), [mock, force]);
  return (
    <TgProvider mock={mockConfig} theme={theme} frame={frame}>
      {/* Every tray is a bottom sheet at any width: its action is Telegram's MainButton at the bottom of the window. */}
      <TraySheetOnly.Provider value={true}>
        <Shell initial={parsed?.nav ?? null} open={open} />
      </TraySheetOnly.Provider>
    </TgProvider>
  );
}

// Toasts below Telegram's own header (and the mock's), above the content.
// Sonner reads --mobile-offset-top under 600 px and --offset-top above it.
// A bottom sheet keeps to the content column (560 px) on a wide window, like the screens.
// Delete my data's "don't send to this address" line: the Mini App never shows the pass's address.
const SHELL_CSS = `html:has([data-tg]) [data-sonner-toaster][data-y-position="top"]{--offset-top:calc(var(--tg-inset-top,0px) + 12px)!important;--mobile-offset-top:calc(var(--tg-inset-top,0px) + 12px)!important}
html[data-tg-mock] [data-sonner-toaster][data-y-position="top"]{--offset-top:68px!important;--mobile-offset-top:68px!important}
html:has([data-tg]) body{overscroll-behavior:none}
html:has([data-tg]) [data-slot="sheet-content"][data-side="bottom"]{max-width:560px;margin-inline:auto}
html:has([data-tg]) [data-forget-after]{display:none}`;

function Shell({ initial, open }: { initial: NavState | null; open: string | null }) {
  const { phase } = useTelegram();
  return (
    <>
      <style href="qaqpa-tg-shell" precedence="default">
        {SHELL_CSS}
      </style>
      {phase === "outside" ? (
        <OutsideContainer />
      ) : phase === "loading" ? (
        <div className="mx-auto w-full max-w-[560px] px-4 pt-4">
          <HomeSkeleton />
        </div>
      ) : (
        <Main initial={initial} open={open} />
      )}
    </>
  );
}

function botOf(url: string): { username: string; url: string } {
  const m = /^https:\/\/t\.me\/([A-Za-z0-9_]{3,64})/.exec(url);
  return { username: m?.[1] ?? "atd_zcash_bot", url };
}

/**
 * Outside Telegram: the bot's link from GET /api/tg/bot (no sign-in), or the built-in one. Inside Telegram with no
 * launch data (a reply-keyboard button, Telegram's in-app browser) the SDK is there: the link goes through
 * Telegram (openTelegramLink) instead of navigating the webview. The demo version of the page (no bot on Telegram)
 * only while the server is in demo mode and its bot is the stand-in: a demo server with a bot token links its real bot.
 */
function OutsideContainer() {
  const { mock, app, demo } = useTelegram();
  const [bot, setBot] = useState(() => ({ ...botOf(BOT_URL), fetched: false }));
  useEffect(() => {
    if (mock) return;
    let off = false;
    fetchBot()
      .then((b) => {
        if (!off && b?.url && /^https:\/\/t\.me\//.test(b.url)) setBot({ username: b.username || botOf(b.url).username, url: b.url, fetched: true });
      })
      .catch(() => undefined);
    return () => {
      off = true;
    };
  }, [mock]);
  // Until the server names its bot, demo mode alone decides (no flash of the real bot's link on the demo stack).
  const demoBot = demo && (!bot.fetched || bot.username.toLowerCase() === DEMO_BOT_USERNAME);
  return <OutsideScreen bot={bot} demo={demoBot} onBot={app && !mock ? () => openTgLink(app, bot.url) : undefined} />;
}

function readIntroSeen(): boolean {
  try {
    return localStorage.getItem(INTRO_KEY) === "1";
  } catch {
    return false;
  }
}

function Skeleton({ screen }: { screen: TgScreen }) {
  if (screen.kind === "creator") return <CreatorSkeleton />;
  if (screen.kind === "pass" || screen.kind === "deal") return <DetailSkeleton />;
  return <HomeSkeleton />;
}

function Main({ initial, open }: { initial: NavState | null; open: string | null }) {
  const t = useT(tg);
  const tgc = useTelegram();
  const { app, fake, api, haptics, mock, browser, scheme, online, openWeb, openTelegram, noteDemo } = tgc;
  const { setLang } = useLang();
  const reduce = useReducedMotion();

  // In a plain browser the intro's only way on is Telegram's MainButton: start at home.
  const [nav, dispatch] = useReducer(navReducer, null, () => initial ?? initialNav({ startParam: tgc.startParam, open, introSeen: browser || readIntroSeen() }));
  const top = topScreen(nav);
  const topKey = screenKey(top);

  // ---- the clock (D9): fixed in mock mode, else a minute hand
  const [now, setNow] = useState(() => (mock ? MOCK_NOW : Date.now()));
  useEffect(() => {
    if (mock) return;
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, [mock]);

  // ---- the signed-in user, and the switch to "open Qaqpa again"
  const [me, setMe] = useState<TgMeDTO | null>(null);
  const [meError, setMeError] = useState<unknown>(null);
  const [auth, setAuth] = useState<"expired" | "invalid" | null>(null);
  const [meAttempt, setMeAttempt] = useState(0);
  const fail = useCallback((e: unknown) => {
    if (isSessionOld(e)) setAuth("expired");
    else if (isBadSignIn(e)) setAuth("invalid");
    else return false;
    return true;
  }, []);
  useEffect(() => {
    let off = false;
    api.me().then(
      (m) => {
        if (off) return;
        setMe(m);
        setMeError(null);
        noteDemo(m.demo === true);
      },
      (e) => {
        if (off || fail(e)) return;
        setMeError(e);
      },
    );
    return () => {
      off = true;
    };
  }, [api, fail, meAttempt, noteDemo]);

  // ---- back to the front (after paying in the browser): reload what is on screen
  const [beat, setBeat] = useState(0);
  useEffect(() => {
    const on = () => {
      if (document.visibilityState === "visible") setBeat((b) => b + 1);
    };
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, []);

  // ---- navigation, with the scroll position kept per screen
  const scroller = useRef<HTMLDivElement>(null);
  const positions = useRef(new Map<string, number>());
  const topKeyRef = useRef(topKey);
  useEffect(() => {
    topKeyRef.current = topKey;
  });
  const go = useCallback((action: NavAction) => {
    const el = scroller.current;
    if (el && action.type !== "openSheet" && action.type !== "closeSheet") positions.current.set(topKeyRef.current, el.scrollTop);
    dispatch(action);
  }, []);
  const dir = nav.dir;
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    el.scrollTop = dir === 1 ? 0 : (positions.current.get(topKey) ?? 0);
  }, [topKey, dir]);

  // ---- last good data per screen (going back shows it at once)
  const [cache] = useState(() => new Map<string, unknown>());

  // ---- the registry of bottom buttons (see shell-context.tsx)
  const [chrome, setChrome] = useState<Record<string, ChromeSpec>>({});
  const register = useCallback((owner: string, spec: ChromeSpec | null) => {
    setChrome((prev) => {
      if (spec) return { ...prev, [owner]: spec };
      if (!(owner in prev)) return prev;
      const next = { ...prev };
      delete next[owner];
      return next;
    });
  }, []);

  // ---- a tray the shell didn't open (the pass's "Delete my data"): Back closes it, the bottom buttons hide
  const [foreign, setForeign] = useState(false);
  const sheetOpen = nav.sheet !== null;
  const sheetOpenRef = useRef(sheetOpen);
  const checkTrays = useCallback(() => {
    const openTrays = document.querySelectorAll('[data-tray][data-state="open"]').length;
    setForeign(openTrays > (sheetOpenRef.current ? 1 : 0));
  }, []);
  useLayoutEffect(() => {
    sheetOpenRef.current = sheetOpen;
    checkTrays();
  }, [sheetOpen, checkTrays]);
  useEffect(() => {
    const mo = new MutationObserver(checkTrays);
    mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-state"] });
    return () => mo.disconnect();
  }, [checkTrays]);

  // ---- Telegram's buttons
  const settingsOpen = nav.sheet?.kind === "settings";
  const active = chrome[topKey];
  const hideBottom = foreign || settingsOpen || auth !== null || (meError !== null && top.kind !== "intro");
  const colors = mainButtonColors(scheme);
  const quiet = secondaryButtonColors(scheme);
  const withTap = (b: MainButtonSpec | null | undefined, c: { color: string; textColor: string }): MainButtonSpec | null =>
    !b || hideBottom
      ? null
      : {
          ...b,
          color: b.color ?? c.color,
          textColor: b.textColor ?? c.textColor,
          onClick: () => {
            haptics.tap();
            b.onClick();
          },
        };
  const mainSpec = withTap(active?.main, colors);
  // A plain browser has no Telegram to draw MainButton: the page draws it (below, and in a sheet's footer). The mock
  // puts a sheet's action in the sheet's footer too, so the keyboard reaches it inside the sheet (focus stays in an
  // open sheet, and the fake bottom bar is outside it): its MainButton hides while a sheet is open.
  useMainButton(browser ? null : app, fake && sheetOpen ? null : mainSpec);
  useSecondaryButton(app, withTap(active?.secondary, quiet));

  const onBack = useCallback(() => {
    if (foreign) {
      const tray = document.querySelector<HTMLElement>('[data-tray][data-state="open"]');
      (tray ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      return;
    }
    go({ type: "back" });
  }, [foreign, go]);
  // On "Open Qaqpa again" the stack underneath is hidden: Back would pop it with nothing visible changing.
  const backVisible = auth === null && (canGoBack(nav) || foreign);
  useBackButton(app, backVisible, onBack);
  const openSettings = useCallback(() => go({ type: "openSheet", sheet: { kind: "settings" } }), [go]);
  useSettingsButton(app, auth === null, openSettings);

  const shell = useMemo<ShellValue>(
    () => ({
      nav,
      push: (screen: TgScreen) => go({ type: "push", screen }),
      replace: (screen: TgScreen) => go({ type: "replace", screen }),
      back: () => go({ type: "back" }),
      openSheet: (sheet: TgSheet) => go({ type: "openSheet", sheet }),
      closeSheet: () => go({ type: "closeSheet" }),
      me,
      now,
      beat,
      fail,
      cache,
      register,
    }),
    [nav, go, me, now, beat, fail, cache, register],
  );

  // ---- what the scroll area shows
  let body: React.ReactNode;
  if (auth) {
    body = <SessionScreen reason={auth} onClose={browser ? undefined : () => closeApp(app)} onBot={() => openTelegram(me?.bot.url ?? BOT_URL)} />;
  } else if (top.kind === "intro") {
    body = <IntroContainer />;
  } else if (meError) {
    body = <StateScreen kind="error" onRetry={() => setMeAttempt((n) => n + 1)} />;
  } else if (!me) {
    body = <Skeleton screen={top} />;
  } else if (top.kind === "home") {
    body = <HomeContainer />;
  } else if (top.kind === "pass") {
    body = <PassContainer number={top.number} />;
  } else if (top.kind === "deal") {
    body = <DealContainer id={top.id} />;
  } else if (top.kind === "start") {
    body = <StartContainer />;
  } else {
    body = <CreatorContainer />;
  }

  const variants = {
    enter: (d: 1 | -1) => (reduce ? { opacity: 0 } : { opacity: 0, x: d * 28 }),
    center: { opacity: 1, x: 0 },
    exit: (d: 1 | -1) => (reduce ? { opacity: 0 } : { opacity: 0, x: d * -28 }),
  };
  const transition = reduce ? { duration: 0.15 } : { type: "spring" as const, visualDuration: 0.32, bounce: 0 };
  const motionKey = auth ? `auth-${auth}` : topKey;
  const inPageBack = !supports(app, "back") && canGoBack(nav) && !auth;

  return (
    <ShellContext.Provider value={shell}>
      {/* The mock on a wide window: Telegram's header and bottom bar keep to the content column, as in the app. */}
      <div data-tg-root="" className={cn(fake && "flex h-dvh flex-col overflow-hidden md:mx-auto md:max-w-[560px] md:border-x md:border-stroke")}>
        {fake && <FakeHeader fake={fake} />}
        <div
          ref={scroller}
          data-tg-scroll=""
          className={cn("relative overflow-x-hidden overflow-y-auto overscroll-contain", fake ? "min-h-0 flex-1" : "h-(--tg-vh)")}
          style={
            fake
              ? undefined
              : {
                  paddingTop: "var(--tg-inset-top, 0px)",
                  paddingBottom: "var(--tg-inset-bottom, 0px)",
                  paddingLeft: "var(--tg-inset-left, 0px)",
                  paddingRight: "var(--tg-inset-right, 0px)",
                }
          }
        >
          <main id="main" className="mx-auto grid min-h-full w-full max-w-[560px] content-start gap-4 px-4 pt-4 pb-10 outline-none">
            {(mock || !online || inPageBack) && (
              <div className="grid gap-2">
                {mock && (
                  // The mock's "Sample data" line, as a small tag: the fake Telegram header already frames the page.
                  <p data-mock-banner="" className="inline-flex h-7 items-center gap-1.5 justify-self-start rounded-full border border-dashed border-stroke-strong px-2.5 text-label text-ink-2">
                    <Database aria-hidden className="size-3.5 text-ink" />
                    {t("states.sample")}
                  </p>
                )}
                {!online && (
                  <p role="status" className="glass-strong flex items-center gap-2 rounded-control px-3 py-2 text-small text-ink">
                    <WifiOff aria-hidden className="size-4 shrink-0" />
                    {t("states.offline")}
                  </p>
                )}
                {inPageBack && (
                  <Button variant="ghost" size="sm" className="-ml-2 justify-self-start" onClick={onBack}>
                    <ChevronLeft aria-hidden />
                    {t("a11y.back")}
                  </Button>
                )}
              </div>
            )}
            <div className="relative min-w-0">
              <AnimatePresence mode="popLayout" initial={false} custom={dir}>
                <motion.div
                  key={motionKey}
                  custom={dir}
                  variants={variants}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  transition={transition}
                  className="min-w-0"
                >
                  {body}
                </motion.div>
              </AnimatePresence>
            </div>
            {browser && mainSpec && !sheetOpen && <PageMainBar spec={mainSpec} />}
          </main>
        </div>
        {fake && <FakeBottomBar fake={fake} />}
        {fake && <FakeConfirm fake={fake} />}
      </div>
      <SettingsSheet
        open={settingsOpen}
        onOpenChange={(o) => {
          if (!o && settingsOpen) go({ type: "closeSheet" });
        }}
        testnet={me?.testnet ?? true}
        version={app?.version ?? "—"}
        onLang={(l) => {
          haptics.selection();
          setLang(l);
        }}
        onHow={() => me && openWeb(me.links.howItWorks)}
        onPrivacy={() => me && openWeb(me.links.privacy)}
      />
    </ShellContext.Provider>
  );
}
