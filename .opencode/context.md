# Contexte global du projet

## Mission

Construire une plateforme **SaaS multi-tenant** en Clean Architecture :

- **Frontend** : Next.js (App Router, TypeScript) dans `apps/web`.
- **Backend** : NestJS (TypeScript) dans `apps/api`, organisé en `core/` (domaine),
  `infra/` (adaptateurs) et `modules/` (composition root NestJS).
- **Base de données** : PostgreSQL (TypeORM) pour les données relationnelles
  (tenants, utilisateurs) et MongoDB/DocumentDB (Mongoose) pour les documents
  (logs d'audit, événements).
- **Cache / files** : Redis (BullMQ pour les files, cache manager pour le cache).
- **Authentification** : OAuth2 (Authorization Code) + JWT.
- **CI/CD** : GitLab CI. **Infra** : Terraform (AWS : EKS, RDS, DocumentDB,
  ElastiCache, S3, ECR) + Helm.

## Principes d'or (AGENTS.md)

1. **Clean Architecture** : `core/` ne dépend jamais de l'infra.
2. **Multi-tenant** : propager systématiquement le `tenantId` (header
   `x-tenant-id`, repositories, guards).
3. **Secrets** : uniquement en variables d'environnement, jamais commités.
4. **SOLID** : un module = une responsabilité, dépendre des abstractions (ports).
5. **Tests** : unit + e2e pour chaque feature.

## État actuel

- Monorepo npm workspaces (`apps/*`, `packages/*`) avec `packages/shared`
  (constantes, types), `packages/shared-auth` (validation JWT + isolation
  tenant, framework-free) et `packages/config` (tsconfig/eslint partagés).
- API : auth OAuth2 + refresh token rotation (opaque, SHA-256, one-time),
  tenants, users, projects, audit logs (Mongo), files Redis (BullMQ :
  `audit`, `email`, `events`), événements domaine (`user.registered`,
  `project.created`).
- Email : `SmtpEmailSender` (nodemailer) avec fallback `LoggerEmailSender`,
  config SMTP optionnelle (`SMTP_HOST`).
- Frontières de modules appliquées par ESLint : aucun import direct entre
  `src/modules/*`, communication uniquement via les ports du `core/`.
- Web : pages login, callback OAuth2, dashboard, members, projects.
- Tests : 28 suites API (Jest, 108 tests) + 10 suites Web (Vitest, 64 tests).
