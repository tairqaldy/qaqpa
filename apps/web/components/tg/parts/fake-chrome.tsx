"use client";

// Telegram's chrome in mock mode (.loop/web/miniapp-spec.md §5.2): the header (Back or Close, the title, ⋯) and
// the bottom bar (SecondaryButton above MainButton), drawn from the fake WebApp's state so the bridge is tested
// for real. Both sit outside the app's viewport, as in Telegram: the header above it, the bar below it.
// Sheets (Radix) treat a press outside them as "close". Telegram's real buttons are not in the page, so the
// fake ones stop their pointerdown from reaching the document: tapping Back while a sheet is open closes it the way
// Telegram's Back does. A sheet's own action is not on this bar: the app puts it in the sheet's footer, where the
// keyboard reaches it (components/tg/tg-app.tsx), and hides MainButton meanwhile. FakeConfirm draws showConfirm's
// OK / Cancel window (Telegram's own popup on a phone).

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronLeft, Loader2, MoreHorizontal, Vibrate, X } from "lucide-react";
import { useT } from "@/lib/i18n";
import { tg } from "@/lib/i18n/tg";
import type { FakeButtonState, FakeChromeState, FakeWebApp } from "@/lib/tg/mock";
import { cn } from "@/lib/utils";

export const FAKE_HEADER_PX = 56;

function useFakeState(fake: FakeWebApp): FakeChromeState {
  return useSyncExternalStore(fake.subscribe, fake.getState, fake.getState);
}

/** Keeps Radix's "pointer down outside" from seeing presses on Telegram's (fake) chrome. */
function useOutsideOfPage<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const stop = (e: Event) => e.stopPropagation();
    el.addEventListener("pointerdown", stop);
    return () => el.removeEventListener("pointerdown", stop);
  }, []);
  return ref;
}

const MOCK_CSS = `html[data-tg-mock] [data-slot="sheet-content"][data-side="bottom"]{bottom:var(--tg-mock-bar,0px);max-height:calc(100dvh - ${FAKE_HEADER_PX + 12}px - var(--tg-mock-bar,0px))}
html[data-tg-mock] [data-slot="sheet-overlay"]{top:${FAKE_HEADER_PX}px;bottom:var(--tg-mock-bar,0px)}`;

export function FakeHeader({ fake }: { fake: FakeWebApp }) {
  const t = useT(tg);
  const s = useFakeState(fake);
  const ref = useOutsideOfPage<HTMLElement>();
  // <header> and <footer>: Telegram's bars are the page's banner and its bottom bar, landmarks next to <main>.
  return (
    <header
      ref={ref}
      data-fake-chrome="header"
      style={{ backgroundColor: s.headerColor ?? undefined, height: FAKE_HEADER_PX, pointerEvents: "auto" }}
      className="relative z-[60] grid shrink-0 grid-cols-[1fr_auto_1fr] items-center border-b border-stroke px-2 text-ink"
    >
      <style href="qaqpa-tg-mock" precedence="default">
        {MOCK_CSS}
      </style>
      <div className="flex items-center">
        {s.back ? (
          <ChromeButton onPress={() => fake.press("back")} label={t("a11y.back")}>
            <ChevronLeft aria-hidden className="size-6" strokeWidth={2.25} />
            <span className="text-ui font-medium">{t("a11y.back")}</span>
          </ChromeButton>
        ) : (
          <span aria-hidden className="inline-flex h-11 items-center gap-1 px-2 text-ui font-medium text-ink-2">
            <X className="size-5" strokeWidth={2.25} />
            {t("a11y.close")}
          </span>
        )}
      </div>
      <div className="grid justify-items-center leading-tight">
        <span className="text-ui font-semibold">Qaqpa</span>
        <span className="text-[0.6875rem] text-ink-3">{t("fake.subtitle")}</span>
      </div>
      <div className="flex items-center justify-end gap-1">
        <HapticPing haptic={s.haptic} />
        <ChromeButton onPress={() => fake.press("settings")} label={t("a11y.settings")} disabled={!s.settings} square>
          <MoreHorizontal aria-hidden className="size-6" />
        </ChromeButton>
      </div>
    </header>
  );
}

function ChromeButton({
  onPress,
  label,
  disabled,
  square,
  children,
}: {
  onPress: () => void;
  label: string;
  disabled?: boolean;
  square?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onPress}
      className={cn(
        "inline-flex h-11 items-center gap-0.5 rounded-full text-ink transition-opacity duration-(--dur-press) active:opacity-60 disabled:opacity-35",
        square ? "w-11 justify-center" : "pr-3 pl-1",
      )}
    >
      {children}
    </button>
  );
}

