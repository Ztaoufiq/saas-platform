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
- Vérification : `TenantGuard` (header == JWT tenantId).
- Données : chaque repository filtre par `tenantId` (ex. `findById` →
  `where: { id, tenantId }`).

## Flux d'authentification

1. Utilisateur → `GET /login` → `GET /api/v1/auth/login` (redirection fournisseur OAuth2).
2. Fournisseur → `GET /api/v1/auth/oauth/callback?code=...`.
3. `AuthService` échange le code, récupère le profil, upsert tenant + user.
4. JWT émis ; redirect vers `http://<web>/callback?token=...&tenantId=...`.
5. `apps/web` pose les cookies `access_token` + `tenant_id`.

## Événementiel

- Files BullMQ (`audit`, `email`) sur Redis.
- Publication depuis les modules métier, consommation dans `infra/queue/`.

## Déploiement (production)

- CI : GitLab CI → lint, typecheck, test, build, images Docker (ECR).
- Infra : Terraform (VPC, EKS, RDS, DocumentDB, ElastiCache, S3, ECR).
- Apps : Helm charts (api, web) sur EKS.
