# Stack technique

## Monorepo

- **npm workspaces** : `apps/*` et `packages/*`.
- `packages/shared` (@saas/shared) : constantes et types partagés entre
  frontend et backend.
- `packages/shared-auth` (@saas/shared-auth) : validation des claims JWT et
  règle d'isolation tenant, 100 % framework-free (réutilisable par de futurs
  services).
- `packages/config` (@saas/config) : tsconfig et config ESLint partagés.

## Frontend — `apps/web`

- **Next.js 15** (App Router), **React 19**, TypeScript strict.
- Authentification : cookie `access_token` (httpOnly), redirection OAuth2.
- Tests : **Vitest** + jsdom + @testing-library/react.
- Build : `next build`.

## Backend — `apps/api`

- **NestJS 11**, TypeScript, Swagger.
- **Clean Architecture** : `core/` (domain + application + errors),
  `infra/` (adaptateurs), `modules/` (composition root), `common/`.
- **PostgreSQL** via TypeORM (tenants, users).
- **MongoDB/DocumentDB** via Mongoose (audit logs).
- **Redis** : cache (`@nestjs/cache-manager` + Keyv/`@keyv/redis`) et files
  (BullMQ : `audit`, `email`, `events`).
- **Auth** : OAuth2 Authorization Code + JWT (`passport-jwt`) ; logique de
  validation partagée dans `packages/shared-auth`.
- **Email** : `SmtpEmailSender` (nodemailer) avec fallback `LoggerEmailSender`,
  config SMTP optionnelle (`SMTP_HOST`).
- **Événements domaine** : port `DomainEventPublisher` + file `events`
  (`user.registered`, `project.created`).
- **Rate limiting** : garde global `@nestjs/throttler` (IP, kill-switch
  `THROTTLE_ENABLED`, `TRUST_PROXY` pour les proxies).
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
