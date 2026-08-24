# SaaS Monorepo

Plateforme **SaaS multi-tenant** (isolation par `tenantId`) en monorepo
npm workspaces. Backend NestJS en Clean Architecture, frontend Next.js,
bases PostgreSQL + MongoDB, cache/files Redis.

## Architecture

| Dossier           | Techno        | Rôle                                                        |
| ----------------- | ------------- | ----------------------------------------------------------- |
| `apps/api`        | NestJS 11     | API REST (`/api/v1`, Swagger `/api/docs`), Clean Architecture (`core/`, `infra/`, `modules/`) |
| `apps/web`        | Next.js 15    | Frontend App Router (login OAuth2, callback, dashboard protégé) |
| `packages/shared` | TypeScript    | Constantes et types partagés frontend / backend             |
| `packages/shared-auth` | TypeScript | Validation JWT + isolation tenant, framework-free (réutilisable par de futurs services) |
| `packages/config` | TypeScript    | Configurations tsconfig et ESLint partagées                 |

## Prérequis

- Node.js >= 22, npm >= 10
- Docker (bases locales : PostgreSQL 16, MongoDB 7, Redis 7)

## Démarrage rapide

```bash
docker compose up -d postgres mongo redis
npm install
npm run dev
```

- Web : http://localhost:3000
- API : http://localhost:3001/api/v1
- Swagger : http://localhost:3001/api/docs

## Commandes utiles

| Commande           | Description                                    |
| ------------------ | ---------------------------------------------- |
| `npm run dev`      | Démarre API + Web en parallèle                 |
| `npm run lint`     | ESLint (packages + api + web)                  |
| `npm run typecheck`| TypeScript `--noEmit` (packages + api + web)   |
| `npm test`         | Tests unitaires (packages + API)               |
| `npm run test:e2e` | Tests e2e (API, bases requises)                |
| `npm run build`    | Build de production (packages + API + Web)     |

## Configuration

- Copier `apps/api/.env.example` vers `apps/api/.env` et
  `apps/web/.env.example` vers `apps/web/.env`.
- Variables essentielles : `JWT_SECRET` (>= 16 caractères, différente par
  environnement), `OAUTH_CLIENT_ID`, `OAUTH_CLIENT_SECRET` et les URL OAuth2.
- Aucun secret n'est commité : tout passe par variables d'environnement
  (voir `.opencode/rules/security.md`).

## Tests

- Unitaires : `npm test` (use cases + services, mocks uniquement).
- E2E : `npm run test:e2e` (nécessite postgres/mongo/redis actifs).
- Scénarios et harnais de tests :
  [`.opencode/tests/scenarios/`](.opencode/tests/scenarios/) et
  [`.opencode/harness.md`](.opencode/harness.md).

## Structure du repo

```
├── apps/
│   ├── api/          # API NestJS (core/, infra/, modules/, common/)
│   └── web/          # Frontend Next.js (App Router)
├── packages/
│   ├── config/       # tsconfig / ESLint partagés
│   ├── shared/       # constantes & types partagés
│   └── shared-auth/  # validation JWT + isolation tenant (framework-free)
├── infra/
│   ├── terraform/    # Infrastructure AWS (EKS, RDS, DocumentDB, Redis, S3, ECR)
│   └── helm/         # Charts Helm (api, web)
├── docker/           # Dockerfiles de production (api, web)
├── .gitlab-ci.yml    # Pipeline CI/CD
└── docker-compose.yml# Dépendances locales (postgres, mongo, redis)
```

## CI/CD et déploiement

- **CI/CD** : [`.gitlab-ci.yml`](.gitlab-ci.yml) — lint, tests unitaires et
  e2e, build, puis build + push ECR sur `main`.
- **Infrastructure** : [`infra/terraform`](infra/terraform/README.md) — VPC,
  EKS, RDS PostgreSQL 16, DocumentDB, ElastiCache Redis, S3, ECR.
- **Déploiement** : [`infra/helm`](infra/helm/README.md) — charts `api` et
  `web`, secrets via AWS Secrets Manager + EKS Secrets Store CSI.
- Images de production : `docker/api/Dockerfile` et `docker/web/Dockerfile`.
