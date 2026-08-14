# Stack technique

## Monorepo

- **npm workspaces** : `apps/*` et `packages/*`.
- `packages/shared` (@saas/shared) : constantes et types partagés entre
  frontend et backend.
- `packages/config` (@saas/config) : tsconfig et config ESLint partagés.

## Frontend — `apps/web`

- **Next.js 15** (App Router), **React 19**, TypeScript strict.
- Authentification : cookie `access_token` (httpOnly), redirection OAuth2.
- Build : `next build`.

## Backend — `apps/api`

- **NestJS 11**, TypeScript, Swagger.
- **Clean Architecture** : `core/` (domain + application + errors),
  `infra/` (adaptateurs), `modules/` (composition root), `common/`.
- **PostgreSQL** via TypeORM (tenants, users).
- **MongoDB/DocumentDB** via Mongoose (audit logs).
- **Redis** : cache (`@nestjs/cache-manager` + Keyv/`@keyv/redis`) et files
  (BullMQ : `audit`, `email`).
- **Auth** : OAuth2 Authorization Code + JWT (`passport-jwt`).
- Préfixe API : `/api/v1` ; Swagger sur `/api/docs`.

## Infra (production)

- **AWS** via Terraform : VPC, EKS, RDS PostgreSQL, DocumentDB, ElastiCache
  Redis, S3, ECR.
- **Helm** : déploiement des applications sur EKS.
- **GitLab CI** : pipeline d'intégration et de déploiement.

## Outillage

- Node.js >= 22, npm >= 10.
- Docker Compose local : postgres 16, mongo 7, redis 7.
- GitLab : `.gitlab-ci.yml`.
