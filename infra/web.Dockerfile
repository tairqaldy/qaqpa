# Qaqpa web (Next.js 16). Build from the repo root: docker build -f infra/web.Dockerfile .
# infra/web.Dockerfile.dockerignore keeps .env files, .secrets, data and host node_modules out of the context.
# next.config.ts has no `output: "standalone"`, so the runtime image carries the web's production node_modules.
# With standalone (one line in next.config.ts, owned by the web) the last stage could copy .next/standalone instead.
ARG NODE_IMAGE=node:22-slim@sha256:c88745c2d38bc82ba20d2bdfdb18423b1d2b8968dbcfc6dbae140044ed14b31e

FROM ${NODE_IMAGE} AS base
WORKDIR /app
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/

FROM base AS build
RUN pnpm install --frozen-lockfile --filter web
COPY apps/web apps/web
# Fixed at build: the /api rewrite target (routes-manifest.json) and metadataBase (absolute links in the page head).
# Changing the public URL means rebuilding this image.
ARG API_HOST=server
ARG API_PORT=3101
ARG PUBLIC_BASE_URL=http://localhost:3100
ENV API_HOST=$API_HOST API_PORT=$API_PORT PUBLIC_BASE_URL=$PUBLIC_BASE_URL NEXT_PUBLIC_USE_MOCKS=0 NODE_ENV=production
RUN pnpm --filter web build && rm -rf apps/web/.next/cache

FROM base AS prod-deps
RUN pnpm install --frozen-lockfile --prod --filter web

FROM ${NODE_IMAGE}
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_USE_MOCKS=0
WORKDIR /app
# Code and packages stay owned by root (read-only for the app); only .next is the node user's (runtime cache).
COPY --from=prod-deps /app/node_modules node_modules
COPY --from=prod-deps /app/apps/web/node_modules apps/web/node_modules
COPY apps/web/package.json apps/web/next.config.ts apps/web/
COPY apps/web/public apps/web/public
COPY --from=build --chown=node:node /app/apps/web/.next apps/web/.next
USER node
WORKDIR /app/apps/web
EXPOSE 3000
# package.json's start script binds 127.0.0.1, which the edge container cannot reach. 0.0.0.0 here is the container's
# own interface; compose publishes only the edge.
CMD ["node_modules/.bin/next", "start", "-H", "0.0.0.0", "-p", "3000"]
