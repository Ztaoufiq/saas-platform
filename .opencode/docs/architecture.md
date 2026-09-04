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

- **Frontend** : Next.js 15 App Router, React 19, BFF via route handlers.
- **API Gateway (feuille de route)** : matérialisée par le BFF Next.js comme
  edge naturel consolidé — helpers `lib/api-config.ts` (`apiBaseUrl`/`apiUrl`
  depuis `@saas/shared`) et `lib/route-handler.ts` (`handleApiError` DRY) pour
  tous les route handlers ; pas de gateway dédiée tant qu'aucun driver
  d'extraction de services n'existe.
- **Backend** : NestJS 11 en Clean Architecture (monolithe modulaire).
- **Persistance** : PostgreSQL (relationnel), MongoDB (audit/agrégations),
  Redis (cache + files BullMQ).
- **Automations** : n8n self-hosté (EKS) déclenché par les événements domaine.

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
- RBAC : `RolesGuard` + `@Roles()` (owner/admin/member) en defense-in-depth.
- Données : chaque repository filtre par `tenantId` (ex. `findById` →
  `where: { id, tenantId }`).

## Frontières de modules

- Les dossiers de `src/modules/*` (auth, tenants, users, projects, health,
  billing, analytics, n8n, monitoring) sont des **composition roots
  indépendants** : aucun import direct entre eux.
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
6. **Refresh token rotation** : opaque, hashé SHA-256, one-time via Redis.

## Événementiel — Transactional Outbox (pattern clé)

- 6 files BullMQ sur Redis : `audit`, `email`, `events`, `billing`, `n8n`,
  `outbox`.

### Écriture (atomicité totale)
- Les use cases écrivent l'`OutboxEntry` en PostgreSQL **en même temps** que
  l'entité métier, via le port `TransactionManager` (`runInTransaction`).
- Implémentation : `TypeOrmTransactionManager` + `TransactionContextStorage`
  (AsyncLocalStorage) propageant l'`EntityManager` ambiant → les repositories
  résolvent le manager sans changer leurs signatures de ports.
- **Entité + outbox commitées ou rollbackées ensemble** (plus aucune fenêtre
  de perte d'événement). Exemples : `register-user`, `create-project`,
  `create-invoice`, `handle-stripe-webhook`.
- L'`auditGateway.emit` (BullMQ) et les effets de bord asynchrones restent
  **hors** transaction.

### Livraison (at-least-once)
- `OutboxRelayProcessor` (queue `outbox`) : `findPending()` avec
  `FOR UPDATE SKIP LOCKED` (concurrence multi-instance), `markProcessed` /
  `markRetry` + dead-letter à `maxAttempts`.
- Fan-out `BullMqEventFanout` → `events` (file canonique) + `n8n`. L'entrée
  est marquée `PROCESSED` dès que la file canonique `events` a reçu
  l'événement ; n8n reste best-effort.

### Événements domaine
- Catalogue typé `DOMAIN_EVENT_TYPES` (`core/domain/domain-event.ts`) :
  `user.registered`, `project.created`, `invoice.created`, `invoice.paid`,
  `subscription.created`.
- Chaque événement porte un `tenantId` et un payload minimal non sensible.

## n8n (workflow automation)

- Entité `Workflow` (par tenant) + port `N8nGateway` + `HttpN8nGateway`.
- `N8nWorkflowProcessor` (queue `n8n`) : pour chaque événement, déclenche les
  workflows **actifs** du tenant pour ce type d'événement, avec en-têtes
  `X-Tenant-Id` / `X-Event-Type` (+ secret webhook optionnel).
- Poste d'entrée de secours : webhook callback `POST /n8n/webhook` avec guard
  fail-closed (HMAC constant-time) + validateur SSRF (`isSafeWebhookUrl`).

## Observabilité distribuée (correlation IDs)

- Port `CorrelationContext` (core/, framework-free) + implémentation
  `AsyncLocalStorageCorrelationContext` (`infra/correlation/`, module global).
- Le correlation ID (header `x-correlation-id`) est capté par le middleware,
  propagé dans les jobs BullMQ (audit, email, events, n8n) et persisté dans la
  table `outbox` (colonne `correlationId`) — source de vérité durable.
- Le relay outbox reseed l'ALS avant le fan-out et les processors restaturent
  le contexte depuis `job.data.correlationId` ⇒ traçage continu HTTP → outbox →
  relay → workers (prérequis pour le débogage multi-services).

## Workers consommables en process séparé

- `WorkerModule` (`infra/workers/`) + bootstrap `worker.ts`
  (`npm run start:worker`) ne consomme QUE les files `audit` et `email`.
- Flag `WORKERS_ENABLED` (défaut `true` = workers dans l'API HTTP ;
  `false` = process dédié, l'API continue d'ENQUEUER via `EMAIL_QUEUE` /
  `AUDIT_GATEWAY`).
- Helpers DRY partagés avec `QueueModule` : `bullmq-root-options.ts`
  (config Redis BullMQ) + `email-sender.factory.ts` (SMTP/Logger).
- Graceful shutdown (SIGTERM/SIGINT), `dist/worker.js` produit par le build.

## Déploiement (production)

- CI : GitLab CI → lint, typecheck, test, build, images Docker (ECR).
- Infra : Terraform (VPC, EKS, RDS, DocumentDB, ElastiCache, S3, ECR).
- Apps : Helm charts (api, web) sur EKS.
