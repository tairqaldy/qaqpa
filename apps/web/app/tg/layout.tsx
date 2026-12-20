// /tg: the Telegram Mini App (.loop/web/miniapp-spec.md §5.1). No public shell: Telegram draws the header and
// the bottom bar. Not indexed. The root <div data-tg> scopes the Mini App's own CSS (toasts, overscroll).

import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  // Absolute: the root template ("%s · Qaqpa") would read "Qaqpa · Qaqpa".
  title: { absolute: "Qaqpa" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // No pinch zoom inside Telegram's webview: the chrome and the layout are made for 1:1 (text still scales
  // with the system font size).
  maximumScale: 1,
  viewportFit: "cover",
};

export default function TgLayout({ children }: { children: React.ReactNode }) {
  return (
    <div data-tg="" className="min-h-dvh">
      {children}
    </div>
  );
}
