import type { NextConfig } from "next";

// Until the API routes land, `next dev` runs on mock data by default.
// Set NEXT_PUBLIC_USE_MOCKS=0 to use the real /api; production builds use the real API unless told otherwise.
const useMocks = process.env.NEXT_PUBLIC_USE_MOCKS ?? (process.env.NODE_ENV === "production" ? "0" : "1");

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_USE_MOCKS: useMocks },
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
