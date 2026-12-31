
# syntax=docker/dockerfile:1

# 1. 공통 기반 이미지
FROM node:24-bookworm-slim AS base

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"

RUN corepack enable

WORKDIR /app

# 2. 의존성 설치
FROM base AS deps

COPY package.json pnpm-lock.yaml ./

RUN pnpm approve-builds @scarf/scarf protobufjs && pnpm install --frozen-lockfile

# 3. NestJS 빌드
FROM deps AS build

COPY . .

RUN pnpm build

# 4. 운영 의존성만 설치
FROM base AS prod-deps

COPY package.json pnpm-lock.yaml ./

RUN pnpm approve-builds @scarf/scarf protobufjs && pnpm install --prod --frozen-lockfile
# 5. 최종 실행 이미지
FROM node:24-bookworm-slim AS runner

ENV NODE_ENV=production
ENV PORT=3000

WORKDIR /app

# 비루트 사용자로 실행
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json ./

USER node

EXPOSE 3000

CMD ["node", "dist/main.js"]
