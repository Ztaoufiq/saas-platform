# Image de production de l'API NestJS (@saas/api).
# Multi-stage : build TypeScript puis runtime lean avec dépendances de prod.

FROM node:22-alpine AS build

RUN apk add --no-cache git

WORKDIR /app

COPY package.json package-lock.json .npmrc ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY packages/shared-auth/package.json packages/shared-auth/package.json
COPY packages/config/package.json packages/config/package.json

RUN npm ci --no-audit --no-fund

COPY tsconfig.base.json ./
COPY apps apps
COPY packages packages

# @saas/shared and @saas/shared-auth must be built first: apps/api resolves
# them via their dist/ output.
RUN npm run build -w @saas/shared
RUN npm run build -w @saas/shared-auth
RUN npm run build -w @saas/api
# Compile migration artifacts (TypeORM JS + data-source) for the runtime
# migration job/command. Sources are not copied to the runtime image.
RUN cd apps/api && ../../node_modules/.bin/tsc -p tsconfig.cli.json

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

COPY --from=build /app/apps/api/dist apps/api/dist
COPY --from=build /app/apps/api/dist-migrations apps/api/dist-migrations
COPY --from=build /app/apps/api/scripts apps/api/scripts
COPY --from=build /app/packages packages

USER nodejs

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=3s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3001/api/docs').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"

CMD ["node", "apps/api/dist/main.js"]
