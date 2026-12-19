# Qaqpa server (API + bot + jobs). Build from the repo root: docker build -f infra/Dockerfile .
FROM node:22-slim
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/core/package.json packages/core/
COPY apps/server/package.json apps/server/
RUN pnpm install --frozen-lockfile --filter @qaqpa/server...
COPY packages/core packages/core
COPY apps/server apps/server
ENV NODE_ENV=production API_HOST=0.0.0.0 DATABASE_PATH=/data/qaqpa.db
VOLUME /data
EXPOSE 3101
USER node
WORKDIR /app/apps/server
CMD ["node", "--no-warnings=ExperimentalWarning", "--import", "tsx", "src/main.ts"]
