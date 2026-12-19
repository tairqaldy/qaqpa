import type { NextConfig } from "next";

// Until the API routes land, `next dev` runs on mock data by default.
// Set NEXT_PUBLIC_USE_MOCKS=0 to use the real /api; production builds use the real API unless told otherwise.
const useMocks = process.env.NEXT_PUBLIC_USE_MOCKS ?? (process.env.NODE_ENV === "production" ? "0" : "1");

// The API is apps/server (Hono). The browser calls same-origin /api and Next proxies it there,
// so no CORS and no extra env: API_HOST and API_PORT are the server's own settings (.env.example).
const apiOrigin = `http://${process.env.API_HOST || "127.0.0.1"}:${process.env.API_PORT || "3101"}`;

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_USE_MOCKS: useMocks },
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
