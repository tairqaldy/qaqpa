# Qaqpa server (API + bot + jobs). Build from the repo root: docker build -f infra/Dockerfile .
# infra/Dockerfile.dockerignore keeps node_modules, local databases, .env files and .secrets out of the build.
# node:22-slim, pinned (the index digest, as in web.Dockerfile; checked 19 Dec with docker buildx imagetools inspect).
FROM node:22-slim@sha256:c88745c2d38bc82ba20d2bdfdb18423b1d2b8968dbcfc6dbae140044ed14b31e
WORKDIR /app
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/core/package.json packages/core/
COPY apps/server/package.json apps/server/
# The server and its workspace dependencies, plus the root project: tsx, which runs the TypeScript at start,
# is a root devDependency, and `--filter @qaqpa/server...` alone leaves the root out.
RUN pnpm install --frozen-lockfile --filter "@qaqpa/server..." --filter .
COPY packages/core packages/core
COPY apps/server apps/server
ENV NODE_ENV=production API_HOST=0.0.0.0 DATABASE_PATH=/data/qaqpa.db
# The SQLite folder must belong to the runtime user. Create it before VOLUME: a new named volume copies
# this owner, and changes made after VOLUME would be discarded.
RUN mkdir -p /data && chown node:node /data
VOLUME /data
EXPOSE 3101
USER node
WORKDIR /app/apps/server
CMD ["node", "--no-warnings=ExperimentalWarning", "--import", "tsx", "src/main.ts"]
