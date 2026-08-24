# Image de production du frontend Next.js (@saas/web).
# NEXT_PUBLIC_* sont injectés au build (voir le job `docker` du CI).

FROM node:22-alpine AS deps

RUN apk add --no-cache git

WORKDIR /app

COPY package.json package-lock.json .npmrc ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY packages/shared-auth/package.json packages/shared-auth/package.json
COPY packages/config/package.json packages/config/package.json

RUN npm ci --no-audit --no-fund

FROM deps AS build

ARG NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL

COPY tsconfig.base.json ./
COPY apps apps
COPY packages packages

# @saas/shared must be built first: apps/web resolves it via its dist/ output.
RUN npm run build -w @saas/shared
RUN npm run build -w @saas/web

FROM node:22-alpine AS runtime

ENV NODE_ENV=production

WORKDIR /app

RUN addgroup -S nodejs && adduser -S -G nodejs nodejs

COPY package.json package-lock.json .npmrc ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY packages/shared-auth/package.json packages/shared-auth/package.json
COPY packages/config/package.json packages/config/package.json

RUN npm ci --omit=dev --no-audit --no-fund

COPY --from=build /app/apps/web/.next apps/web/.next
COPY --from=build /app/apps/web/next.config.mjs apps/web/next.config.mjs
COPY --from=build /app/packages packages

USER nodejs

EXPOSE 3000

CMD ["npm", "run", "start", "-w", "@saas/web"]
