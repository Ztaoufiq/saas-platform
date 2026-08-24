# Documentation d'architecture

## Vue d'ensemble

```
┌──────────────┐         ┌───────────────────────────────────────────────┐
│  Next.js     │  HTTP   │  NestJS (apps/api)                            │
│  (apps/web)  │ ──────▶ │  modules → use cases (core) → ports → infra   │
└──────────────┘   JWT   └───────┬──────────────┬───────────────┬────────┘
                                 │              │               │
                          PostgreSQL       MongoDB/           Redis
                          (TypeORM)       DocumentDB         (cache + BullMQ)
                                          (Mongoose)
```

## Couches (backend)

| Couche | Rôle | Dépendances autorisées |
|---|---|---|
| `core/domain` | entités, value objects | aucune |
| `core/application` | use cases, ports | domain |
| `infra` | adaptateurs (TypeORM, Mongoose, Redis, auth) | core (ports) |
| `modules` | controllers, composition root | core + infra |
| `common` | guards, filtres, decorators | infra |

## Multi-tenant

- Identité : `tenantId` porté par le JWT (`sub`, `tenantId`, `email`, `role`).
- Transport : header `x-tenant-id` sur chaque requête protégée.
- Vérification : `TenantGuard` (header == JWT tenantId), logique déléguée à
  `assertTenantAccess` du package partagé `@saas/shared-auth` (100 %
  framework-free, réutilisable par de futurs services) ; la validation des
  claims JWT passe par `validateAccessTokenPayload` du même package.
- Données : chaque repository filtre par `tenantId` (ex. `findById` →
  `where: { id, tenantId }`).

## Frontières de modules

- Les dossiers de `src/modules/*` (auth, tenants, users, projects, health)
  sont des **composition roots indépendants** : aucun import direct entre
  eux.
- Toute communication inter-modules passe par les ports et use cases exposés
  dans `core/application`.
- Règle appliquée automatiquement par ESLint (`no-restricted-imports`,
  modules détectés dynamiquement via `apps/api/eslint.config.mjs`) — un
  nouveau module est couvert dès sa création.

## Flux d'authentification

1. Utilisateur → `GET /login` → `GET /api/v1/auth/login` (redirection fournisseur OAuth2).
2. Fournisseur → `GET /api/v1/auth/oauth/callback?code=...`.
3. `AuthService` échange le code, récupère le profil, upsert tenant + user.
4. JWT émis ; redirect vers `http://<web>/callback?token=...&tenantId=...`.
5. `apps/web` pose les cookies `access_token` + `tenant_id`.

## Événementiel

- Files BullMQ sur Redis : `audit`, `email`, `events`.
- **Événements domaine** : les use cases publient via le port
  `DomainEventPublisher` (`core/application/ports/domain-event-publisher.ts`,
  catalogue `DOMAIN_EVENT_TYPES`) vers la file `events` ; un processor stub
  journalise type/tenantId/occurredAt sans exposer le payload.
- Événements actuels : `user.registered` (création réelle uniquement),
  `project.created` (après succès de la création).
- Chaque événement porte un `tenantId` et un payload minimal non sensible ;
  publication après persistance réussie (best-effort, pas encore d'outbox).
- Files `audit` et `email` : publication depuis les modules métier,
  consommation dans `infra/queue/`.

## Déploiement (production)

- CI : GitLab CI → lint, typecheck, test, build, images Docker (ECR).
- Infra : Terraform (VPC, EKS, RDS, DocumentDB, ElastiCache, S3, ECR).
- Apps : Helm charts (api, web) sur EKS.
