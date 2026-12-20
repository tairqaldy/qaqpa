"use client";

// Tray (flow spec §1.4, §1.3 `tray`, job F4): the one overlay of the flow pages. Below 768 px it is a bottom
// sheet (components/ui/sheet.tsx: radius 28 on top, glass-strong, a 36×4 grabber, at most 88dvh, safe-area
// padding); from 768 px it is a centred 480 px dialog (components/ui/dialog.tsx). Both are Radix dialogs, so
// focus is trapped inside, Esc and a tap outside close it, and focus returns to the trigger. The close button
// is a full 44×44 target in the top-right corner. Inside <TraySheetOnly.Provider value> (the Mini App) it is a
// bottom sheet at every width.
//
// Motion `tray`: the sheet rises y 100% → 0 on the spring tokens of sheet.tsx and leaves in 180 ms; the dialog
// scales .98 → 1 with a fade in 180 ms ease-q. The amounts are set as tw-animate variables in `style`, so the
// reduced-motion rule in globals.css (`--tw-enter-translate-y: 0 !important` …) still wins: a fade only.

import { createContext, useContext, useRef, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { useT } from "@/lib/i18n";
import { common } from "@/lib/i18n/common";
import { cn } from "@/lib/utils";

export interface TrayProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  children: ReactNode;
  /** Actions pinned under the scrolling body (buttons, a link). */
  footer?: ReactNode;
  /** One sentence under the title, also read as the dialog's description. */
  description?: ReactNode;
  /** Extra classes for the scrolling body. */
  className?: string;
}

const DESKTOP = "(min-width: 768px)";

function subscribe(onChange: () => void) {
  const mq = window.matchMedia(DESKTOP);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

/** True from 768 px. The server and the first client render say false; a closed tray renders nothing anyway. */
export function useIsDesktop(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(DESKTOP).matches,
    () => false,
  );
}

/**
 * True inside the Telegram Mini App (components/tg/tg-app.tsx provides it): every tray stays a bottom sheet at any
 * width, because a sheet's action is Telegram's MainButton at the bottom of the window, far from a centred dialog.
 * A footer there runs to the sheet's bottom edge on a solid fill (the sheet's safe-area padding moves into it), so
 * no page text shows through the glass under the action. Without the provider nothing changes.
 */
export const TraySheetOnly = createContext(false);

/** The sheet-only footer: the safe-area padding, on the opaque colour of glass-strong (light: the page colour). */
const SHEET_ONLY_FOOT = "pb-[max(1rem,env(safe-area-inset-bottom))] bg-(--glass-strong-fallback) light:bg-(--bg)";

/** y 100% → 0 for the sheet (sheet.tsx alone slides 2.5rem). */
const SHEET_MOTION = { "--tw-enter-translate-y": "100%", "--tw-exit-translate-y": "100%" } as CSSProperties;
/** scale .98 → 1 + fade, 180 ms ease-q for the dialog (dialog.tsx alone uses .97 on the 520 ms spring). */
const DIALOG_MOTION = {
  "--tw-enter-scale": "0.98",
  "--tw-exit-scale": "0.98",
  "--tw-duration": "var(--dur-ui)",
  "--tw-ease": "var(--ease-q)",
} as CSSProperties;

/**
 * Trays are for reading: on the light theme the 72 % glass lets busy page content blur through behind body
 * text, so a tray's fill is denser there (90 % page colour); the blur and rim stay.
 */
const READ_FILL = "light:bg-[color-mix(in_srgb,var(--bg)_90%,transparent)]";

export function Tray({ open, onOpenChange, title, children, footer, description, className }: TrayProps) {
  const sheetOnly = useContext(TraySheetOnly);
  const desktop = useIsDesktop() && !sheetOnly;
  const t = useT(common);

  // On open, focus goes to the tray itself (tabIndex -1, no ring), so a screen reader starts at the title and
  // the first Tab reaches the close button; Radix keeps Tab inside. The tray has no Radix Trigger (it is
  // controlled), so Radix can't find the opener on close: remember it here and give focus back to it.
  const opener = useRef<HTMLElement | null>(null);
  const onOpenAutoFocus = (e: Event) => {
    e.preventDefault();
    const active = document.activeElement;
    opener.current = active instanceof HTMLElement && active !== document.body ? active : null;
    (e.currentTarget as HTMLElement | null)?.focus({ preventScroll: true });
  };
  const onCloseAutoFocus = (e: Event) => {
    e.preventDefault();
    const el = opener.current;
    opener.current = null;
    if (el?.isConnected) el.focus({ preventScroll: true });
  };

  const close = (Close: typeof DialogClose | typeof SheetClose) => (
    <Close asChild>
      <Button variant="ghost" size="icon" className="-my-1 -mr-2 size-11 shrink-0 rounded-full sm:size-11" aria-label={t("button.close")}>
        <XIcon aria-hidden className="size-5" />
      </Button>
    </Close>
  );

  const body = (
    // A scrolling body takes keyboard focus (Chrome), so it gets the house ring (2 px --focus), drawn inside: the
    // tray clips anything outside it.
    <div
      data-slot="tray-body"
      className={cn(
        "@container min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-solid focus-visible:outline-(--focus)",
        desktop && "px-6",
        className,
      )}
    >
      {children}
    </div>
  );
  // The sheet's own bottom padding already covers the safe area; the dialog needs its own. Sheet-only (the Mini
  // App): the footer takes the sheet's bottom padding, on a solid fill.
  const foot = footer ? (
    <div
      data-slot="tray-footer"
      className={cn("flex flex-col gap-3 border-t border-stroke px-5 pt-4", desktop && "flex-row justify-end px-6 pb-5", sheetOnly && SHEET_ONLY_FOOT)}
    >
      {footer}
    </div>
  ) : null;

  if (desktop) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          showCloseButton={false}
          {...(description ? {} : { "aria-describedby": undefined })}
          data-tray="dialog"
          onOpenAutoFocus={onOpenAutoFocus}
          onCloseAutoFocus={onCloseAutoFocus}
          style={DIALOG_MOTION}
          className={cn("flex max-h-[min(88dvh,760px)] w-[480px] max-w-[calc(100%-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[calc(100%-2rem)]", READ_FILL)}
        >
          <div className="flex items-start justify-between gap-3 px-6 pt-5 pb-4">
            <div className="grid min-w-0 gap-1.5 pt-1.5">
              <DialogTitle className="pr-0 text-h2">{title}</DialogTitle>
              {description && <DialogDescription className="text-small text-ink-2">{description}</DialogDescription>}
            </div>
            {close(DialogClose)}
          </div>
          {body}
          {foot}
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        {...(description ? {} : { "aria-describedby": undefined })}
        data-tray="sheet"
        onOpenAutoFocus={onOpenAutoFocus}
        onCloseAutoFocus={onCloseAutoFocus}
        style={SHEET_MOTION}
        className={cn(
          "gap-0 overflow-hidden outline-none data-[side=bottom]:max-h-[88dvh] data-[side=bottom]:pt-0",
          READ_FILL,
          sheetOnly && foot && "data-[side=bottom]:pb-0",
        )}
      >
        <div aria-hidden className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-stroke-strong" />
        <div className="flex items-start justify-between gap-3 px-5 pt-2 pb-3">
          <div className="grid min-w-0 gap-1.5 pt-2.5">
            <SheetTitle className="text-h2">{title}</SheetTitle>
            {description && <SheetDescription className="text-small text-ink-2">{description}</SheetDescription>}
          </div>
          {close(SheetClose)}
        </div>
        {body}
        {foot}
      </SheetContent>
    </Sheet>
  );
}
