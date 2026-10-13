# syntax=docker/dockerfile:1

FROM node:22-alpine AS build
WORKDIR /app

RUN apk add --no-cache python3 make g++

# Copier les manifests des workspaces (tous)
COPY package.json package-lock.json .npmrc ./
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json
COPY apps/search/package.json ./apps/search/package.json
COPY packages/shared/package.json ./packages/shared/package.json
COPY packages/shared-auth/package.json ./packages/shared-auth/package.json
COPY packages/config/package.json ./packages/config/package.json

RUN npm ci --no-audit --no-fund

# Copier le code source
COPY tsconfig.base.json ./
COPY apps apps
COPY packages packages

# Builder les dépendances internes puis l'app search
RUN npm run build -w @saas/shared
RUN npm run build -w @saas/shared-auth
RUN npm run build -w @saas/search

FROM node:22-alpine AS prod
WORKDIR /app

ENV NODE_ENV=production

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nodejs

# Copier les manifests pour installer uniquement les deps prod
COPY package.json package-lock.json .npmrc ./
COPY apps/search/package.json ./apps/search/package.json
COPY packages/shared/package.json ./packages/shared/package.json
COPY packages/shared-auth/package.json ./packages/shared-auth/package.json
COPY packages/config/package.json ./packages/config/package.json

RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

# Copier les artefacts buildés
COPY --from=build /app/apps/search/dist ./apps/search/dist
COPY --from=build /app/packages/shared/dist ./packages/shared/dist
COPY --from=build /app/packages/shared-auth/dist ./packages/shared-auth/dist

USER nodejs

EXPOSE 3003

HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "require('http').get('http://127.0.0.1:3003/api/v1/metrics', (r)=>{process.exit(r.statusCode>=200&&r.statusCode<500?0:1)}).on('error', ()=>process.exit(1))"

CMD ["node", "apps/search/dist/main.js"]
