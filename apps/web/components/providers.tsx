"use client";

import { useEffect } from "react";
import { ThemeProvider, useTheme } from "next-themes";
import { MotionConfig } from "motion/react";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { NetworkProvider } from "@/components/primitives/network";
import { LangProvider, useT, type Lang } from "@/lib/i18n";
import { common } from "@/lib/i18n/common";
import type { PublicHealthDTO } from "@/lib/dto";

/** Browser chrome colour (mobile address bar) follows the app's theme, not the OS scheme. */
export const THEME_COLOR = { dark: "#0a0a0a", light: "#fafaf9" } as const;

function ThemeColorSync() {
  const { resolvedTheme } = useTheme();
  useEffect(() => {
    const color = resolvedTheme === "light" ? THEME_COLOR.light : THEME_COLOR.dark;
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "theme-color";
      document.head.appendChild(meta);
    }
    meta.content = color;
  }, [resolvedTheme]);
  return null;
}

/** sonner names its region "Notifications alt+T" in English by default: the name follows the page's language. */
function LocalToaster() {
  const t = useT(common);
  return <Toaster position="top-center" containerAriaLabel={t("nav.notifications")} />;
}

export function Providers({ lang, health = null, children }: { lang: Lang; health?: PublicHealthDTO | null; children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="dark" themes={["dark", "light"]} enableSystem={false} disableTransitionOnChange>
      <ThemeColorSync />
      <LangProvider lang={lang}>
        <NetworkProvider initial={health}>
          {/* "user": motion follows prefers-reduced-motion everywhere */}
          <MotionConfig reducedMotion="user">
            <TooltipProvider delayDuration={250}>
              {children}
              <LocalToaster />
            </TooltipProvider>
          </MotionConfig>
        </NetworkProvider>
      </LangProvider>
    </ThemeProvider>
  );
}