/** A short-lived tag that shows which haptic the app just asked for (impact, success, warning …). */
function HapticPing({ haptic }: { haptic: FakeChromeState["haptic"] }) {
  const [gone, setGone] = useState<number | null>(null);
  useEffect(() => {
    if (!haptic) return;
    const id = setTimeout(() => setGone(haptic.at), 1100);
    return () => clearTimeout(id);
  }, [haptic]);
  const shown = haptic && gone !== haptic.at ? haptic : null;
  return (
    <AnimatePresence>
      {shown && (
        <motion.span
          key={shown.at}
          role="status"
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0 }}
          transition={{ type: "spring", visualDuration: 0.18, bounce: 0.3 }}
          className="glass-strong inline-flex h-6 items-center gap-1 rounded-full px-2 text-[0.6875rem] text-ink-2"
        >
          <Vibrate aria-hidden className="size-3" />
          {shown.kind.split(":").pop()}
        </motion.span>
      )}
    </AnimatePresence>
  );
}

function BarButton({ state, onPress, secondary }: { state: FakeButtonState; onPress: () => void; secondary?: boolean }) {
  const custom = state.color && !secondary;
  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={onPress}
      aria-disabled={!state.active || state.progress || undefined}
      aria-busy={state.progress || undefined}
      data-fake-button={secondary ? "secondary" : "main"}
      style={custom ? { backgroundColor: state.color!, color: state.textColor ?? undefined } : undefined}
      className={cn(
        "relative grid h-12 w-full place-items-center rounded-[12px] px-4 text-[0.9375rem] font-semibold tracking-[-0.005em]",
        "transition-[opacity,scale] duration-(--dur-press) ease-q active:scale-[0.985]",
        !custom && (secondary ? "border border-(--glass-border) bg-glass-strong text-ink" : "bg-ink text-ink-inverse"),
        (!state.active || state.progress) && "active:scale-100",
        !state.active && !state.progress && "opacity-50",
      )}
    >
      <span className={cn("col-start-1 row-start-1 truncate", state.progress && "invisible")}>{state.text}</span>
      {state.progress && <Loader2 aria-hidden className="col-start-1 row-start-1 size-5 animate-spin" />}
    </button>
  );
}

export function FakeBottomBar({ fake }: { fake: FakeWebApp }) {
  const s = useFakeState(fake);
  const ref = useOutsideOfPage<HTMLElement>();
  const show = s.main.visible || s.secondary.visible;

  useEffect(() => {
    const el = ref.current;
    const root = document.documentElement;
    if (!el) return;
    const sync = () => root.style.setProperty("--tg-mock-bar", `${show ? el.offsetHeight : 0}px`);
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.style.removeProperty("--tg-mock-bar");
    };
  }, [ref, show]);

  return (
    <footer
      ref={ref}
      data-fake-chrome="bottom-bar"
      hidden={!show}
      style={{ backgroundColor: s.bottomBarColor ?? undefined, pointerEvents: "auto" }}
      className="relative z-[60] grid shrink-0 gap-2 border-t border-stroke px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]"
    >
      {s.secondary.visible && <BarButton secondary state={s.secondary} onPress={() => fake.press("secondary")} />}
      {s.main.visible && <BarButton state={s.main} onPress={() => fake.press("main")} />}
    </footer>
  );
}

/** showConfirm's window: Telegram draws it natively; the mock draws it over the whole fake. */
export function FakeConfirm({ fake }: { fake: FakeWebApp }) {
  const t = useT(tg);
  const s = useFakeState(fake);
  const ref = useOutsideOfPage<HTMLDivElement>();
  const ok = useRef<HTMLButtonElement>(null);
  const open = s.confirm !== null;
  useEffect(() => {
    if (!open) return;
    ok.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        fake.answerConfirm(false);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, fake]);
  return (
    <AnimatePresence>
      {s.confirm && (
        <motion.div
          ref={ref}
          key="confirm"
          data-fake-chrome="confirm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-[80] grid place-items-center bg-black/45 px-10"
        >
          <motion.div
            role="alertdialog"
            aria-modal="true"
            aria-describedby="fake-confirm-message"
            initial={{ scale: 1.06, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.98, opacity: 0 }}
            transition={{ type: "spring", visualDuration: 0.22, bounce: 0.18 }}
            className="w-full max-w-[290px] overflow-hidden rounded-[14px] border border-(--glass-border) bg-surface-2 text-center text-ink shadow-2xl"
          >
            <p id="fake-confirm-message" className="px-5 pt-5 pb-4 text-[0.9375rem] leading-snug text-pretty">
              {s.confirm.message}
            </p>
            <div className="grid grid-cols-2 border-t border-stroke">
              <button
                type="button"
                onClick={() => fake.answerConfirm(false)}
                className="h-11 text-[0.9375rem] text-ink-2 outline-none transition-colors focus-visible:bg-glass-strong active:bg-glass-strong"
              >
                {t("a11y.cancel")}
              </button>
              <button
                ref={ok}
                type="button"
                onClick={() => fake.answerConfirm(true)}
                className="h-11 border-l border-stroke text-[0.9375rem] font-semibold text-ink outline-none transition-colors focus-visible:bg-glass-strong active:bg-glass-strong"
              >
                {t("a11y.ok")}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
