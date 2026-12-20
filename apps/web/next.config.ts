import type { NextConfig } from "next";

// `next dev` runs on mock data unless NEXT_PUBLIC_USE_MOCKS=0 (then /api goes to apps/server).
// Production builds use the real API unless told otherwise.
const useMocks = process.env.NEXT_PUBLIC_USE_MOCKS ?? (process.env.NODE_ENV === "production" ? "0" : "1");
const isDev = process.env.NODE_ENV === "development";

// The API is apps/server (Hono). The browser calls same-origin /api and Next proxies it there,
// so no CORS: API_HOST and API_PORT are the server's own settings (.env.example). A web host that reaches the API
// over the internet (Vercel through a tunnel, docs/production.md) sets API_ORIGIN, a full URL, instead.
// Next listens on 127.0.0.1 only (package.json), so the one way in is the TLS proxy (Caddy), which
// sets X-Forwarded-For; Next passes that header through to the API unchanged (see docs/deploy.md).
const apiOrigin = (process.env.API_ORIGIN || `http://${process.env.API_HOST || "127.0.0.1"}:${process.env.API_PORT || "3101"}`).replace(/\/+$/, "");

/**
 * Who may frame the app. Default: nobody (clickjacking). A Telegram Mini App deployment (docs/production.md,
 * item 8) sets FRAME_ANCESTORS="https://web.telegram.org" so Telegram Web can host it; the native Telegram
 * apps use a webview, not a frame, and need nothing. Space-separated origins, no wildcards beyond https:.
 */
const frameAncestors = (process.env.FRAME_ANCESTORS || "")
  .split(/\s+/)
  .filter((o) => /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(o))
  .join(" ");

/**
 * Content Security Policy without nonces (Next's documented pattern for apps that don't need them).
 * Nonces would need every page to render per request and they don't work with partial prerendering
 * (node_modules/next/dist/docs/app/guides/content-security-policy.md). The admin token lives in
 * sessionStorage, so the rule that keeps XSS out matters: React escapes everything, and the only
 * dangerouslySetInnerHTML is the QR code's SVG, generated locally from our own payment URI.
 * - scripts: our own bundles plus Next's inline RSC payload scripts; eval only in dev (React refresh).
 * - styles: inline styles are used by motion, radix and the coin.
 * - img: data: and blob: for the QR, the glass refraction map and coin textures.
 * - connect: same origin (/api, coin assets); blob:/data: for three.js loaders; ws: for dev HMR.
 * - worker: blob: in case three.js or the coin moves work off the main thread.
 * - fonts are self-hosted by next/font.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self' blob: data:${isDev ? " ws: wss:" : ""}`,
  "worker-src 'self' blob:",
  "media-src 'self' blob: data:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  frameAncestors ? `frame-ancestors 'self' ${frameAncestors}` : "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  // X-Frame-Options can't list origins; CSP frame-ancestors decides when Telegram Web may frame us.
  ...(frameAncestors ? [] : [{ key: "X-Frame-Options", value: "DENY" }]),
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), hid=(), bluetooth=(), clipboard-write=(self)",
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  // Ignored by browsers over plain http (local dev); effective behind the TLS proxy.
  ...(isDev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }]),
];

/**
 * The Telegram Mini App, /tg (.loop/web/miniapp-spec.md §2.1, §5.5): the same headers, except that Telegram's
 * SDK script may load from telegram.org and Telegram Web may frame the page (CSP frame-ancestors; no
 * X-Frame-Options, which can't name an origin). The native Telegram apps use a webview, not a frame.
 */
const tgCsp = csp
  .split("; ")
  .map((d) => {
    if (d.startsWith("script-src ")) return `script-src 'self' 'unsafe-inline' https://telegram.org${isDev ? " 'unsafe-eval'" : ""}`;
    if (d.startsWith("frame-ancestors ")) return "frame-ancestors 'self' https://web.telegram.org";
    return d;
  })
  .join("; ");

const tgHeaders = securityHeaders
  .filter((h) => h.key !== "X-Frame-Options")
  .map((h) => (h.key === "Content-Security-Policy" ? { key: h.key, value: tgCsp } : h));

const nextConfig: NextConfig = {
  // The "N" badge in dev would show up in screenshots and the demo video.
  devIndicators: false,
  env: { NEXT_PUBLIC_USE_MOCKS: useMocks },
  poweredByHeader: false,
  // No next/image in the app. Off, /_next/image answers 404 and never makes its header-less internal request, which
  // would reach /api/admin, /api/demo and POST routes through the /api rewrite past the edge rules (WEB-1).
  images: { unoptimized: true },
  async headers() {
    return [
      // Every path but /tg and /tg/…: /tgx and /styleguide/tg still get the strict rule.
      { source: "/:path((?!tg(?:/|$)).*)", headers: securityHeaders },
      { source: "/tg", headers: tgHeaders },
      { source: "/tg/:path*", headers: tgHeaders },
    ];
  },
  async rewrites() {
    return useMocks === "1" ? [] : [{ source: "/api/:path*", destination: `${apiOrigin}/api/:path*` }];
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
