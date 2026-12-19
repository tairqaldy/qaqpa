import { defineConfig } from "vitest/config";

// `pnpm test` runs both projects; `vitest run --project core` or `--project web` runs one (CI runs them in separate jobs).
// The web project is apps/web/vitest.config.ts as it is, so `pnpm --filter web test` gives the same result.
export default defineConfig({
  test: {
    reporters: ["dot"],
    // Vitest 3 reads pool options only here at the root, not inside a project: at most 2 test processes in all.
    pool: "forks",
    poolOptions: { forks: { maxForks: 2 } },
    projects: [
      {
        test: {
          name: "core",
          include: ["packages/*/test/**/*.test.ts", "apps/server/test/**/*.test.ts"],
          environment: "node",
          pool: "forks",
        },
      },
      "apps/web/vitest.config.ts",
    ],
  },
});
