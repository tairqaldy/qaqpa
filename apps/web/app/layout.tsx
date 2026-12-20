import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Geist, Geist_Mono } from "next/font/google";
import { Providers } from "@/components/providers";
import { getServerHealth } from "@/components/primitives/network-server";
import { SkipLink } from "@/components/shell/skip-link";
import { getRequestLang } from "@/lib/i18n/server";
import { common } from "@/lib/i18n/common";
import { makeT, type Lang } from "@/lib/i18n/core";
import "./globals.css";

// One family with Kazakh coverage: cyrillic-ext carries ә ғ қ ң ө ұ ү һ і.
const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin", "latin-ext", "cyrillic", "cyrillic-ext"],
  display: "swap",
});
// Mono is only for addresses, txids, memos and code: not preloaded, swaps in when ready.
const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin", "latin-ext", "cyrillic", "cyrillic-ext"],
  display: "swap",
  preload: false,
});

const OG_LOCALE: Record<Lang, string> = { en: "en_US", ru: "ru_RU", kk: "kk_KZ" };

/**
 * The default title and link preview, in the reader's language (lib/i18n/server.ts: ?lang, the cookie, then
 * Accept-Language), for pages with no metadata of their own (/d/sample, /join/*). No "safe deals": Kepil is a
 * custodial, unaudited escrow. <Document> below already reads the request, so this adds no dynamic work.
 */
export async function generateMetadata(): Promise<Metadata> {
  const lang = await getRequestLang();
  const t = makeT(common, lang);
  const title = t("meta.title");
  const description = t("meta.description");
  return {
    metadataBase: new URL(process.env.PUBLIC_BASE_URL || "http://localhost:3100"),
    title: { default: title, template: "%s · Qaqpa" },
    description,
    applicationName: "Qaqpa",
    openGraph: { type: "website", siteName: "Qaqpa", locale: OG_LOCALE[lang], title, description },
    twitter: { card: "summary_large_image" },
  };
}

export const viewport: Viewport = {
  // One colour, the default (dark) theme's; <ThemeColorSync> in providers.tsx switches it with the app theme.
  themeColor: "#0a0a0a",
  colorScheme: "dark light",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

/**
 * The language is known per request (lib/i18n/index.tsx explains the order), so <html> renders inside
 * <Suspense>: Cache Components accepts a request-time root this way, and the first HTML already has the
 * right <html lang> and words. The public health is read here too (memoized, 300 ms budget), so the coin
 * unit and the testnet / demo banners are right in the first HTML.
 */
async function Document({ children }: { children: React.ReactNode }) {
  const lang = await getRequestLang();
  // after the request data on purpose: from here the render is request-time, so the fetch is allowed
  const health = await getServerHealth();
  const t = makeT(common, lang);
  return (
    <html lang={lang} className={`dark ${geistSans.variable} ${geistMono.variable}`} suppressHydrationWarning>
      <body className="grain min-h-dvh">
        <SkipLink label={t("nav.skip")} />
        <Providers lang={lang} health={health}>
          {children}
        </Providers>
      </body>
    </html>
  );
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense>
      <Document>{children}</Document>
    </Suspense>
  );
}
